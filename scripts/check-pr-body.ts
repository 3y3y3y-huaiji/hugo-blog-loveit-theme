import fs from 'node:fs';

/**
 * PR 描述门禁（PR Body Gate）：
 * 确保非自动化依赖机器人提交的 PR 均包含有效变更摘要，且不残留未替换的模板占位符。
 */

const SKIP_ACTORS = new Set(['dependabot[bot]', 'renovate[bot]', 'github-actions[bot]']);

const MIN_VISIBLE_CHARS = 15;

const TEMPLATE_PLACEHOLDERS: readonly RegExp[] = [
    /一段话说清楚：改了什么、为什么改/,
    /Closes #123 \/ 关联 Issue/,
    /\[请填写/,
    /\bTBD\b/i,
    /\bTODO:\s*describe/i,
];

const SUMMARY_HEADING_RE = /^##\s+(?:变更摘要|Summary)\s*$/im;

export const stripHtmlComments = (text: string): string => {
    const parts: string[] = [];
    let cursor = 0;
    while (cursor < text.length) {
        const start = text.indexOf('<!--', cursor);
        if (start === -1) {
            parts.push(text.slice(cursor));
            break;
        }
        parts.push(text.slice(cursor, start));
        const end = text.indexOf('-->', start + 4);
        if (end === -1) {
            break;
        }
        cursor = end + 3;
    }
    return parts.join('');
};

export const extractSummarySection = (bodyWithoutComments: string): string | null => {
    const match = SUMMARY_HEADING_RE.exec(bodyWithoutComments);
    if (!match || match.index === undefined) return null;
    const afterHeading = bodyWithoutComments.slice(match.index + match[0].length);
    const nextHeading = afterHeading.search(/^##\s+/m);
    const section = nextHeading >= 0 ? afterHeading.slice(0, nextHeading) : afterHeading;
    return section.trim();
};

export interface PrBodyCheckResult {
    ok: boolean;
    skipped: boolean;
    errors: string[];
}

export const validatePrBody = (body: string, authorLogin = ''): PrBodyCheckResult => {
    if (SKIP_ACTORS.has(authorLogin)) {
        return { ok: true, skipped: true, errors: [] };
    }

    const errors: string[] = [];
    const cleaned = stripHtmlComments(body ?? '').trim();
    const visibleChars = cleaned.replace(/\s+/g, '').length;

    if (visibleChars < MIN_VISIBLE_CHARS) {
        errors.push(`PR 描述有效内容过短（当前 ${visibleChars} 个非空白字符，至少需要 ${MIN_VISIBLE_CHARS} 个）。`);
    }

    for (const pattern of TEMPLATE_PLACEHOLDERS) {
        if (pattern.test(cleaned)) {
            errors.push(`PR 描述包含未替换的模板占位符（匹配 ${pattern.source}）。`);
        }
    }

    const summary = extractSummarySection(cleaned);
    if (summary !== null && summary.replace(/\s+/g, '').length < 8) {
        errors.push('PR 描述中的 `## 变更摘要` / `## Summary` 章节不能为空或过于简略。');
    }

    return {
        ok: errors.length === 0,
        skipped: false,
        errors,
    };
};

interface PullRequestEventPayload {
    pull_request?: {
        body?: string | null;
        user?: { login?: string };
    };
}

const main = (): void => {
    const eventName = process.env.GITHUB_EVENT_NAME ?? '';
    if (eventName !== 'pull_request' && eventName !== 'pull_request_target') {
        console.log(`check-pr-body: 非 PR 事件（${eventName || 'local'}），跳过。`);
        return;
    }

    const eventPath = process.env.GITHUB_EVENT_PATH;
    if (!eventPath || !fs.existsSync(eventPath)) {
        console.error('check-pr-body: 缺少 GITHUB_EVENT_PATH，无法读取 PR 描述。');
        process.exit(1);
    }

    const payload = JSON.parse(fs.readFileSync(eventPath, 'utf8')) as PullRequestEventPayload;
    const body = payload.pull_request?.body ?? '';
    const author = payload.pull_request?.user?.login ?? '';

    const result = validatePrBody(body, author);
    if (result.skipped) {
        console.log(`check-pr-body: 跳过依赖/自动化机器人 ${author}。`);
        return;
    }

    if (!result.ok) {
        console.error('check-pr-body: PR 描述不符合规范：');
        for (const err of result.errors) {
            console.error(`  - ${err}`);
        }
        process.exit(1);
    }

    console.log('check-pr-body: PR 描述检查通过。');
};

if (require.main === module) {
    main();
}
