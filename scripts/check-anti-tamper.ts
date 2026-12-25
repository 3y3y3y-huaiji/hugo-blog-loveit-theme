import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

/**
 * 防篡改门禁（Anti-Tamper Gate）：
 * 拦截 PR 中未经显式授权（缺少 `allow-gate-edit` 标签）对 CI 工作流、Agent 规范、
 * 静态分析/测试配置以及门禁脚本自身的修改。`*.test.*` 单测文件始终放行。
 */

export const ALLOW_GATE_EDIT_LABEL = 'allow-gate-edit';

export const PROTECTED_PATTERNS: readonly RegExp[] = [
    /^\.github\/workflows\//,
    /^\.github\/codeql\//,
    /^\.github\/zizmor\.yml$/,
    /^\.github\/dependabot\.yml$/,
    /^AGENTS\.md$/,
    /^eslint\.config\.js$/,
    /^tsconfig(?:\.[^/]+)?\.json$/,
    /^playwright\.config\.ts$/,
    /^scripts\/verify-[^/]+\.ts$/,
    /^scripts\/check-[^/]+\.ts$/,
    /^scripts\/sync-issue-checklist\.ts$/,
];

const TEST_FILE_PATTERN = /\.test\.(?:ts|js|mjs|cjs)$/;

export const isProtectedGatePath = (filePath: string): boolean => {
    const normalized = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
    if (TEST_FILE_PATTERN.test(normalized)) return false;
    return PROTECTED_PATTERNS.some((pattern) => pattern.test(normalized));
};

export interface AntiTamperResult {
    ok: boolean;
    bypassed: boolean;
    violations: string[];
}

export const evaluateAntiTamper = (changedFiles: readonly string[], labels: readonly string[]): AntiTamperResult => {
    const violations = changedFiles.filter(isProtectedGatePath);
    const hasBypass = labels.includes(ALLOW_GATE_EDIT_LABEL);
    if (violations.length === 0) {
        return { ok: true, bypassed: false, violations: [] };
    }
    return {
        ok: hasBypass,
        bypassed: hasBypass,
        violations,
    };
};

interface PullRequestEventPayload {
    pull_request?: {
        base?: { sha?: string };
        head?: { sha?: string };
        labels?: Array<{ name?: string }>;
    };
}

const getChangedFilesFromGit = (baseSha: string, headSha: string): string[] => {
    const output = execFileSync('git', ['diff', '--name-only', `${baseSha}...${headSha}`], {
        encoding: 'utf8',
    });
    return output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
};

const main = (): void => {
    const eventName = process.env.GITHUB_EVENT_NAME ?? '';
    if (eventName !== 'pull_request' && eventName !== 'pull_request_target') {
        console.log(`check-anti-tamper: 非 PR 事件（${eventName || 'local'}），跳过。`);
        return;
    }

    const eventPath = process.env.GITHUB_EVENT_PATH;
    if (!eventPath || !fs.existsSync(eventPath)) {
        console.error('check-anti-tamper: 缺少 GITHUB_EVENT_PATH，无法读取 PR 元数据。');
        process.exit(1);
    }

    const payload = JSON.parse(fs.readFileSync(eventPath, 'utf8')) as PullRequestEventPayload;
    const baseSha = process.env.PR_BASE_SHA || payload.pull_request?.base?.sha;
    const headSha = process.env.PR_HEAD_SHA || payload.pull_request?.head?.sha;
    if (!baseSha || !headSha) {
        console.error('check-anti-tamper: 无法确定 PR 的 base/head SHA。');
        process.exit(1);
    }

    const labels = (payload.pull_request?.labels ?? [])
        .map((label) => label.name ?? '')
        .filter((name) => name.length > 0);

    const changedFiles = getChangedFilesFromGit(baseSha, headSha);
    const result = evaluateAntiTamper(changedFiles, labels);

    if (result.violations.length === 0) {
        console.log(`check-anti-tamper: 通过（检查 ${changedFiles.length} 个变更文件，未触及受保护门禁路径）。`);
        return;
    }

    if (result.bypassed) {
        console.log(
            `check-anti-tamper: 检测到受保护路径变更，但已持有 \`${ALLOW_GATE_EDIT_LABEL}\` 标签，放行（${result.violations.length} 个文件）。`,
        );
        return;
    }

    console.error('check-anti-tamper: 拦截未经授权的门禁/规范文件改动：');
    for (const file of result.violations) {
        console.error(`  - ${file}`);
    }
    console.error(`如确需修改上述文件，请由维护者为本 PR 添加 \`${ALLOW_GATE_EDIT_LABEL}\` 标签后重跑。`);
    process.exit(1);
};

if (require.main === module) {
    main();
}
