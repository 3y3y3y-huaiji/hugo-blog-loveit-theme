<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:atom="http://www.w3.org/2005/Atom">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html xmlns="http://www.w3.org/1999/xhtml" lang="zh-CN">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <title><xsl:value-of select="/rss/channel/title"/> — RSS 订阅源</title>
        <style type="text/css">
          :root {
            --bg: #ffffff;
            --fg: #18181b;
            --muted: #52525b;
            --card: #f8fafc;
            --border: #e4e4e7;
            --accent: #2563eb;
          }
          @media (prefers-color-scheme: dark) {
            :root {
              --bg: #0a0a0a;
              --fg: #f4f4f5;
              --muted: #a1a1aa;
              --card: #141416;
              --border: #27272a;
              --accent: #60a5fa;
            }
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            padding: 2rem 1.25rem 4rem;
            background: var(--bg);
            color: var(--fg);
            font-family: system-ui, -apple-system, "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Noto Sans SC", "Microsoft YaHei", sans-serif;
            line-height: 1.65;
          }
          main {
            max-width: 48rem;
            margin: 0 auto;
          }
          .notice {
            padding: 0.875rem 1rem;
            margin-bottom: 1.75rem;
            border: 1px solid var(--border);
            border-radius: 0.75rem;
            background: var(--card);
            color: var(--muted);
            font-size: 0.92rem;
          }
          .notice code {
            padding: 0.15rem 0.35rem;
            border-radius: 0.3rem;
            border: 1px solid var(--border);
            background: var(--bg);
            color: var(--fg);
            font-size: 0.85em;
            word-break: break-all;
          }
          header {
            margin-bottom: 2rem;
            padding-bottom: 1.25rem;
            border-bottom: 1px solid var(--border);
          }
          h1 {
            margin: 0 0 0.5rem;
            font-size: 1.75rem;
            line-height: 1.3;
          }
          .desc {
            margin: 0 0 0.75rem;
            color: var(--muted);
          }
          a {
            color: var(--accent);
            text-decoration: none;
          }
          a:hover { text-decoration: underline; }
          .list {
            list-style: none;
            margin: 0;
            padding: 0;
            display: grid;
            gap: 0.875rem;
          }
          .item {
            padding: 1rem 1.125rem;
            border: 1px solid var(--border);
            border-radius: 0.75rem;
            background: var(--card);
          }
          .item-title {
            margin: 0;
            font-size: 1.08rem;
            font-weight: 600;
            line-height: 1.4;
          }
          .item-meta {
            margin-top: 0.35rem;
            font-size: 0.85rem;
            color: var(--muted);
          }
        </style>
      </head>
      <body>
        <main>
          <div class="notice">
            这是一个 <strong>RSS 2.0 订阅源</strong>。复制本页地址
            <code><xsl:value-of select="/rss/channel/atom:link[@rel='self']/@href"/></code>
            添加到你的 RSS 阅读器即可订阅更新（支持全文阅读）。
          </div>
          <header>
            <h1><xsl:value-of select="/rss/channel/title"/></h1>
            <p class="desc"><xsl:value-of select="/rss/channel/description"/></p>
            <p class="desc" style="font-size:0.9rem;margin-bottom:0;">
              <a>
                <xsl:attribute name="href"><xsl:value-of select="/rss/channel/link"/></xsl:attribute>
                返回站点首页 →
              </a>
            </p>
          </header>
          <ul class="list">
            <xsl:for-each select="/rss/channel/item">
              <li class="item">
                <p class="item-title">
                  <a>
                    <xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute>
                    <xsl:value-of select="title"/>
                  </a>
                </p>
                <div class="item-meta">
                  <xsl:value-of select="pubDate"/>
                </div>
              </li>
            </xsl:for-each>
          </ul>
        </main>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
