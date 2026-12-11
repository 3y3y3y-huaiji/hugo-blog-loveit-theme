import type { WeChatCompileResult, ZhihuCompileResult } from './types.js';

const escapeHtml = (text: string): string =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const safeJsonForScript = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c');

/**
 * 生成单篇文章的本地多平台一键预览与复制工作台（微信公众号 + 知乎专栏）。
 */
export const buildPreviewHtml = (wechat: WeChatCompileResult, zhihu: ZhihuCompileResult): string => {
    const payload = safeJsonForScript({
        slug: wechat.slug,
        title: wechat.title,
        wechatHtml: wechat.html,
        zhihuMarkdown: zhihu.markdown,
    });

    return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>多平台发布预览 · ${escapeHtml(wechat.title)}</title>
  <style>
    :root { color-scheme: light; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; }
    body { margin: 0; background: #f1f5f9; color: #0f172a; }
    header { position: sticky; top: 0; z-index: 10; background: #ffffff; border-bottom: 1px solid #e2e8f0; padding: 14px 24px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    h1 { font-size: 16px; margin: 0; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    button { border: 1px solid #cbd5e1; background: #ffffff; color: #0f172a; padding: 8px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; font-weight: 600; }
    button.primary { background: #2563eb; border-color: #2563eb; color: #ffffff; }
    button:hover { opacity: 0.92; }
    #status { font-size: 12px; color: #16a34a; font-weight: 600; }
    main { max-width: 1280px; margin: 20px auto; padding: 0 20px 40px; display: grid; grid-template-columns: minmax(340px, 430px) 1fr; gap: 20px; align-items: start; }
    @media (max-width: 960px) { main { grid-template-columns: 1fr; } }
    .panel { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06); }
    .panel-header { background: #f8fafc; border-bottom: 1px solid #e2e8f0; padding: 10px 16px; font-size: 13px; font-weight: 700; display: flex; justify-content: space-between; align-items: center; }
    .wechat-body { padding: 20px; max-height: 78vh; overflow-y: auto; }
    .zhihu-body { margin: 0; padding: 16px; background: #0f172a; color: #e2e8f0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; line-height: 1.65; white-space: pre-wrap; word-break: break-word; max-height: 78vh; overflow-y: auto; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>多平台发布预览 · ${escapeHtml(wechat.title)}</h1>
      <div id="status"></div>
    </div>
    <div class="actions">
      <button class="primary" id="btn-copy-wechat" type="button">一键复制微信富文本</button>
      <button id="btn-copy-zhihu" type="button">一键复制知乎 Markdown</button>
      <button id="btn-download-zhihu" type="button">下载 zhihu.md（知乎导入）</button>
    </div>
  </header>
  <main>
    <section class="panel">
      <div class="panel-header"><span>微信公众号预览（手机宽度）</span><span>脚注 ${wechat.footnotes.length} 条</span></div>
      <div class="wechat-body" id="wechat-preview">${wechat.html}</div>
    </section>
    <section class="panel">
      <div class="panel-header"><span>知乎专栏 Markdown（支持直接导入）</span><span>图片 ${zhihu.imageUrls.length} 张</span></div>
      <pre class="zhihu-body" id="zhihu-preview">${escapeHtml(zhihu.markdown)}</pre>
    </section>
  </main>
  <script id="publish-payload" type="application/json">${payload}</script>
  <script>
    const data = JSON.parse(document.getElementById('publish-payload').textContent || '{}');
    const statusEl = document.getElementById('status');
    const showStatus = (msg) => { statusEl.textContent = msg; setTimeout(() => { statusEl.textContent = ''; }, 3000); };

    document.getElementById('btn-copy-wechat').addEventListener('click', async () => {
      try {
        if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
          const item = new ClipboardItem({
            'text/html': new Blob([data.wechatHtml], { type: 'text/html' }),
            'text/plain': new Blob([document.getElementById('wechat-preview').innerText], { type: 'text/plain' }),
          });
          await navigator.clipboard.write([item]);
        } else {
          await navigator.clipboard.writeText(data.wechatHtml);
        }
        showStatus('已复制微信富文本，可直接粘贴到公众号编辑器');
      } catch (err) {
        showStatus('复制失败，请检查浏览器剪贴板权限');
      }
    });

    document.getElementById('btn-copy-zhihu').addEventListener('click', async () => {
      await navigator.clipboard.writeText(data.zhihuMarkdown);
      showStatus('已复制知乎 Markdown');
    });

    document.getElementById('btn-download-zhihu').addEventListener('click', () => {
      const blob = new Blob([data.zhihuMarkdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = data.slug + '-zhihu.md';
      a.click();
      URL.revokeObjectURL(url);
      showStatus('已下载 ' + data.slug + '-zhihu.md，可在知乎专栏点「导入文档」');
    });
  </script>
</body>
</html>
`;
};

export const buildIndexHtml = (entries: ReadonlyArray<{ slug: string; title: string; date: string }>): string => {
    const listHtml =
        entries.length === 0
            ? '<p>当前暂无可发布的非草稿文章。</p>'
            : `<ul>${entries
                  .map(
                      (entry) =>
                          `<li><a href="./${encodeURIComponent(entry.slug)}/preview.html">${escapeHtml(entry.title)}</a> <small>(${escapeHtml(entry.date || '无日期')})</small></li>`,
                  )
                  .join('')}</ul>`;

    return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>多平台发布工作台</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; max-width: 760px; margin: 40px auto; padding: 0 20px; color: #0f172a; line-height: 1.8; }
    a { color: #2563eb; text-decoration: none; font-weight: 600; }
    a:hover { text-decoration: underline; }
    small { color: #64748b; }
  </style>
</head>
<body>
  <h1>博客多平台发布工作台（微信公众号 / 知乎专栏）</h1>
  ${listHtml}
</body>
</html>
`;
};
