import assert from 'node:assert/strict';
import test from 'node:test';

import { ALLOW_GATE_EDIT_LABEL, evaluateAntiTamper, isProtectedGatePath } from './check-anti-tamper.js';

test('isProtectedGatePath 正确识别受保护路径并放行单测文件', () => {
    assert.equal(isProtectedGatePath('.github/workflows/ci.yml'), true);
    assert.equal(isProtectedGatePath('.github/zizmor.yml'), true);
    assert.equal(isProtectedGatePath('.github/dependabot.yml'), true);
    assert.equal(isProtectedGatePath('.github/codeql/codeql-config.yml'), true);
    assert.equal(isProtectedGatePath('AGENTS.md'), true);
    assert.equal(isProtectedGatePath('eslint.config.js'), true);
    assert.equal(isProtectedGatePath('tsconfig.scripts.json'), true);
    assert.equal(isProtectedGatePath('playwright.config.ts'), true);
    assert.equal(isProtectedGatePath('scripts/verify-docs.ts'), true);
    assert.equal(isProtectedGatePath('scripts/check-anti-tamper.ts'), true);
    assert.equal(isProtectedGatePath('scripts/sync-issue-checklist.ts'), true);

    assert.equal(isProtectedGatePath('scripts/check-anti-tamper.test.ts'), false);
    assert.equal(isProtectedGatePath('scripts/verify-docs.test.ts'), false);
    assert.equal(isProtectedGatePath('content/posts/hello.md'), false);
    assert.equal(isProtectedGatePath('docs/CI.md'), false);
});

test('evaluateAntiTamper 在无受保护改动时通过', () => {
    const res = evaluateAntiTamper(['content/posts/demo.md', 'scripts/check-anti-tamper.test.ts'], []);
    assert.equal(res.ok, true);
    assert.equal(res.bypassed, false);
    assert.deepEqual(res.violations, []);
});

test('evaluateAntiTamper 在缺少 allow-gate-edit 标签时拦截受保护改动', () => {
    const res = evaluateAntiTamper(['.github/workflows/ci.yml', 'content/posts/demo.md'], ['enhancement']);
    assert.equal(res.ok, false);
    assert.equal(res.bypassed, false);
    assert.deepEqual(res.violations, ['.github/workflows/ci.yml']);
});

test('evaluateAntiTamper 在持有 allow-gate-edit 标签时放行', () => {
    const res = evaluateAntiTamper(['AGENTS.md', 'scripts/verify-docs.ts'], [ALLOW_GATE_EDIT_LABEL]);
    assert.equal(res.ok, true);
    assert.equal(res.bypassed, true);
    assert.deepEqual(res.violations, ['AGENTS.md', 'scripts/verify-docs.ts']);
});
