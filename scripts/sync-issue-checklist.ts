import fs from 'node:fs';

/**
 * Commit → GitHub Issue 清单自动同步引擎（QED Todo List Engine）：
 * 解析推送到 `main` 的提交消息中的 `Check:` / `Done:` / `Checklist:` 指令，
 * 结合显式 `#N` 或 `Refs: #N` / `Part of #N` / `Closes #N` / `Fixes #N` / `(#N)`，
 * 自动在对应 GitHub Issue 正文中勾选匹配的 `- [ ]` 条目并追加短 SHA（幂等、跳过代码块）。
 */

export interface ChecklistDirective {
    issueNumber: number;
    keywords: string[];
}

const DIRECTIVE_LINE_RE = /^(?:Check|Done|Checklist)\s*:\s*(.+)$/gim;
const IMPLICIT_ISSUE_RE = /(?:(?:Refs?|Part of|Closes?|Fixes?)\s*:?\s*#(\d+)|\(#(\d+)\))/gi;

export const extractImplicitIssueNumbers = (message: string): number[] => {
    const numbers: number[] = [];
    const seen = new Set<number>();
    for (const match of message.matchAll(IMPLICIT_ISSUE_RE)) {
        const raw = match[1] ?? match[2];
        if (!raw) continue;
        const num = Number.parseInt(raw, 10);
        if (Number.isFinite(num) && num > 0 && !seen.has(num)) {
            seen.add(num);
            numbers.push(num);
        }
    }
    return numbers;
};

export const parseChecklistDirectives = (message: string): ChecklistDirective[] => {
    const implicitIssues = extractImplicitIssueNumbers(message);
    const byIssue = new Map<number, string[]>();

    const addKeywords = (issueNumber: number, rawList: string): void => {
        const keywords = rawList
            .split(/[,，]/)
            .map((item) => item.trim())
            .filter((item) => item.length > 0);
        if (keywords.length === 0) return;
        const existing = byIssue.get(issueNumber) ?? [];
        for (const kw of keywords) {
            if (!existing.includes(kw)) existing.push(kw);
        }
        byIssue.set(issueNumber, existing);
    };

    for (const match of message.matchAll(DIRECTIVE_LINE_RE)) {
        const lineBody = match[1].trim();
        if (!lineBody) continue;

        const segments = lineBody
            .split(/[;；]/)
            .map((seg) => seg.trim())
            .filter((seg) => seg.length > 0);

        for (const segment of segments) {
            const explicit = /^#(\d+)\s+(.+)$/.exec(segment);
            if (explicit) {
                const issueNumber = Number.parseInt(explicit[1], 10);
                addKeywords(issueNumber, explicit[2]);
            } else if (implicitIssues.length > 0) {
                for (const issueNumber of implicitIssues) {
                    addKeywords(issueNumber, segment);
                }
            }
        }
    }

    return [...byIssue.entries()].map(([issueNumber, keywords]) => ({ issueNumber, keywords }));
};

export interface ApplyChecklistResult {
    updatedBody: string;
    checkedCount: number;
    matchedKeywords: string[];
    unmatchedKeywords: string[];
}

const UNCHECKED_ITEM_RE = /^(\s*[-*]\s+)\[ \](\s+.+)$/;

const hasExactBacktickSpan = (text: string, keyword: string): boolean => {
    const target = keyword.toLowerCase();
    for (const match of text.matchAll(/`([^`]+)`/g)) {
        if (match[1].trim().toLowerCase() === target) {
            return true;
        }
    }
    return false;
};

export const applyChecklistUpdates = (
    body: string,
    keywords: readonly string[],
    shortSha: string,
): ApplyChecklistResult => {
    const lines = body.split(/\r?\n/);
    const lineEnding = body.includes('\r\n') ? '\r\n' : '\n';

    // 预先标出所有不在 fenced code block 内的行索引
    const inFence = new Array<boolean>(lines.length).fill(false);
    let insideFence = false;
    for (let i = 0; i < lines.length; i += 1) {
        if (/^\s*```/.test(lines[i])) {
            insideFence = !insideFence;
            inFence[i] = true;
            continue;
        }
        inFence[i] = insideFence;
    }

    let checkedCount = 0;
    const matchedKeywords: string[] = [];
    const unmatchedKeywords: string[] = [];

    for (const keyword of keywords) {
        const needle = keyword.trim().toLowerCase();
        if (!needle) continue;

        // 1. 优先精确匹配反引号内的标识符
        let targetIndex = -1;
        for (let i = 0; i < lines.length; i += 1) {
            if (inFence[i]) continue;
            const m = UNCHECKED_ITEM_RE.exec(lines[i]);
            if (m && hasExactBacktickSpan(m[2], keyword)) {
                targetIndex = i;
                break;
            }
        }

        // 2. 回退到大小写不敏感的子串匹配
        if (targetIndex < 0) {
            for (let i = 0; i < lines.length; i += 1) {
                if (inFence[i]) continue;
                const m = UNCHECKED_ITEM_RE.exec(lines[i]);
                if (m && m[2].toLowerCase().includes(needle)) {
                    targetIndex = i;
                    break;
                }
            }
        }

        if (targetIndex >= 0) {
            const m = UNCHECKED_ITEM_RE.exec(lines[targetIndex]);
            if (m) {
                const suffix = shortSha ? ` (\`${shortSha}\`)` : '';
                lines[targetIndex] = `${m[1]}[x]${m[2].trimEnd()}${suffix}`;
                checkedCount += 1;
                matchedKeywords.push(keyword);
            }
        } else {
            unmatchedKeywords.push(keyword);
        }
    }

    return {
        updatedBody: lines.join(lineEnding),
        checkedCount,
        matchedKeywords,
        unmatchedKeywords,
    };
};

interface PushEventPayload {
    repository?: { full_name?: string };
    commits?: Array<{
        id?: string;
        message?: string;
    }>;
    head_commit?: {
        id?: string;
        message?: string;
    };
}

interface GitHubIssueResponse {
    body?: string | null;
}

const fetchIssueBody = async (repo: string, issueNumber: number, token: string): Promise<string> => {
    const res = await fetch(`https://api.github.com/repos/${repo}/issues/${issueNumber}`, {
        headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`读取 Issue #${issueNumber} 失败 (${res.status}): ${text}`);
    }
    const data = (await res.json()) as GitHubIssueResponse;
    return data.body ?? '';
};

const updateIssueBody = async (repo: string, issueNumber: number, body: string, token: string): Promise<void> => {
    const res = await fetch(`https://api.github.com/repos/${repo}/issues/${issueNumber}`, {
        method: 'PATCH',
        headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({ body }),
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`更新 Issue #${issueNumber} 失败 (${res.status}): ${text}`);
    }
};

const main = async (): Promise<void> => {
    const eventPath = process.env.GITHUB_EVENT_PATH;
    const token = process.env.GITHUB_TOKEN;
    if (!eventPath || !fs.existsSync(eventPath)) {
        console.log('sync-issue-checklist: 未检测到 GITHUB_EVENT_PATH，跳过。');
        return;
    }

    const payload = JSON.parse(fs.readFileSync(eventPath, 'utf8')) as PushEventPayload;
    const repo = process.env.GITHUB_REPOSITORY || payload.repository?.full_name;
    if (!repo) {
        console.log('sync-issue-checklist: 缺少仓库名，跳过。');
        return;
    }

    const commits =
        payload.commits && payload.commits.length > 0
            ? payload.commits
            : payload.head_commit
              ? [payload.head_commit]
              : [];

    const tasks: Array<{ issueNumber: number; keywords: string[]; shortSha: string }> = [];
    for (const commit of commits) {
        const message = commit.message ?? '';
        const shortSha = (commit.id ?? '').slice(0, 7);
        for (const directive of parseChecklistDirectives(message)) {
            tasks.push({ issueNumber: directive.issueNumber, keywords: directive.keywords, shortSha });
        }
    }

    if (tasks.length === 0) {
        console.log('sync-issue-checklist: 本次推送提交中无 Check/Done/Checklist 指令，跳过。');
        return;
    }

    if (!token) {
        console.error('sync-issue-checklist: 缺少 GITHUB_TOKEN，无法更新 Issue。');
        process.exit(1);
    }

    // 按 Issue 聚合，避免对同一 Issue 并发 PATCH 覆盖
    const grouped = new Map<number, Array<{ keywords: string[]; shortSha: string }>>();
    for (const task of tasks) {
        const list = grouped.get(task.issueNumber) ?? [];
        list.push({ keywords: task.keywords, shortSha: task.shortSha });
        grouped.set(task.issueNumber, list);
    }

    for (const [issueNumber, updates] of grouped.entries()) {
        const originalBody = await fetchIssueBody(repo, issueNumber, token);
        let currentBody = originalBody;
        let totalChecked = 0;

        for (const update of updates) {
            const res = applyChecklistUpdates(currentBody, update.keywords, update.shortSha);
            currentBody = res.updatedBody;
            totalChecked += res.checkedCount;
            if (res.unmatchedKeywords.length > 0) {
                console.log(
                    `sync-issue-checklist: Issue #${issueNumber} 未匹配或已勾选关键词：${res.unmatchedKeywords.join(', ')}`,
                );
            }
        }

        if (totalChecked > 0 && currentBody !== originalBody) {
            await updateIssueBody(repo, issueNumber, currentBody, token);
            console.log(`sync-issue-checklist: 已在 Issue #${issueNumber} 自动勾选 ${totalChecked} 项。`);
        } else {
            console.log(`sync-issue-checklist: Issue #${issueNumber} 无需更新（幂等跳过）。`);
        }
    }
};

if (require.main === module) {
    main().catch((err: unknown) => {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
    });
}
