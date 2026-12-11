import fs from 'node:fs';
import path from 'node:path';

import { ROOT } from './root.js';

/**
 * 文档即代码（Docs-as-Code）不变量门禁，零外部依赖。
 *
 * 拦截的漂移：
 * 1. 活文档中的相对链接断链、仓库内路径写错；
 * 2. 文档里出现 `pnpm run <cmd>` 但 package.json 没有这个脚本；
 * 3. `.github/workflows/` 与 `docs/CI.md` 的工作流清单不再一一对应；
 * 4. 版本单一事实来源（`.ci-node-version` / `.node-version` / `.hugo-version`）没有写进 CI 文档；
 * 5. `docs/README.md` 索引漏登记 `docs/` 下的文档；
 * 6. 活文档顶部缺少「何时读我 / 单一事实来源 / 维护边界」定位头；
 * 7. `AGENTS.md` / `.agents/AGENTS.md` / `scripts/AGENTS.md` 失控膨胀。
 */

const ROOT_AGENTS_MAX_LINES = 200;
const SCOPED_AGENTS_MAX_LINES = 120;
const DOC_HEADER_WINDOW = 25;
const DOC_HEADER_MARKERS = ['**何时读我**', '**单一事实来源**', '**维护边界**'];

// 历史快照类文档只做链接/命令校验，不强制定位头，也不承担 SSOT 同步。
const HISTORICAL_DOCS = new Set(['docs/项目状态.md', 'docs/待办清单.md', 'docs/需求文档.md']);

// 构建产物、临时目录与依赖目录不在仓库里，跳过路径存在性校验。
const GENERATED_PREFIXES = ['dist/', 'public/', '.weekly-report/', '.cf-ops-output/', 'node_modules/'];

const REPO_PATH_PREFIX =
    /^(?:\.github|\.agents|assets|archetypes|config|content|docs|e2e|layouts|prompts|scripts|static|themes)\//;

// 模板路径（如 content/posts/weekly-YYYY-Www.md）不当作真实文件。
const PLACEHOLDER = /[*<>{}|$…]|YYYY|Www|\.\.\./;

const POSIX = (value: string): string => value.split(path.sep).join('/');

const stripCodeFences = (markdown: string): string => markdown.replace(/```[\s\S]*?```/g, '');

const countLines = (text: string): number => (text.length === 0 ? 0 : text.split(/\r?\n/).length);

const readIfExists = (fullPath: string): string | null =>
    fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf8') : null;

/** 收集受门禁保护的活文档（相对仓库根目录，正斜杠）。 */
export const collectLiveDocs = (rootDir: string): string[] => {
    const files: string[] = [];

    for (const name of [
        'AGENTS.md',
        'README.md',
        'README.en.md',
        'CONTRIBUTING.md',
        'CONTRIBUTING.en.md',
        'SECURITY.md',
        '.agents/AGENTS.md',
        'scripts/AGENTS.md',
    ]) {
        if (fs.existsSync(path.resolve(rootDir, name))) files.push(name);
    }

    const docsDir = path.resolve(rootDir, 'docs');
    if (fs.existsSync(docsDir)) {
        for (const entry of fs.readdirSync(docsDir, { withFileTypes: true })) {
            if (entry.isFile() && entry.name.endsWith('.md')) {
                files.push(POSIX(path.join('docs', entry.name)));
            }
        }
    }

    return files.sort();
};

const isGeneratedPath = (candidate: string): boolean =>
    GENERATED_PREFIXES.some((prefix) => candidate === prefix.slice(0, -1) || candidate.startsWith(prefix));

const checkLinksAndPaths = (rootDir: string, relFile: string, content: string, errors: string[]): void => {
    const prose = stripCodeFences(content);
    const baseDir = path.dirname(path.resolve(rootDir, relFile));

    for (const match of prose.matchAll(/(?<!!)\[[^\]\n]+\]\(([^)\s]+)\)/g)) {
        const target = match[1];
        if (/^(?:https?:|mailto:|#)/.test(target)) continue;

        const [targetPath] = target.split('#');
        if (!targetPath) continue;

        const resolved = path.resolve(baseDir, targetPath);
        if (!fs.existsSync(resolved)) {
            errors.push(`${relFile}: 存在断链 (${target})`);
        }
    }

    for (const match of prose.matchAll(/`([^`\n]+)`/g)) {
        const candidate = match[1].trim().replace(/^\.\//, '');
        if (!REPO_PATH_PREFIX.test(candidate)) continue;
        if (PLACEHOLDER.test(candidate)) continue;
        if (isGeneratedPath(candidate)) continue;

        const trimmed = candidate.endsWith('/') ? candidate.slice(0, -1) : candidate;
        const resolved = path.resolve(rootDir, trimmed);
        if (!fs.existsSync(resolved)) {
            errors.push(`${relFile}: 引用了不存在的仓内路径 \`${match[1]}\``);
        } else if (candidate.endsWith('/') && !fs.statSync(resolved).isDirectory()) {
            errors.push(`${relFile}: \`${match[1]}\` 标注为目录但实际不是目录`);
        }
    }
};

const checkCommands = (relFile: string, content: string, knownScripts: Set<string>, errors: string[]): void => {
    for (const match of content.matchAll(/\bpnpm\s+run\s+([A-Za-z0-9:_-]+)/g)) {
        if (!knownScripts.has(match[1])) {
            errors.push(`${relFile}: 引用了不存在的 package.json 脚本 \`pnpm run ${match[1]}\``);
        }
    }
};

const checkWorkflowParity = (rootDir: string, readDoc: (rel: string) => string | null, errors: string[]): void => {
    const workflowDir = path.resolve(rootDir, '.github/workflows');
    if (!fs.existsSync(workflowDir)) return;

    const actual = fs
        .readdirSync(workflowDir)
        .filter((name) => /\.ya?ml$/.test(name))
        .sort();

    const ciDoc = readDoc('docs/CI.md');
    if (ciDoc === null) {
        errors.push('docs/CI.md: 缺少 CI / CD 工作流地图，无法校验工作流清单');
        return;
    }

    const documented = [
        ...new Set(
            [...ciDoc.matchAll(/\.\.\/\.github\/workflows\/([A-Za-z0-9_.-]+\.ya?ml)/g)].map((match) => match[1]),
        ),
    ].sort();

    for (const workflow of actual) {
        if (!documented.includes(workflow)) {
            errors.push(`docs/CI.md: 缺少工作流登记 (${workflow})`);
        }
    }
    for (const workflow of documented) {
        if (!actual.includes(workflow)) {
            errors.push(`docs/CI.md: 引用了已不存在的工作流 (${workflow})`);
        }
    }
};

const checkVersionSync = (rootDir: string, readDoc: (rel: string) => string | null, errors: string[]): void => {
    const ciDoc = readDoc('docs/CI.md');
    if (ciDoc === null) return;

    for (const name of ['.ci-node-version', '.node-version', '.hugo-version']) {
        const value = readIfExists(path.resolve(rootDir, name))?.trim();
        if (value && !ciDoc.includes(value)) {
            errors.push(`docs/CI.md: 未写入 ${name} 的当前值 ${value}`);
        }
    }
};

const checkDocsIndex = (rootDir: string, readDoc: (rel: string) => string | null, errors: string[]): void => {
    const index = readDoc('docs/README.md');
    if (index === null) {
        errors.push('docs/README.md: 缺少文档索引');
        return;
    }

    for (const relFile of collectLiveDocs(rootDir)) {
        if (!relFile.startsWith('docs/') || relFile === 'docs/README.md') continue;

        const linkTarget = relFile.slice('docs/'.length);
        if (!index.includes(`](${linkTarget})`)) {
            errors.push(`docs/README.md: 索引未登记 ${relFile}`);
        }
    }
};

const checkHeader = (relFile: string, content: string, errors: string[]): void => {
    const lines = content.split(/\r?\n/);
    const firstH2 = lines.findIndex((line) => /^##\s+/.test(line));
    const end = firstH2 >= 0 ? Math.max(DOC_HEADER_WINDOW, firstH2) : DOC_HEADER_WINDOW;
    const window = lines.slice(0, end).join('\n');

    for (const marker of DOC_HEADER_MARKERS) {
        if (!window.includes(marker)) {
            errors.push(`${relFile}: 顶部缺少 AI 定位头标记 ${marker}`);
        }
    }
};

/** 校验仓内文档不变量，返回人类可读的错误列表。 */
export const verifyDocs = (rootDir: string): string[] => {
    const errors: string[] = [];
    const pkgPath = path.resolve(rootDir, 'package.json');
    const pkgRaw = readIfExists(pkgPath);
    if (pkgRaw === null) return ['缺少 package.json，无法校验文档中的 pnpm 脚本'];

    const pkg = JSON.parse(pkgRaw) as { scripts?: Record<string, string> };
    const knownScripts = new Set(Object.keys(pkg.scripts ?? {}));

    const cache = new Map<string, string | null>();
    const readDoc = (rel: string): string | null => {
        if (!cache.has(rel)) cache.set(rel, readIfExists(path.resolve(rootDir, rel)));
        return cache.get(rel) ?? null;
    };

    for (const relFile of collectLiveDocs(rootDir)) {
        const content = readDoc(relFile);
        if (content === null) continue;

        checkLinksAndPaths(rootDir, relFile, content, errors);
        checkCommands(relFile, content, knownScripts, errors);

        if (relFile === 'AGENTS.md' || relFile === '.agents/AGENTS.md') {
            const lines = countLines(content);
            if (lines > ROOT_AGENTS_MAX_LINES) {
                errors.push(`${relFile}: 超出上限（${lines} > ${ROOT_AGENTS_MAX_LINES} 行）`);
            }
        }

        if (relFile === 'scripts/AGENTS.md') {
            const lines = countLines(content);
            if (lines > SCOPED_AGENTS_MAX_LINES) {
                errors.push(`${relFile}: 超出上限（${lines} > ${SCOPED_AGENTS_MAX_LINES} 行）`);
            }
        }

        if (relFile.startsWith('docs/') && !HISTORICAL_DOCS.has(relFile)) {
            checkHeader(relFile, content, errors);
        }
    }

    checkWorkflowParity(rootDir, readDoc, errors);
    checkVersionSync(rootDir, readDoc, errors);
    checkDocsIndex(rootDir, readDoc, errors);

    return errors;
};

const main = (): void => {
    const errors = verifyDocs(ROOT);
    if (errors.length > 0) {
        console.error('文档不变量校验失败：');
        for (const error of errors) console.error(`  - ${error}`);
        process.exit(1);
    }
    console.log(`文档不变量校验通过（检查 ${collectLiveDocs(ROOT).length} 份活文档）`);
};

if (require.main === module) {
    main();
}
