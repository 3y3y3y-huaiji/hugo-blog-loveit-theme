import assert from 'node:assert/strict';
import test from 'node:test';
import {
    classifyPrTier,
    computeDependencyDag,
    detectBlockerCycles,
    extractBlockedByRefs,
    selectDominoPlan,
    type DominoPrInput,
} from './domino-refresh';

const makePr = (overrides: Partial<DominoPrInput> & { number: number }): DominoPrInput => ({
    isDraft: false,
    isCrossRepository: false,
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'BEHIND',
    updatedAt: '2026-12-25T00:00:00Z',
    autoMergeEnabled: true,
    labels: [],
    labelsTruncated: false,
    changedFiles: ['content/posts/demo.md'],
    filesTruncated: false,
    statusContexts: [],
    contextsTruncated: false,
    ...overrides,
});

test('extractBlockedByRefs 解析多条依赖并忽略注释与围栏代码块', () => {
    const body = [
        '<!-- Depends on #999 -->',
        'Depends on #12, #15 and #12',
        'Blocked by: #20 / #21',
        '```markdown',
        'Depends on #888',
        '```',
        '~~~',
        'Blocked by #777',
        '~~~',
        'Depends on #30 & #31',
    ].join('\n');

    assert.deepEqual(extractBlockedByRefs(body), [12, 15, 20, 21, 30, 31]);
});

test('detectBlockerCycles 检出自环与多节点环并按最小号规范旋转', () => {
    assert.deepEqual(detectBlockerCycles({ 10: [10] }), [[10, 10]]);
    assert.deepEqual(detectBlockerCycles({ 12: [11], 11: [10], 10: [12] }), [[10, 12, 11, 10]]);
});

test('computeDependencyDag 计算严格单调秩、传递解锁计数与级联隔离', () => {
    // 10 -> 11 -> 12, 10 -> 13; 20 <-> 21 -> 22; 30 -> 999 (外部未决) -> 31
    const dag = computeDependencyDag([10, 11, 12, 13, 20, 21, 22, 30, 31], {
        11: [10],
        12: [11],
        13: [10],
        20: [21],
        21: [20],
        22: [21],
        30: [999],
        31: [30],
    });

    assert.equal(dag.ranks[10], 0);
    assert.equal(dag.ranks[11], 1);
    assert.equal(dag.ranks[12], 2);
    assert.equal(dag.ranks[13], 1);
    assert.equal(dag.unblockCounts[10], 3);
    assert.equal(dag.unblockCounts[11], 1);
    assert.equal(dag.unblockCounts[12], 0);
    assert.deepEqual(dag.topoOrder, [10, 11, 13, 12]);
    assert.ok(20 in dag.cycleBlocked && 21 in dag.cycleBlocked && 22 in dag.cycleBlocked);
    assert.deepEqual(dag.externalBlocked[30], [999]);
    assert.deepEqual(dag.externalBlocked[31], [999]);
});

test('classifyPrTier 区分 docs_only、leaf 与 root 并对截断列表 Fail-Closed', () => {
    assert.equal(classifyPrTier(['content/posts/a.md', 'docs/CI.md']), 'docs_only');
    assert.equal(classifyPrTier(['layouts/home.html', 'static/site.webmanifest']), 'leaf');
    assert.equal(classifyPrTier(['.github/workflows/ci.yml']), 'root');
    assert.equal(classifyPrTier(['scripts/verify-build.ts']), 'root');
    assert.equal(classifyPrTier(['hugo.toml']), 'root');
    assert.equal(classifyPrTier(['content/posts/a.md'], true), 'root');
    assert.equal(classifyPrTier([]), 'root');
});

test('selectDominoPlan 按瓶颈优先推进下游等待数最多的 PR', () => {
    const prs = [
        makePr({ number: 10, changedFiles: ['content/posts/a.md'] }),
        makePr({ number: 20, changedFiles: ['content/posts/b.md'] }),
        makePr({ number: 21, changedFiles: ['content/posts/c.md'] }),
        makePr({ number: 22, changedFiles: ['content/posts/d.md'] }),
    ];

    const plan = selectDominoPlan(prs, {
        openBlockersByPr: { 21: [20], 22: [21] },
        maxRefreshes: 1,
        nowMs: Date.parse('2026-12-25T00:10:00Z'),
    });

    // PR #20 虽然后建，但解锁 #21/#22 共 2 个下游，应排在 #10 前面
    assert.deepEqual(plan.selected, [20]);
    assert.equal(plan.reason, 'docs_only-single');
});

test('selectDominoPlan 在 Root 在途时暂停，并在头节点失败时自动故障转移', () => {
    const rootRunning = makePr({
        number: 5,
        mergeStateStatus: 'BLOCKED',
        changedFiles: ['scripts/verify-build.ts'],
        statusContexts: [{ status: 'IN_PROGRESS', conclusion: null }],
    });
    const behindDoc = makePr({ number: 6, changedFiles: ['content/posts/a.md'] });

    const paused = selectDominoPlan([rootRunning, behindDoc], {
        nowMs: Date.parse('2026-12-25T00:10:00Z'),
    });
    assert.deepEqual(paused.selected, []);
    assert.equal(paused.reason, 'root-in-flight');

    const rootFailed = makePr({
        number: 5,
        mergeStateStatus: 'UNSTABLE',
        changedFiles: ['scripts/verify-build.ts'],
        statusContexts: [{ status: 'COMPLETED', conclusion: 'FAILURE' }],
    });
    const failover = selectDominoPlan([rootFailed, behindDoc], {
        nowMs: Date.parse('2026-12-25T00:10:00Z'),
    });
    assert.deepEqual(failover.selected, [6]);
});

test('selectDominoPlan 支持文件不相交并行刷新、Root 串行 k=1 与防饥饿提权', () => {
    const docA = makePr({ number: 11, changedFiles: ['content/posts/shared.md'] });
    const docB = makePr({ number: 12, changedFiles: ['content/posts/shared.md'] });
    const docC = makePr({ number: 13, changedFiles: ['content/posts/other.md'] });
    const rootPr = makePr({
        number: 14,
        changedFiles: ['.github/workflows/ci.yml'],
        updatedAt: '2026-12-24T20:00:00Z',
    });

    // 文件冲突的 #12 被跳过，仅 #11 与不相交的 #13 并行刷新
    const batch = selectDominoPlan([docA, docB, docC], {
        maxRefreshes: 2,
        nowMs: Date.parse('2026-12-25T00:10:00Z'),
    });
    assert.deepEqual(batch.selected, [11, 13]);
    assert.equal(batch.reason, 'leaf-disjoint-batch');

    // 等待超时的 Root PR 触发防饥饿提权，且严格 k=1
    const promoted = selectDominoPlan([docA, docC, rootPr], {
        maxRefreshes: 2,
        nowMs: Date.parse('2026-12-25T00:10:00Z'),
    });
    assert.deepEqual(promoted.selected, [14]);
    assert.equal(promoted.reason, 'root-aging-promoted');
});

test('extractBlockedByRefs 支持连字符 Blocked-by 与 Depends-on 语法', () => {
    const body = 'Blocked-by: #110\nDepends-on: #111, #112';
    assert.deepEqual(extractBlockedByRefs(body), [110, 111, 112]);
});

test('selectDominoPlan 在前置依赖刚合并后自动刷新落后的 BLOCKED 下游 PR，但不重刷普通失败 PR', () => {
    const freshlyUnblocked = makePr({
        number: 111,
        mergeStateStatus: 'BLOCKED',
        hadResolvedBlocker: true,
        isBehindMain: true,
        statusContexts: [{ status: 'COMPLETED', conclusion: 'FAILURE' }],
    });
    const ordinaryFailed = makePr({
        number: 112,
        mergeStateStatus: 'BLOCKED',
        hadResolvedBlocker: false,
        isBehindMain: true,
        statusContexts: [{ status: 'COMPLETED', conclusion: 'FAILURE' }],
    });
    const plan = selectDominoPlan([freshlyUnblocked, ordinaryFailed], {
        nowMs: Date.parse('2026-12-26T00:10:00Z'),
    });
    assert.deepEqual(plan.selected, [111]);
});
