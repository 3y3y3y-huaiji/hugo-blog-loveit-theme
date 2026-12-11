import fs from 'node:fs';
import path from 'node:path';

import type { ParsedPost, PostMeta, PublishChannel } from './types.js';

/**
 * 读取 hugo.toml 中的 baseURL（单一事实来源），绝不硬编码线上域名。
 */
export const readSiteBaseUrl = (rootDir: string): string => {
    const configPath = path.resolve(rootDir, 'hugo.toml');
    if (!fs.existsSync(configPath)) {
        throw new Error('缺少 hugo.toml，无法读取站点 baseURL。');
    }
    const raw = fs.readFileSync(configPath, 'utf8');
    const match = /^\s*baseURL\s*=\s*['"]([^'"]+)['"]/m.exec(raw);
    if (!match) {
        throw new Error('hugo.toml 中未找到有效的 baseURL 配置。');
    }
    return match[1].endsWith('/') ? match[1] : `${match[1]}/`;
};

export const resolveAbsoluteUrl = (rawUrl: string, baseUrl: string): string => {
    const trimmed = rawUrl.trim();
    if (/^(?:https?:|mailto:|data:|#)/i.test(trimmed)) return trimmed;
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const cleanRel = trimmed.replace(/^\/+/, '');
    return `${normalizedBase}${cleanRel}`;
};

const unquote = (value: string): string => {
    const trimmed = value.trim();
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
        return trimmed.slice(1, -1);
    }
    return trimmed;
};

const parseStringArray = (raw: string): string[] => {
    const inner = raw.trim().replace(/^\[/, '').replace(/\]$/, '').trim();
    if (!inner) return [];
    const items: string[] = [];
    for (const part of inner.split(',')) {
        const cleaned = unquote(part);
        if (cleaned) items.push(cleaned);
    }
    return items;
};

const parseChannels = (values: string[]): PublishChannel[] => {
    const valid: PublishChannel[] = [];
    for (const value of values) {
        const lower = value.toLowerCase();
        if ((lower === 'wechat' || lower === 'zhihu') && !valid.includes(lower)) {
            valid.push(lower);
        }
    }
    return valid.length > 0 ? valid : ['wechat', 'zhihu'];
};

export const parseFrontMatterAndBody = (raw: string): { meta: PostMeta; body: string } => {
    const normalized = raw.replace(/\r\n/g, '\n');
    let fmText = '';
    let body = normalized;
    let format: 'toml' | 'yaml' | 'none' = 'none';

    if (normalized.startsWith('+++\n')) {
        const end = normalized.indexOf('\n+++\n', 4);
        if (end !== -1) {
            format = 'toml';
            fmText = normalized.slice(4, end);
            body = normalized.slice(end + 5).trim();
        }
    } else if (normalized.startsWith('---\n')) {
        const end = normalized.indexOf('\n---\n', 4);
        if (end !== -1) {
            format = 'yaml';
            fmText = normalized.slice(4, end);
            body = normalized.slice(end + 5).trim();
        }
    }

    const fields = new Map<string, string>();
    if (format === 'toml') {
        for (const line of fmText.split('\n')) {
            const m = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
            if (m) fields.set(m[1].trim(), m[2].trim());
        }
    } else if (format === 'yaml') {
        const lines = fmText.split('\n');
        for (let i = 0; i < lines.length; i += 1) {
            const m = /^\s*([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(lines[i]);
            if (!m) continue;
            const key = m[1].trim();
            const val = m[2].trim();
            if (val.length > 0) {
                fields.set(key, val);
            } else {
                const listItems: string[] = [];
                while (i + 1 < lines.length && /^\s*-\s+(.+)$/.test(lines[i + 1])) {
                    i += 1;
                    const itemMatch = /^\s*-\s+(.+)$/.exec(lines[i]);
                    if (itemMatch) listItems.push(unquote(itemMatch[1]));
                }
                if (listItems.length > 0) {
                    fields.set(key, `[${listItems.map((item) => `"${item}"`).join(', ')}]`);
                }
            }
        }
    }

    const rawCanonical = fields.get('canonical_note');
    const canonicalNote = rawCanonical ? rawCanonical.toLowerCase() !== 'false' : true;
    const rawDraft = fields.get('draft');
    const draft = rawDraft ? rawDraft.toLowerCase() === 'true' : false;
    const rawCover = fields.get('cover');

    const meta: PostMeta = {
        title: unquote(fields.get('title') ?? '未命名文章'),
        date: unquote(fields.get('date') ?? ''),
        description: unquote(fields.get('description') ?? ''),
        author: unquote(fields.get('author') ?? '安卓人'),
        draft,
        tags: parseStringArray(fields.get('tags') ?? ''),
        categories: parseStringArray(fields.get('categories') ?? ''),
        channels: parseChannels(parseStringArray(fields.get('channels') ?? '')),
        cover: rawCover ? unquote(rawCover) : undefined,
        canonicalNote,
    };

    return { meta, body };
};

/**
 * 将 Hextra 主题短代码安全降级为标准 Markdown，避免外部平台原样露出 `{{< ... >}}`。
 */
export const downgradeHextraShortcodes = (markdown: string): string => {
    const lines = markdown.split('\n');
    const out: string[] = [];
    let inFence = false;
    let inCallout = false;
    let calloutLabel = '提示';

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

        const calloutOpen = /^\s*\{\{<\s*callout(?:\s+[^>]*type=['"]?(\w+)['"]?)?[^>]*>\}\}\s*$/.exec(line);
        if (calloutOpen) {
            inCallout = true;
            const type = (calloutOpen[1] ?? 'info').toLowerCase();
            calloutLabel = type === 'warning' ? '注意' : type === 'error' ? '警告' : '提示';
            out.push(`> **${calloutLabel}**`);
            continue;
        }

        if (/^\s*\{\{<\s*\/callout\s*>\}\}\s*$/.test(line)) {
            inCallout = false;
            out.push('');
            continue;
        }

        const cardOpen = /^\s*\{\{<\s*card\s+([^>]+)>\}\}\s*$/.exec(line);
        if (cardOpen) {
            const attrs = cardOpen[1];
            const titleMatch = /title=['"]([^'"]+)['"]/.exec(attrs);
            const linkMatch = /link=['"]([^'"]+)['"]/.exec(attrs);
            const subtitleMatch = /subtitle=['"]([^'"]+)['"]/.exec(attrs);
            const title = titleMatch ? titleMatch[1] : '相关链接';
            const link = linkMatch ? linkMatch[1] : '';
            const subtitle = subtitleMatch ? ` — ${subtitleMatch[1]}` : '';
            out.push(link ? `- [${title}](${link})${subtitle}` : `- **${title}**${subtitle}`);
            continue;
        }

        if (/^\s*\{\{<\s*\/?(?:cards|steps|tabs|tab)[^>]*>\}\}\s*$/.test(line)) {
            continue;
        }

        if (inCallout) {
            out.push(line.trim().length === 0 ? '>' : `> ${line}`);
            continue;
        }

        out.push(line);
    }

    return out
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
};

export const loadPostFile = (rootDir: string, filePath: string, baseUrl?: string): ParsedPost => {
    const resolvedBaseUrl = baseUrl ?? readSiteBaseUrl(rootDir);
    const absoluteFile = path.isAbsolute(filePath) ? filePath : path.resolve(rootDir, filePath);
    const raw = fs.readFileSync(absoluteFile, 'utf8');
    const { meta, body } = parseFrontMatterAndBody(raw);
    const slug = path.basename(absoluteFile, path.extname(absoluteFile));
    const canonicalUrl = resolveAbsoluteUrl(`posts/${slug}/`, resolvedBaseUrl);

    return {
        slug,
        sourcePath: path.relative(rootDir, absoluteFile).split(path.sep).join('/'),
        canonicalUrl,
        meta,
        body,
    };
};
