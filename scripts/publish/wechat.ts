import { downgradeHextraShortcodes, resolveAbsoluteUrl } from './markdown.js';
import type { FootnoteLink, ParsedPost, WeChatCompileResult } from './types.js';

/**
 * 微信公众号方言编译器（零外部依赖）：
 * 1. 全量内联 CSS（微信会剥离 <style> 与大部分 class）；
 * 2. 正文外链自动转为文末「参考链接」脚注（微信正文不可点击外链）；
 * 3. 构建期将 $...$ 与 $$...$$ 公式转为微信兼容的排版数学块（不留裸 $ 或会被剥离的 MathML）；
 * 4. 相对图片路径自动补全为 hugo.toml 的 baseURL 绝对路径；
 * 5. 文末可选追加博客原文出处声明。
 */

const STYLES = {
    wrapper:
        'font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;font-size:15px;line-height:1.8;color:#24292f;letter-spacing:0.02em;word-break:break-word;',
    h1: 'font-size:22px;font-weight:700;color:#111827;margin:26px 0 14px;line-height:1.35;',
    h2: 'font-size:18px;font-weight:700;color:#111827;margin:24px 0 12px;padding-left:10px;border-left:4px solid #2563eb;line-height:1.4;',
    h3: 'font-size:16px;font-weight:700;color:#1f2937;margin:18px 0 10px;line-height:1.45;',
    h4: 'font-size:15px;font-weight:700;color:#374151;margin:14px 0 8px;',
    p: 'margin:0 0 14px;',
    blockquote:
        'margin:16px 0;padding:12px 14px;background:#f6f8fa;border-left:4px solid #94a3b8;color:#475569;border-radius:4px;',
    pre: 'margin:16px 0;padding:14px 16px;background:#1e293b;color:#f8fafc;border-radius:6px;overflow-x:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:13px;line-height:1.6;',
    inlineCode:
        'padding:2px 6px;margin:0 2px;background:#f1f5f9;color:#be123c;border-radius:4px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:13.5px;',
    ul: 'margin:0 0 14px;padding-left:22px;',
    ol: 'margin:0 0 14px;padding-left:22px;',
    li: 'margin:6px 0;',
    table: 'width:100%;border-collapse:collapse;margin:16px 0;font-size:13.5px;',
    th: 'border:1px solid #cbd5e1;background:#f8fafc;padding:8px 10px;text-align:left;font-weight:700;color:#0f172a;',
    td: 'border:1px solid #cbd5e1;padding:8px 10px;color:#334155;',
    hr: 'border:none;border-top:1px solid #e2e8f0;margin:24px 0;',
    img: 'max-width:100%;height:auto;display:block;margin:14px auto;border-radius:6px;',
    caption: 'text-align:center;font-size:12px;color:#64748b;margin:-6px 0 14px;',
    inlineMath: 'font-family:Georgia,"Times New Roman",serif;font-style:italic;color:#0f172a;padding:0 2px;',
    blockMath:
        'margin:16px 0;padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;text-align:center;font-family:Georgia,"Times New Roman",serif;font-size:16px;color:#0f172a;overflow-x:auto;',
    sup: 'font-size:11px;color:#2563eb;font-weight:600;margin-left:1px;',
    footnotesBox:
        'margin-top:26px;padding-top:14px;border-top:1px dashed #cbd5e1;font-size:13px;color:#475569;line-height:1.7;',
    canonicalBox:
        'margin-top:22px;padding:12px 14px;background:#eff6ff;border-radius:6px;font-size:13px;color:#1e3a8a;line-height:1.7;',
} as const;

const LATEX_SYMBOLS: ReadonlyArray<readonly [RegExp, string]> = [
    [/\\mathbb\{R\}/g, 'ℝ'],
    [/\\mathbb\{N\}/g, 'ℕ'],
    [/\\mathbb\{Z\}/g, 'ℤ'],
    [/\\mathbb\{Q\}/g, 'ℚ'],
    [/\\mathbb\{C\}/g, 'ℂ'],
    [/\\alpha\b/g, 'α'],
    [/\\beta\b/g, 'β'],
    [/\\gamma\b/g, 'γ'],
    [/\\delta\b/g, 'δ'],
    [/\\epsilon\b/g, 'ε'],
    [/\\varepsilon\b/g, 'ε'],
    [/\\theta\b/g, 'θ'],
    [/\\lambda\b/g, 'λ'],
    [/\\mu\b/g, 'μ'],
    [/\\pi\b/g, 'π'],
    [/\\sigma\b/g, 'σ'],
    [/\\phi\b/g, 'φ'],
    [/\\omega\b/g, 'ω'],
    [/\\Delta\b/g, 'Δ'],
    [/\\Sigma\b/g, 'Σ'],
    [/\\Omega\b/g, 'Ω'],
    [/\\infty\b/g, '∞'],
    [/\\sum\b/g, '∑'],
    [/\\prod\b/g, '∏'],
    [/\\int\b/g, '∫'],
    [/\\partial\b/g, '∂'],
    [/\\nabla\b/g, '∇'],
    [/\\le\b|\\leq\b/g, '≤'],
    [/\\ge\b|\\geq\b/g, '≥'],
    [/\\ne\b|\\neq\b/g, '≠'],
    [/\\approx\b/g, '≈'],
    [/\\equiv\b/g, '≡'],
    [/\\times\b/g, '×'],
    [/\\cdot\b/g, '·'],
    [/\\pm\b/g, '±'],
    [/\\to\b|\\rightarrow\b/g, '→'],
    [/\\Rightarrow\b/g, '⇒'],
    [/\\iff\b|\\Leftrightarrow\b/g, '⇔'],
    [/\\forall\b/g, '∀'],
    [/\\exists\b/g, '∃'],
    [/\\in\b/g, '∈'],
    [/\\notin\b/g, '∉'],
    [/\\subset\b/g, '⊂'],
    [/\\subseteq\b/g, '⊆'],
    [/\\cup\b/g, '∪'],
    [/\\cap\b/g, '∩'],
    [/\\emptyset\b/g, '∅'],
    [/\\sqrt\{([^}]+)\}/g, '√($1)'],
    [/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1) / ($2)'],
    [/\\text\{([^}]+)\}/g, '$1'],
    [/\\mathrm\{([^}]+)\}/g, '$1'],
    [/\\mathbf\{([^}]+)\}/g, '$1'],
];

const escapeHtml = (text: string): string =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * 将 LaTeX 数学表达式转为微信编辑器安全保留的排版 HTML（Unicode 符号 + sup/sub）。
 */
export const formatLatexForWeChat = (tex: string): string => {
    let formatted = escapeHtml(tex.trim());
    for (const [pattern, replacement] of LATEX_SYMBOLS) {
        formatted = formatted.replace(pattern, replacement);
    }
    formatted = formatted.replace(/\^\{([^}]+)\}/g, '<sup>$1</sup>');
    formatted = formatted.replace(/\^([A-Za-z0-9+-])/g, '<sup>$1</sup>');
    formatted = formatted.replace(/_\{([^}]+)\}/g, '<sub>$1</sub>');
    formatted = formatted.replace(/_([A-Za-z0-9+-])/g, '<sub>$1</sub>');
    return formatted;
};

interface InlineContext {
    baseUrl: string;
    footnotes: FootnoteLink[];
    footnoteByUrl: Map<string, number>;
    imageUrls: string[];
}

const registerFootnote = (ctx: InlineContext, label: string, url: string): number => {
    const existing = ctx.footnoteByUrl.get(url);
    if (existing !== undefined) return existing;
    const index = ctx.footnotes.length + 1;
    ctx.footnoteByUrl.set(url, index);
    ctx.footnotes.push({ index, label, url });
    return index;
};

const renderInline = (raw: string, ctx: InlineContext): string => {
    const tokens: string[] = [];
    const stash = (html: string): string => {
        const idx = tokens.length;
        tokens.push(html);
        return `\u0000T${idx}\u0000`;
    };

    // 1. 先保护行内代码
    let text = raw.replace(/`([^`\n]+)`/g, (_m, code: string) =>
        stash(`<code style="${STYLES.inlineCode}">${escapeHtml(code)}</code>`),
    );

    // 2. 保护行内公式 $...$
    text = text.replace(/\$([^$\n]+?)\$/g, (_m, tex: string) =>
        stash(`<span style="${STYLES.inlineMath}">${formatLatexForWeChat(tex)}</span>`),
    );

    // 3. 图片 ![alt](url)
    text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt: string, url: string) => {
        const absUrl = resolveAbsoluteUrl(url, ctx.baseUrl);
        if (!ctx.imageUrls.includes(absUrl)) ctx.imageUrls.push(absUrl);
        const cap = alt.trim() ? `<p style="${STYLES.caption}">${escapeHtml(alt.trim())}</p>` : '';
        return stash(`<img src="${escapeHtml(absUrl)}" alt="${escapeHtml(alt)}" style="${STYLES.img}" />${cap}`);
    });

    // 4. 外链 [label](url) → 脚注编号
    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => {
        const absUrl = resolveAbsoluteUrl(url, ctx.baseUrl);
        const index = registerFootnote(ctx, label.trim(), absUrl);
        return stash(
            `<span style="color:#1d4ed8;">${escapeHtml(label)}</span><sup style="${STYLES.sup}">[${index}]</sup>`,
        );
    });

    // 5. 转义剩余文本并处理加粗/斜体/删除线
    text = escapeHtml(text);
    text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong style="font-weight:700;color:#111827;">$1</strong>');
    text = text.replace(/~~([^~\n]+)~~/g, '<del style="color:#64748b;">$1</del>');
    text = text.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');

    // 6. 还原占位符
    return text.replace(/\u0000T(\d+)\u0000/g, (_m, idx: string) => tokens[Number.parseInt(idx, 10)] ?? '');
};

const isTableSeparator = (line: string): boolean => /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);

const splitTableRow = (line: string): string[] =>
    line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim());

export const compileForWeChat = (post: ParsedPost, baseUrl: string): WeChatCompileResult => {
    const cleaned = downgradeHextraShortcodes(post.body);
    const lines = cleaned.split('\n');
    const blocks: string[] = [];
    const ctx: InlineContext = {
        baseUrl,
        footnotes: [],
        footnoteByUrl: new Map<string, number>(),
        imageUrls: [],
    };

    let i = 0;
    while (i < lines.length) {
        const line = lines[i];

        if (line.trim().length === 0) {
            i += 1;
            continue;
        }

        // 代码块
        const fenceMatch = /^\s*```(.*)$/.exec(line);
        if (fenceMatch) {
            const codeLines: string[] = [];
            i += 1;
            while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
                codeLines.push(lines[i]);
                i += 1;
            }
            if (i < lines.length) i += 1;
            blocks.push(`<pre style="${STYLES.pre}"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
            continue;
        }

        // 块级公式 $$ ... $$
        if (/^\s*\$\$/.test(line)) {
            const singleLine = /^\s*\$\$(.+)\$\$\s*$/.exec(line);
            if (singleLine) {
                blocks.push(`<section style="${STYLES.blockMath}">${formatLatexForWeChat(singleLine[1])}</section>`);
                i += 1;
                continue;
            }
            const mathLines: string[] = [];
            i += 1;
            while (i < lines.length && !/^\s*\$\$\s*$/.test(lines[i])) {
                mathLines.push(lines[i]);
                i += 1;
            }
            if (i < lines.length) i += 1;
            blocks.push(`<section style="${STYLES.blockMath}">${formatLatexForWeChat(mathLines.join(' '))}</section>`);
            continue;
        }

        // 标题
        const heading = /^(#{1,4})\s+(.+)$/.exec(line);
        if (heading) {
            const level = heading[1].length;
            const style = level === 1 ? STYLES.h1 : level === 2 ? STYLES.h2 : level === 3 ? STYLES.h3 : STYLES.h4;
            blocks.push(`<h${level} style="${style}">${renderInline(heading[2].trim(), ctx)}</h${level}>`);
            i += 1;
            continue;
        }

        // 分割线
        if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
            blocks.push(`<hr style="${STYLES.hr}" />`);
            i += 1;
            continue;
        }

        // 表格
        if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
            const headers = splitTableRow(line);
            i += 2;
            const rows: string[][] = [];
            while (i < lines.length && lines[i].includes('|') && lines[i].trim().length > 0) {
                rows.push(splitTableRow(lines[i]));
                i += 1;
            }
            const thead = `<thead><tr>${headers.map((h) => `<th style="${STYLES.th}">${renderInline(h, ctx)}</th>`).join('')}</tr></thead>`;
            const tbody = `<tbody>${rows
                .map(
                    (row) =>
                        `<tr>${row.map((cell) => `<td style="${STYLES.td}">${renderInline(cell, ctx)}</td>`).join('')}</tr>`,
                )
                .join('')}</tbody>`;
            blocks.push(`<table style="${STYLES.table}">${thead}${tbody}</table>`);
            continue;
        }

        // 引用块
        if (/^\s*>\s?/.test(line)) {
            const quoteLines: string[] = [];
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
                quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
                i += 1;
            }
            blocks.push(
                `<blockquote style="${STYLES.blockquote}">${quoteLines
                    .map((q) => (q.trim() ? `<p style="margin:4px 0;">${renderInline(q, ctx)}</p>` : ''))
                    .join('')}</blockquote>`,
            );
            continue;
        }

        // 无序列表
        if (/^\s*[-*+]\s+/.test(line)) {
            const items: string[] = [];
            while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
                items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
                i += 1;
            }
            blocks.push(
                `<ul style="${STYLES.ul}">${items
                    .map((item) => `<li style="${STYLES.li}">${renderInline(item, ctx)}</li>`)
                    .join('')}</ul>`,
            );
            continue;
        }

        // 有序列表
        if (/^\s*\d+\.\s+/.test(line)) {
            const items: string[] = [];
            while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
                items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
                i += 1;
            }
            blocks.push(
                `<ol style="${STYLES.ol}">${items
                    .map((item) => `<li style="${STYLES.li}">${renderInline(item, ctx)}</li>`)
                    .join('')}</ol>`,
            );
            continue;
        }

        // 普通段落
        const paraLines: string[] = [];
        while (
            i < lines.length &&
            lines[i].trim().length > 0 &&
            !/^\s*(?:```|\$\$|#{1,4}\s|>\s?|[-*+]\s|\d+\.\s|---|\*\*\*)/.test(lines[i])
        ) {
            paraLines.push(lines[i].trim());
            i += 1;
        }
        blocks.push(`<p style="${STYLES.p}">${renderInline(paraLines.join(' '), ctx)}</p>`);
    }

    if (ctx.footnotes.length > 0) {
        const items = ctx.footnotes
            .map((fn) => `<p style="margin:4px 0;">[${fn.index}] ${escapeHtml(fn.label)}：${escapeHtml(fn.url)}</p>`)
            .join('');
        blocks.push(
            `<section style="${STYLES.footnotesBox}"><p style="font-weight:700;margin:0 0 6px;color:#0f172a;">参考链接</p>${items}</section>`,
        );
    }

    if (post.meta.canonicalNote) {
        blocks.push(
            `<section style="${STYLES.canonicalBox}">本文首发于个人博客（支持完整构建期 KaTeX 公式与交互目录）：<br/>${escapeHtml(post.canonicalUrl)}</section>`,
        );
    }

    const html = `<section style="${STYLES.wrapper}">${blocks.join('\n')}</section>`;
    const digest = (post.meta.description || post.meta.title).slice(0, 120);

    return {
        slug: post.slug,
        title: post.meta.title,
        digest,
        author: post.meta.author,
        canonicalUrl: post.canonicalUrl,
        html,
        footnotes: ctx.footnotes,
        imageUrls: ctx.imageUrls,
    };
};
