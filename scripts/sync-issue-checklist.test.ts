import assert from 'node:assert/strict';
import test from 'node:test';

import {
    applyChecklistUpdates,
    extractImplicitIssueNumbers,
    parseChecklistDirectives,
} from './sync-issue-checklist.js';

test('extractImplicitIssueNumbers 解析 Refs / Part of / Closes / (#N)', () => {
    const msg = 'feat(ci): add gates (#54)\n\nRefs: #54\nPart of #12';
    assert.deepEqual(extractImplicitIssueNumbers(msg), [54, 12]);
});

test('parseChecklistDirectives 支持隐式关联与显式多 Issue 语法', () => {
    const implicit = parseChecklistDirectives(
        'feat(ci): add foundation\n\nRefs: #54\nCheck: check-anti-tamper.ts, check-pr-body.ts',
    );
    assert.deepEqual(implicit, [{ issueNumber: 54, keywords: ['check-anti-tamper.ts', 'check-pr-body.ts'] }]);

    const explicit = parseChecklistDirectives('chore: sync\n\nDone: #54 AGENTS.md, pr-cleanup.yml; #99 deploy');
    assert.deepEqual(explicit, [
        { issueNumber: 54, keywords: ['AGENTS.md', 'pr-cleanup.yml'] },
        { issueNumber: 99, keywords: ['deploy'] },
    ]);
});

test('applyChecklistUpdates 优先反引号精确匹配、跳过代码块且幂等', () => {
    const body = [
        '## Checklist',
        '',
        '```markdown',
        '- [ ] 示例代码块中的 `check-pr-body.ts` 不应被修改',
        '```',
        '',
        '- [ ] 落地 `check-anti-tamper.ts` 门禁',
        '- [ ] 落地 `check-pr-body.ts` 门禁',
        '- [x] 已完成条目 (`1111111`)',
    ].join('\n');

    const res = applyChecklistUpdates(body, ['check-pr-body.ts', '已完成条目'], 'abc1234');
    assert.equal(res.checkedCount, 1);
    assert.deepEqual(res.matchedKeywords, ['check-pr-body.ts']);
    assert.deepEqual(res.unmatchedKeywords, ['已完成条目']);
    assert.ok(res.updatedBody.includes('- [ ] 示例代码块中的 `check-pr-body.ts` 不应被修改'));
    assert.ok(res.updatedBody.includes('- [x] 落地 `check-pr-body.ts` 门禁 (`abc1234`)'));

    // 再次执行应幂等
    const second = applyChecklistUpdates(res.updatedBody, ['check-pr-body.ts'], 'def5678');
    assert.equal(second.checkedCount, 0);
    assert.equal(second.updatedBody, res.updatedBody);
});
