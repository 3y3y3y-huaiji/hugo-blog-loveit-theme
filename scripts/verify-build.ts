#!/usr/bin/env node
// 构建产物契约：Hugo 构建完成后检查站点关键文件与搜索索引，避免部署出「能上传但不可用」的空站点。
// 只读本地 public/，不访问网络。

import fs from 'node:fs';
import path from 'node:path';

import { ROOT } from './root.js';

const DEFAULT_ORIGIN = 'https://blog.sumingkai.de5.net';
const SEARCH_INDEX_RE = /^zh-cn\.search-data(?:\.min\.[a-f0-9]+)?\.json$/;

function readText(filePath: string): string {
    return fs.readFileSync(filePath, 'utf8');
}

function findSearchIndex(publicDir: string): string | null {
    if (!fs.existsSync(publicDir)) {
        return null;
    }
    const match = fs
        .readdirSync(publicDir)
        .filter((name) => SEARCH_INDEX_RE.test(name))
        .sort()[0];
    return match ?? null;
}

export function verifyBuild(
    publicDir: string,
    { siteOrigin = process.env.SITE_ORIGIN || DEFAULT_ORIGIN }: { siteOrigin?: string } = {},
): { errors: string[] } {
    const errors: string[] = [];
    const origin = siteOrigin.replace(/\/$/, '');
    const requiredFiles = [
        'index.html',
        'sitemap.xml',
        'index.xml',
        'robots.txt',
        'llms.txt',
        '404.html',
        path.join('posts', 'index.html'),
        path.join('posts', 'index.xml'),
        path.join('about', 'index.html'),
    ];

    for (const fileName of requiredFiles) {
        const filePath = path.join(publicDir, fileName);
        if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
            errors.push(`缺少产物文件：public/${fileName.replace(/\\/g, '/')}`);
        }
    }

    const searchIndexName = findSearchIndex(publicDir);
    if (!searchIndexName || fs.statSync(path.join(publicDir, searchIndexName)).size === 0) {
        errors.push('缺少产物文件：public/zh-cn.search-data[.min.<hash>].json');
    }

    if (errors.length === 0 && searchIndexName) {
        const indexHtml = readText(path.join(publicDir, 'index.html'));
        if (!indexHtml.includes(origin)) {
            errors.push(`首页未包含站点地址 ${origin}，请检查 hugo.toml 的 baseURL`);
        }
        if (/localhost:1313|example\.org/.test(indexHtml)) {
            errors.push('首页仍包含 localhost 或 example.org，构建使用了错误的 baseURL');
        }
        if (!indexHtml.includes('application/ld+json')) {
            errors.push('首页缺少 Schema.org JSON-LD 结构化数据（application/ld+json）');
        }
        const ogDescTagMatch = indexHtml.match(/<meta\s+[^>]*property=["']og:description["'][^>]*>/i);
        const ogDescContentMatch = ogDescTagMatch?.[0].match(/\bcontent=["']([^"']*)["']/i);
        if (!ogDescContentMatch || ogDescContentMatch[1].trim().length === 0) {
            errors.push('首页缺少非空的 og:description 元数据（<meta property="og:description" content="...">）');
        }

        try {
            const searchIndex = JSON.parse(readText(path.join(publicDir, searchIndexName)));
            if (
                !searchIndex ||
                typeof searchIndex !== 'object' ||
                Array.isArray(searchIndex) ||
                Object.keys(searchIndex).length === 0
            ) {
                errors.push(`public/${searchIndexName} 为空，搜索索引未生成`);
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            errors.push(`public/${searchIndexName} 不是合法 JSON：${message}`);
        }

        if (!readText(path.join(publicDir, 'sitemap.xml')).includes('<urlset')) {
            errors.push('public/sitemap.xml 缺少 <urlset>');
        }
        for (const rssRelPath of ['index.xml', path.join('posts', 'index.xml')]) {
            const rssLabel = `public/${rssRelPath.replace(/\\/g, '/')}`;
            const rssText = readText(path.join(publicDir, rssRelPath));
            if (!rssText.trimStart().startsWith('<?xml')) {
                errors.push(`${rssLabel} 未以 <?xml 开头`);
            }
            if (!rssText.includes('<rss')) {
                errors.push(`${rssLabel} 缺少 <rss>`);
            }
            if (!/<item[\s>]/.test(rssText)) {
                errors.push(`${rssLabel} 缺少任何 <item> 条目`);
            }
        }
        if (!readText(path.join(publicDir, 'robots.txt')).includes('Sitemap:')) {
            errors.push('public/robots.txt 缺少 Sitemap 声明');
        }
        if (!readText(path.join(publicDir, 'llms.txt')).includes(origin)) {
            errors.push(`public/llms.txt 缺少站点地址 ${origin}`);
        }

        const headersPath = path.join(publicDir, '_headers');
        if (!fs.existsSync(headersPath) || fs.statSync(headersPath).size === 0) {
            errors.push('缺少产物文件：public/_headers');
        } else {
            const headersText = readText(headersPath);
            for (const directive of [
                'X-Content-Type-Options',
                'Strict-Transport-Security',
                'Content-Security-Policy',
                '/llms.txt',
            ]) {
                if (!headersText.includes(directive)) {
                    errors.push(`public/_headers 缺少必需声明：${directive}`);
                }
            }
            if (!/Content-Security-Policy(?:-Report-Only)?\s*:/.test(headersText)) {
                errors.push('public/_headers 缺少 Content-Security-Policy 或 Report-Only 响应头声明');
            }
        }

        const manifestPath = path.join(publicDir, 'site.webmanifest');
        if (!fs.existsSync(manifestPath) || fs.statSync(manifestPath).size === 0) {
            errors.push('缺少产物文件：public/site.webmanifest');
        } else {
            try {
                const manifest = JSON.parse(readText(manifestPath)) as { icons?: Array<{ src?: unknown }> };
                if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
                    errors.push('public/site.webmanifest 必须是 JSON 对象');
                } else {
                    const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
                    for (const icon of icons) {
                        const rawSrc = typeof icon?.src === 'string' ? icon.src.trim() : '';
                        if (!rawSrc) {
                            errors.push('public/site.webmanifest 中存在缺少 src 的 icon 项');
                            continue;
                        }
                        const relIconPath = rawSrc.replace(/^\/+/, '').split('?')[0].split('#')[0];
                        const iconFullPath = path.join(publicDir, relIconPath);
                        if (!fs.existsSync(iconFullPath) || fs.statSync(iconFullPath).size === 0) {
                            errors.push(`public/site.webmanifest 引用的图标不存在或为空：public/${relIconPath}`);
                        }
                    }
                }
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                errors.push(`public/site.webmanifest 不是合法 JSON：${message}`);
            }
        }
    }

    return { errors };
}

export function main(): void {
    const publicDir = path.join(ROOT, 'public');
    if (!fs.existsSync(publicDir)) {
        console.error('[错误] public/ 不存在，请先执行 hugo --minify');
        process.exit(1);
    }

    const { errors } = verifyBuild(publicDir);
    if (errors.length > 0) {
        console.error(`构建产物校验失败：${errors.length} 项`);
        for (const error of errors) {
            console.error(`[错误] ${error}`);
        }
        process.exit(1);
    }
    console.log(
        '构建产物校验通过：首页、文章列表页、关于页、搜索索引、Sitemap、RSS、robots.txt、llms.txt、_headers、site.webmanifest 与 404 均存在',
    );
}

if (require.main === module) {
    main();
}
