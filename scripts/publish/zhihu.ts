import { downgradeHextraShortcodes, resolveAbsoluteUrl } from './markdown.js';
import type { ParsedPost, ZhihuCompileResult } from './types.js';

/**
 * 知乎专栏方言编译器（零外部依赖）：
 * 1. 降级 Hextra 短代码为知乎可识别的标准 Markdown；
 * 2. 规范化块级公式 `$$ ... $$` 为独立多行块，确保知乎「导入文档」原生识别为公式节点；
 * 3. 将相对图片链接补全为 hugo.toml 的 baseURL 绝对路径，便于知乎自动抓取转存；
 * 4. 文末可选追加博客原文出处说明。
 */

export const compileForZhihu = (post: ParsedPost, baseUrl: string): ZhihuCompileResult => {
    const downgraded = downgradeHextraShortcodes(post.body);
    const lines = downgraded.split('\n');
    const out: string[] = [];
    const imageUrls: string[] = [];

    let inFence = false;

    for (const line of lines) {
        if (/^\s*```/.test(line)) {
            inFence = !inFence;
            out.push(line);
            continue;
        }
        if (inFence) {
            out.push(line);
            continue;
        }

        // 单行块级公式 `$$ E = mc^2 $$` 展开为标准三行块，知乎导入器识别率最高
        const singleBlockMath = /^\s*\$\$(.+?)\$\$\s*$/.exec(line);
        if (singleBlockMath) {
            out.push('');
            out.push('$$');
            out.push(singleBlockMath[1].trim());
            out.push('$$');
            out.push('');
            continue;
        }

        // 补全图片相对路径为绝对 URL
        const rewritten = line.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt: string, url: string) => {
            const absUrl = resolveAbsoluteUrl(url, baseUrl);
            if (!imageUrls.includes(absUrl)) imageUrls.push(absUrl);
            return `![${alt}](${absUrl})`;
        });

        out.push(rewritten);
    }

    if (post.meta.canonicalNote) {
        out.push('');
        out.push('---');
        out.push('');
        out.push(
            `> 本文首发于个人博客：[${post.meta.title}](${post.canonicalUrl})（含完整目录与构建期 KaTeX 公式排版）。`,
        );
    }

    const markdown = `# ${post.meta.title}\n\n${out
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()}\n`;

    return {
        slug: post.slug,
        title: post.meta.title,
        canonicalUrl: post.canonicalUrl,
        markdown,
        imageUrls,
    };
};
