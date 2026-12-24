import assert from 'node:assert/strict';
import test from 'node:test';

import {
    BOT_HANDLE,
    LABEL_AGENT_QUEUE,
    LABEL_EXTERNAL_REQUEST,
    LABEL_MAINTAINER_REQUEST,
    classifyMention,
    evaluatePrGuard,
    extractAddedDiffLines,
    scanTextForSecrets,
} from './check-agent-guard.js';

test('scanTextForSecrets 能检出常见凭证并放行正常文本', () => {
    const fakeGhPat = `ghp_${'a'.repeat(36)}`;
    const fakeNvKey = `nvapi-${'B'.repeat(24)}`;
    assert.ok(scanTextForSecrets(`token=${fakeGhPat}`).length > 0);
    assert.ok(scanTextForSecrets(`key=${fakeNvKey}`).length > 0);
    assert.deepEqual(scanTextForSecrets('普通技术博客内容与 KaTeX 公式 $E = mc^2$'), []);
});

test('extractAddedDiffLines 只提取新增代码行并忽略 +++ 头', () => {
    const diff = ['--- a/foo.ts', '+++ b/foo.ts', '@@ -1 +1,2 @@', ' unchanged', '-removed', '+const a = 1;'].join(
        '\n',
    );
    assert.deepEqual(extractAddedDiffLines(diff), ['const a = 1;']);
});

test('evaluatePrGuard 对 external-request 强制锁死受保护路径且拦截凭证泄漏', () => {
    const clean = evaluatePrGuard({
        addedLines: ['export const ok = true;'],
        prBody: '更新文章',
        changedFiles: ['content/posts/hello.md'],
        labels: [LABEL_EXTERNAL_REQUEST],
    });
    assert.equal(clean.ok, true);

    const externalGate = evaluatePrGuard({
        addedLines: ['name: CI'],
        prBody: '尝试修改 CI',
        changedFiles: ['.github/workflows/ci.yml'],
        labels: [LABEL_EXTERNAL_REQUEST, 'allow-gate-edit'],
    });
    assert.equal(externalGate.ok, false);
    assert.deepEqual(externalGate.externalGateViolations, ['.github/workflows/ci.yml']);

    const leaked = evaluatePrGuard({
        addedLines: [`const k = "ghp_${'Z'.repeat(36)}";`],
        prBody: '正常摘要',
        changedFiles: ['scripts/demo.ts'],
        labels: [],
    });
    assert.equal(leaked.ok, false);
    assert.ok(leaked.secretFindings.length > 0);
});

test('classifyMention 按 author_association 正确分级并忽略机器人', () => {
    const owner = classifyMention({
        text: `${BOT_HANDLE} 请帮忙修复这个链接`,
        authorLogin: '3y3y3y-huaiji',
        authorAssociation: 'OWNER',
    });
    assert.equal(owner.shouldAct, true);
    assert.equal(owner.tier, LABEL_MAINTAINER_REQUEST);
    assert.deepEqual(owner.labelsToAdd, [LABEL_AGENT_QUEUE, LABEL_MAINTAINER_REQUEST]);
    assert.equal(owner.shouldReply, false);

    const external = classifyMention({
        text: `Hi ${BOT_HANDLE} please check`,
        authorLogin: 'random-user',
        authorAssociation: 'NONE',
    });
    assert.equal(external.shouldAct, true);
    assert.equal(external.tier, LABEL_EXTERNAL_REQUEST);
    assert.deepEqual(external.labelsToAdd, [LABEL_AGENT_QUEUE, LABEL_EXTERNAL_REQUEST]);
    assert.equal(external.shouldReply, true);

    const bot = classifyMention({
        text: `${BOT_HANDLE} self ping`,
        authorLogin: 'androidpoeple-agent-bot',
        authorType: 'Bot',
        authorAssociation: 'COLLABORATOR',
    });
    assert.equal(bot.shouldAct, false);

    const researchMaintainer = classifyMention({
        text: '@androidpoeple-research-bot 请帮忙复核这篇论文数据',
        authorLogin: '3y3y3y-huaiji',
        authorAssociation: 'OWNER',
    });
    assert.equal(researchMaintainer.shouldAct, true);
    assert.equal(researchMaintainer.tier, LABEL_MAINTAINER_REQUEST);
    assert.deepEqual(researchMaintainer.labelsToAdd, [LABEL_AGENT_QUEUE, LABEL_MAINTAINER_REQUEST]);
    assert.equal(researchMaintainer.shouldReply, false);

    const researchExternal = classifyMention({
        text: 'Hi @androidpoeple-research-bot please review',
        authorLogin: 'external-contributor',
        authorAssociation: 'NONE',
    });
    assert.equal(researchExternal.shouldAct, true);
    assert.equal(researchExternal.tier, LABEL_EXTERNAL_REQUEST);
    assert.deepEqual(researchExternal.labelsToAdd, [LABEL_AGENT_QUEUE, LABEL_EXTERNAL_REQUEST]);
    assert.equal(researchExternal.shouldReply, true);

    const researchBotAuthor = classifyMention({
        text: `${BOT_HANDLE} cross ping`,
        authorLogin: 'androidpoeple-research-bot',
        authorAssociation: 'COLLABORATOR',
    });
    assert.equal(researchBotAuthor.shouldAct, false);
});
