import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { verifyDocs } from './verify-docs.js';

const WITH_TEMP_REPO = (run: (dir: string) => void): void => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-docs-test-'));
    try {
        createValidRepo(dir);
        run(dir);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
};

const write = (dir: string, relPath: string, content: string): void => {
    const fullPath = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
};

function createValidRepo(dir: string): void {
    write(dir, 'package.json', JSON.stringify({ scripts: { 'verify:docs': 'node dist/verify-docs.js', check: 'x' } }));
    write(dir, '.ci-node-version', '26.13.1\n');
    write(dir, '.node-version', '24\n');
    write(dir, '.hugo-version', '0.172.0\n');

    write(dir, 'AGENTS.md', '# AGENTS\n\n[docs](docs/README.md)\n');
    write(dir, 'scripts/AGENTS.md', '# scripts AGENTS\n');
    write(dir, 'README.md', '# Blog\n\n[文档索引](docs/README.md)\n\n```bash\npnpm run verify:docs\n```\n');
    write(
        dir,
        'docs/README.md',
        '**何时读我**：索引\n**单一事实来源**：无\n**维护边界**：无\n\n# 文档索引\n\n- [CI](CI.md)\n- [项目状态](项目状态.md)\n',
    );
    write(
        dir,
        'docs/CI.md',
        '**何时读我**：CI\n**单一事实来源**：workflow\n**维护边界**：无\n\n' +
            '# CI\n\nNode 26.13.1 / Pages 24 / Hugo 0.172.0\n\n[ci](../.github/workflows/ci.yml)\n',
    );
    write(dir, 'docs/项目状态.md', '# 项目状态\n\n历史快照。\n');
    write(dir, '.github/workflows/ci.yml', 'name: CI\n');
}

test('verifyDocs 在合法文档结构下无错误', () => {
    WITH_TEMP_REPO((dir) => {
        assert.deepEqual(verifyDocs(dir), []);
    });
});

test('verifyDocs 能检出相对链接断链', () => {
    WITH_TEMP_REPO((dir) => {
        write(dir, 'README.md', '# Blog\n\n[不存在的文档](docs/missing.md)\n');
        const errors = verifyDocs(dir);
        assert.ok(errors.some((msg) => msg.includes('存在断链')));
    });
});

test('verifyDocs 能检出文档中不存在的 pnpm 脚本', () => {
    WITH_TEMP_REPO((dir) => {
        write(dir, 'README.md', '# Blog\n\n```bash\npnpm run verify:docs\npnpm run ghost\n```\n');
        const errors = verifyDocs(dir);
        assert.ok(errors.some((msg) => msg.includes('ghost')));
    });
});

test('verifyDocs 能检出未登记到 CI 文档的工作流', () => {
    WITH_TEMP_REPO((dir) => {
        write(dir, '.github/workflows/codeql.yml', 'name: CodeQL\n');
        const errors = verifyDocs(dir);
        assert.ok(errors.some((msg) => msg.includes('codeql.yml')));
    });
});

test('verifyDocs 能检出索引漏登记与缺失的文档定位头', () => {
    WITH_TEMP_REPO((dir) => {
        write(dir, 'docs/待办清单.md', '# 待办\n');
        write(dir, 'docs/CI.md', '# CI\n');
        const errors = verifyDocs(dir);
        assert.ok(errors.some((msg) => msg.includes('索引未登记 docs/待办清单.md')));
        assert.ok(errors.some((msg) => msg.includes('docs/CI.md: 顶部缺少')));
    });
});

test('verifyDocs 能检出 AGENTS.md 与 scripts/AGENTS.md 失控膨胀', () => {
    WITH_TEMP_REPO((dir) => {
        write(dir, 'AGENTS.md', `${'x\n'.repeat(201)}`);
        write(dir, 'scripts/AGENTS.md', `${'y\n'.repeat(121)}`);
        const errors = verifyDocs(dir);
        assert.ok(errors.some((msg) => msg.includes('AGENTS.md: 超出上限')));
        assert.ok(errors.some((msg) => msg.includes('scripts/AGENTS.md: 超出上限')));
    });
});
