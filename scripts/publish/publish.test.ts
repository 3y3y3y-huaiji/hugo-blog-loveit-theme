import assert from 'node:assert/strict';
import test from 'node:test';

import { downgradeHextraShortcodes, parseFrontMatterAndBody, resolveAbsoluteUrl } from './markdown.js';
import { buildIndexHtml, buildPreviewHtml } from './preview.js';
import type { ParsedPost } from './types.js';
import { compileForWeChat, formatLatexForWeChat } from './wechat.js';
import { buildWeChatDraftPayload, pushWeChatDraft } from './wechat-api.js';
import { compileForZhihu } from './zhihu.js';

const BASE_URL = 'https://blog.sumingkai.de5.net/';

const SAMPLE_POST: ParsedPost = {
    slug: 'lean4-math-demo',
    sourcePath: 'content/posts/lean4-math-demo.md',
    canonicalUrl: `${BASE_URL}posts/lean4-math-demo/`,
    meta: {
        title: '用 Lean 4 验证不等式',
        date: '2026-12-11T15:00:00+08:00',
        description: '从数学推导到形式化证明的实战记录。',
        author: '安卓人',
        draft: false,
        tags: ['Lean 4', '数学'],
        categories: ['技术'],
        channels: ['wechat', 'zhihu'],
        canonicalNote: true,
    },
    body: [
        '{{< callout type="info" >}}',
        '本文演示多平台编译效果。',
        '{{< /callout >}}',
        '',
        '## 核心结论',
        '',
        '对于任意 $x \\in \\mathbb{R}$，都有 $x^2 \\ge 0$。详见 [仓库首页](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme)。',
        '',
        '$$ \\sum_{i=1}^{n} i = \\frac{n(n+1)}{2} $$',
        '',
        '![架构图](/images/og-cover.png)',
        '',
        '```lean',
        'theorem sq_nonneg (x : Int) : 0 <= x * x := by nlinarith',
        '```',
    ].join('\n'),
};

test('parseFrontMatterAndBody 支持 TOML 与分发字段解析', () => {
    const raw = [
        '+++',
        'title = "测试文章"',
        'date = 2026-12-11T10:00:00+08:00',
        'draft = false',
        'channels = ["wechat", "zhihu"]',
        'canonical_note = true',
        '+++',
        '',
        '正文第一段。',
    ].join('\n');

    const { meta, body } = parseFrontMatterAndBody(raw);
    assert.equal(meta.title, '测试文章');
    assert.equal(meta.draft, false);
    assert.deepEqual(meta.channels, ['wechat', 'zhihu']);
    assert.equal(meta.canonicalNote, true);
    assert.equal(body, '正文第一段。');
});

test('downgradeHextraShortcodes 将 callout 降级为标准引用且不改动代码块', () => {
    const md = [
        '{{< callout type="warning" >}}',
        '注意边界条件',
        '{{< /callout >}}',
        '```md',
        '{{< callout >}}',
        '```',
    ].join('\n');
    const out = downgradeHextraShortcodes(md);
    assert.ok(out.includes('> **注意**'));
    assert.ok(out.includes('> 注意边界条件'));
    assert.ok(out.includes('```md\n{{< callout >}}\n```'));
});

test('resolveAbsoluteUrl 补全相对路径并保留绝对 URL', () => {
    assert.equal(resolveAbsoluteUrl('/images/a.png', BASE_URL), 'https://blog.sumingkai.de5.net/images/a.png');
    assert.equal(resolveAbsoluteUrl('https://example.com/x', BASE_URL), 'https://example.com/x');
});

test('formatLatexForWeChat 将常见 LaTeX 符号与上下标转为安全 HTML', () => {
    const out = formatLatexForWeChat('x^2 + y_{i} \\ge 0 \\forall x \\in \\mathbb{R}');
    assert.ok(out.includes('x<sup>2</sup>'));
    assert.ok(out.includes('y<sub>i</sub>'));
    assert.ok(out.includes('≥'));
    assert.ok(out.includes('∀'));
    assert.ok(out.includes('ℝ'));
});

test('compileForWeChat 生成内联样式 HTML、外链脚注与原文出处', () => {
    const res = compileForWeChat(SAMPLE_POST, BASE_URL);
    assert.equal(res.footnotes.length, 1);
    assert.equal(res.footnotes[0].url, 'https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme');
    assert.ok(res.html.includes('参考链接'));
    assert.ok(res.html.includes('style="'));
    assert.ok(res.html.includes('https://blog.sumingkai.de5.net/images/og-cover.png'));
    assert.ok(res.html.includes('本文首发于个人博客'));
    assert.ok(!res.html.includes('{{< callout'));
});

test('compileForZhihu 展开块级公式、补全图片绝对路径并追加出处', () => {
    const res = compileForZhihu(SAMPLE_POST, BASE_URL);
    assert.ok(res.markdown.startsWith('# 用 Lean 4 验证不等式'));
    assert.ok(res.markdown.includes('\n$$\n\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}\n$$\n'));
    assert.ok(res.markdown.includes('![架构图](https://blog.sumingkai.de5.net/images/og-cover.png)'));
    assert.ok(res.markdown.includes('本文首发于个人博客'));
    assert.ok(!res.markdown.includes('{{< callout'));
});

test('buildPreviewHtml 与 buildIndexHtml 输出完整工作台 HTML', () => {
    const wechat = compileForWeChat(SAMPLE_POST, BASE_URL);
    const zhihu = compileForZhihu(SAMPLE_POST, BASE_URL);
    const preview = buildPreviewHtml(wechat, zhihu);
    assert.ok(preview.includes('一键复制微信富文本'));
    assert.ok(preview.includes('一键复制知乎 Markdown'));

    const index = buildIndexHtml([{ slug: SAMPLE_POST.slug, title: SAMPLE_POST.meta.title, date: '2026-12-11' }]);
    assert.ok(index.includes('lean4-math-demo/preview.html'));
});

test('pushWeChatDraft 在 dry-run 下生成合法草稿箱负载且不发网络请求', async () => {
    const wechat = compileForWeChat(SAMPLE_POST, BASE_URL);
    const payload = buildWeChatDraftPayload(wechat, 'thumb_123');
    assert.equal(payload.articles[0].thumb_media_id, 'thumb_123');
    assert.equal(payload.articles[0].content_source_url, SAMPLE_POST.canonicalUrl);

    const res = await pushWeChatDraft(wechat, { appId: '', appSecret: '', dryRun: true });
    assert.equal(res.dryRun, true);
    assert.equal(res.payload.articles[0].title, SAMPLE_POST.meta.title);
});
