import assert from 'node:assert/strict';
import test from 'node:test';

import { extractSummarySection, stripHtmlComments, validatePrBody } from './check-pr-body.js';

test('stripHtmlComments 移除 HTML 注释但保留正文', () => {
    const input = '<!-- 注释 -->\n## 变更摘要\n新增防篡改门禁与文档校验。';
    assert.equal(stripHtmlComments(input).trim(), '## 变更摘要\n新增防篡改门禁与文档校验。');
});

test('extractSummarySection 提取变更摘要段落', () => {
    const body = '## 变更摘要\n\n完善 AI 原生仓库治理门禁。\n\n## 关联\n\nRefs: #54';
    assert.equal(extractSummarySection(body), '完善 AI 原生仓库治理门禁。');
});

test('validatePrBody 对合规 PR 描述返回通过', () => {
    const body = '## 变更摘要\n\n落地防篡改门禁、PR 描述校验与 Issue 清单同步。\n\n## 关联\n\nRefs: #54';
    const res = validatePrBody(body, 'androidpoeple-agent-bot');
    assert.equal(res.ok, true);
    assert.equal(res.skipped, false);
});

test('validatePrBody 拦截空描述与空变更摘要', () => {
    const empty = validatePrBody('<!-- 只有注释 -->', 'alice');
    assert.equal(empty.ok, false);

    const emptySummary = validatePrBody('## 变更摘要\n\n## 关联\n\n这是一个关联说明，长度超过十五个字符。', 'alice');
    assert.equal(emptySummary.ok, false);
    assert.ok(emptySummary.errors.some((e) => e.includes('变更摘要')));
});

test('validatePrBody 拦截残留占位符并跳过 dependabot', () => {
    const placeholder = validatePrBody('## 变更摘要\n\n[请填写具体变更内容] 这里还有其他文字', 'alice');
    assert.equal(placeholder.ok, false);

    const bot = validatePrBody('', 'dependabot[bot]');
    assert.equal(bot.ok, true);
    assert.equal(bot.skipped, true);
});
