import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

import { isProtectedGatePath } from './check-anti-tamper.js';

/**
 * 零信任 Agent 防护门禁（Zero-Trust Agent Guard）：
 * 1. `--check-pr`：扫描 PR 新增 diff 行与 PR 描述中的敏感凭证泄漏；
 *    若 PR 带有 `external-request` 标签，则无条件锁死受保护门禁路径（即使存在 `allow-gate-edit`）。
 * 2. `--triage-mention`：当 Issue / PR / 评论提及 `@androidpoeple-agent-bot` 或 `@androidpoeple-research-bot` 时，
 *    依据 `author_association` 自动分级打标（`maintainer-request` vs `external-request` + `agent-queue`）。
 */

export const BOT_HANDLE = '@androidpoeple-agent-bot';
export const BOT_HANDLES: readonly string[] = [BOT_HANDLE, '@androidpoeple-research-bot'];
export const BOT_LOGINS: readonly string[] = ['androidpoeple-agent-bot', 'androidpoeple-research-bot'];
export const LABEL_AGENT_QUEUE = 'agent-queue';
export const LABEL_MAINTAINER_REQUEST = 'maintainer-request';
export const LABEL_EXTERNAL_REQUEST = 'external-request';

const TRUSTED_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

export interface SecretPattern {
    name: string;
    regex: RegExp;
}

export const SECRET_PATTERNS: readonly SecretPattern[] = [
    { name: 'GitHub PAT (classic)', regex: /\bghp_[A-Za-z0-9]{36}\b/ },
    { name: 'GitHub PAT (fine-grained)', regex: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/ },
    { name: 'GitHub OAuth / App Token', regex: /\bgh[ousr]_[A-Za-z0-9]{36}\b/ },
    { name: 'NVIDIA API Key', regex: /\bnvapi-[A-Za-z0-9_-]{20,}\b/ },
    { name: 'OpenAI / Anthropic Style Key', regex: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}\b/ },
    { name: 'AWS Access Key ID', regex: /\bAKIA[0-9A-Z]{16}\b/ },
    { name: 'Google API Key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
    { name: 'Private Key Block', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
];

export const scanTextForSecrets = (text: string): string[] => {
    const findings: string[] = [];
    for (const { name, regex } of SECRET_PATTERNS) {
        if (regex.test(text)) {
            findings.push(name);
        }
    }
    return findings;
};

export const extractAddedDiffLines = (unifiedDiff: string): string[] => {
    const added: string[] = [];
    for (const line of unifiedDiff.split(/\r?\n/)) {
        if (line.startsWith('+++')) continue;
        if (line.startsWith('+')) {
            added.push(line.slice(1));
        }
    }
    return added;
};

export interface PrGuardResult {
    ok: boolean;
    secretFindings: string[];
    externalGateViolations: string[];
}

export const evaluatePrGuard = (params: {
    addedLines: readonly string[];
    prBody: string;
    changedFiles: readonly string[];
    labels: readonly string[];
}): PrGuardResult => {
    const secretSet = new Set<string>();
    for (const finding of scanTextForSecrets(params.prBody)) {
        secretSet.add(`PR body: ${finding}`);
    }
    for (const line of params.addedLines) {
        for (const finding of scanTextForSecrets(line)) {
            secretSet.add(`PR diff: ${finding}`);
        }
    }

    const isExternal = params.labels.includes(LABEL_EXTERNAL_REQUEST);
    const externalGateViolations = isExternal ? params.changedFiles.filter(isProtectedGatePath) : [];

    return {
        ok: secretSet.size === 0 && externalGateViolations.length === 0,
        secretFindings: [...secretSet],
        externalGateViolations,
    };
};

export interface MentionTriageDecision {
    shouldAct: boolean;
    tier: 'maintainer-request' | 'external-request' | null;
    labelsToAdd: string[];
    shouldReply: boolean;
}

export const classifyMention = (params: {
    text: string;
    authorLogin: string;
    authorType?: string;
    authorAssociation: string;
}): MentionTriageDecision => {
    const isBot =
        params.authorType === 'Bot' ||
        params.authorLogin.endsWith('[bot]') ||
        BOT_LOGINS.includes(params.authorLogin.toLowerCase());
    if (isBot) {
        return { shouldAct: false, tier: null, labelsToAdd: [], shouldReply: false };
    }

    const loweredText = params.text.toLowerCase();
    if (!BOT_HANDLES.some((handle) => loweredText.includes(handle.toLowerCase()))) {
        return { shouldAct: false, tier: null, labelsToAdd: [], shouldReply: false };
    }

    const isTrusted = TRUSTED_ASSOCIATIONS.has(params.authorAssociation.toUpperCase());
    if (isTrusted) {
        return {
            shouldAct: true,
            tier: LABEL_MAINTAINER_REQUEST,
            labelsToAdd: [LABEL_AGENT_QUEUE, LABEL_MAINTAINER_REQUEST],
            shouldReply: false,
        };
    }

    return {
        shouldAct: true,
        tier: LABEL_EXTERNAL_REQUEST,
        labelsToAdd: [LABEL_AGENT_QUEUE, LABEL_EXTERNAL_REQUEST],
        shouldReply: true,
    };
};

interface GitHubEventPayload {
    repository?: { full_name?: string };
    issue?: {
        number?: number;
        body?: string | null;
        user?: { login?: string; type?: string };
        author_association?: string;
    };
    comment?: {
        body?: string | null;
        user?: { login?: string; type?: string };
        author_association?: string;
    };
    pull_request?: {
        number?: number;
        body?: string | null;
        base?: { sha?: string };
        head?: { sha?: string };
        labels?: Array<{ name?: string }>;
        user?: { login?: string; type?: string };
        author_association?: string;
    };
}

const githubApiRequest = async (urlPath: string, method: string, body: unknown, token: string): Promise<void> => {
    const res = await fetch(`https://api.github.com${urlPath}`, {
        method,
        headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`GitHub API ${method} ${urlPath} 失败 (${res.status}): ${text}`);
    }
};

const runCheckPr = (): void => {
    const eventName = process.env.GITHUB_EVENT_NAME ?? '';
    if (eventName !== 'pull_request' && eventName !== 'pull_request_target') {
        console.log(`check-agent-guard: 非 PR 事件（${eventName || 'local'}），跳过。`);
        return;
    }

    const eventPath = process.env.GITHUB_EVENT_PATH;
    if (!eventPath || !fs.existsSync(eventPath)) {
        console.error('check-agent-guard: 缺少 GITHUB_EVENT_PATH。');
        process.exit(1);
    }

    const payload = JSON.parse(fs.readFileSync(eventPath, 'utf8')) as GitHubEventPayload;
    const baseSha = process.env.PR_BASE_SHA || payload.pull_request?.base?.sha;
    const headSha = process.env.PR_HEAD_SHA || payload.pull_request?.head?.sha;
    if (!baseSha || !headSha) {
        console.error('check-agent-guard: 无法确定 PR 的 base/head SHA。');
        process.exit(1);
    }

    const changedFiles = execFileSync('git', ['diff', '--name-only', `${baseSha}...${headSha}`], {
        encoding: 'utf8',
    })
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

    const unifiedDiff = execFileSync('git', ['diff', '--unified=0', `${baseSha}...${headSha}`], {
        encoding: 'utf8',
        maxBuffer: 20 * 1024 * 1024,
    });

    const labels = (payload.pull_request?.labels ?? [])
        .map((label) => label.name ?? '')
        .filter((name) => name.length > 0);

    const result = evaluatePrGuard({
        addedLines: extractAddedDiffLines(unifiedDiff),
        prBody: payload.pull_request?.body ?? '',
        changedFiles,
        labels,
    });

    if (!result.ok) {
        console.error('check-agent-guard: 安全门禁拦截：');
        for (const item of result.secretFindings) {
            console.error(`  - 疑似凭证泄漏：${item}`);
        }
        for (const file of result.externalGateViolations) {
            console.error(`  - 外部请求严禁修改受保护门禁路径：${file}`);
        }
        process.exit(1);
    }

    console.log(`check-agent-guard: 通过（扫描 ${changedFiles.length} 个变更文件，未发现凭证泄漏或越权修改）。`);
};

const runTriageMention = async (): Promise<void> => {
    const eventPath = process.env.GITHUB_EVENT_PATH;
    const token = process.env.GITHUB_TOKEN;
    if (!eventPath || !fs.existsSync(eventPath)) {
        console.error('check-agent-guard: 缺少 GITHUB_EVENT_PATH。');
        process.exit(1);
    }

    const payload = JSON.parse(fs.readFileSync(eventPath, 'utf8')) as GitHubEventPayload;
    const repo = process.env.GITHUB_REPOSITORY || payload.repository?.full_name;
    const issueNumber = payload.issue?.number ?? payload.pull_request?.number;
    if (!repo || !issueNumber) {
        console.log('check-agent-guard: 缺少仓库或议题编号，跳过。');
        return;
    }

    const source = payload.comment ?? payload.issue ?? payload.pull_request;
    const decision = classifyMention({
        text: source?.body ?? '',
        authorLogin: source?.user?.login ?? '',
        authorType: source?.user?.type,
        authorAssociation: source?.author_association ?? 'NONE',
    });

    if (!decision.shouldAct) {
        console.log('check-agent-guard: 未检测到非 Bot 的有效提及，跳过。');
        return;
    }

    if (!token) {
        console.error('check-agent-guard: 缺少 GITHUB_TOKEN，无法写入标签或回复。');
        process.exit(1);
    }

    await githubApiRequest(
        `/repos/${repo}/issues/${issueNumber}/labels`,
        'POST',
        { labels: decision.labelsToAdd },
        token,
    );
    console.log(`check-agent-guard: 已为 #${issueNumber} 添加标签 ${decision.labelsToAdd.join(', ')}。`);

    if (decision.shouldReply) {
        const notice = [
            '收到外部贡献者提及，已自动标记为 `external-request` 并加入 `agent-queue`。',
            '',
            '出于零信任安全策略，外部请求无法绕过 CI 门禁、修改工作流或访问仓库 Secrets，将等待仓库维护者审阅后处理。',
            '',
            '---',
            'External mention detected and labeled `external-request` + `agent-queue`. Under zero-trust policy, protected CI/governance files remain locked pending maintainer review.',
        ].join('\n');
        await githubApiRequest(`/repos/${repo}/issues/${issueNumber}/comments`, 'POST', { body: notice }, token);
        console.log(`check-agent-guard: 已在 #${issueNumber} 发布外部请求透明提示。`);
    }
};

const main = async (): Promise<void> => {
    const mode = process.argv[2] ?? '--check-pr';
    if (mode === '--triage-mention') {
        await runTriageMention();
        return;
    }
    if (mode === '--check-pr') {
        runCheckPr();
        return;
    }
    console.error(`check-agent-guard: 未知参数 ${mode}，仅支持 --check-pr 或 --triage-mention。`);
    process.exit(1);
};

if (require.main === module) {
    main().catch((err: unknown) => {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
    });
}
