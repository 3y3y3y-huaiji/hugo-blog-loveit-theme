#!/usr/bin/env node
// 内容结构契约校验：确保所有正式博文具备合法 front matter、必需元数据、非空正文与唯一标题。

import fs from 'node:fs';
import path from 'node:path';

import { ROOT } from './root.js';
import type { FrontMatter, PostInput } from './types.js';

export const REQUIRED_KEYS = ['title', 'date', 'draft'] as const;

const FRONT_MATTER_RE = /^(?:\uFEFF)?(\+\+\+|---)\r?\n([\s\S]*?)\r?\n\1[ \t]*(?:\r?\n|$)/;

export function parseFrontMatter(raw: string): FrontMatter | null {
    const match = FRONT_MATTER_RE.exec(raw);
    if (!match) {
        return null;
    }
    return {
        format: match[1] === '+++' ? 'toml' : 'yaml',
        data: match[2],
        body: raw.slice(match[0].length),
    };
}

export function extractKeys(data: string, format: FrontMatter['format']): Set<string> {
    const re = format === 'toml' ? /^([A-Za-z0-9_-]+)\s*=/gm : /^([A-Za-z0-9_-]+)\s*:/gm;
    const keys = new Set<string>();
    for (const match of data.matchAll(re)) {
        keys.add(match[1]);
    }
    return keys;
}

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 读取标量值：兼容 TOML 的无引号日期与带引号字符串、YAML 的 quoted/bare 值
export function readScalar(data: string, format: FrontMatter['format'], key: string): string {
    const re =
        format === 'toml'
            ? new RegExp(`^${escapeRegExp(key)}\\s*=\\s*(.+)$`, 'm')
            : new RegExp(`^${escapeRegExp(key)}\\s*:\\s*(.+)$`, 'm');
    const match = re.exec(data);
    if (!match) {
        return '';
    }
    let value = match[1].trim();
    if (value.startsWith('"') && value.endsWith('"')) {
        value = value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    } else if (value.startsWith("'") && value.endsWith("'")) {
        value = value.slice(1, -1);
    }
    return value.trim();
}

export function normalizeTitle(title: string): string {
    return title.replace(/[^\p{Script=Han}a-zA-Z0-9]/gu, '').toLowerCase();
}

export function validatePosts(posts: PostInput[]): { errors: string[]; stats: { total: number } } {
    const errors: string[] = [];
    const seenTitles = new Map<string, string>();

    for (const { fileName, raw } of posts) {
        const frontMatter = parseFrontMatter(raw);
        if (!frontMatter) {
            errors.push(`${fileName}: 缺少 TOML（+++）或 YAML（---）front matter`);
            continue;
        }

        const keys = extractKeys(frontMatter.data, frontMatter.format);
        for (const key of REQUIRED_KEYS) {
            if (!keys.has(key)) {
                errors.push(`${fileName}: front matter 缺少 ${key}`);
            }
        }

        const title = readScalar(frontMatter.data, frontMatter.format, 'title');
        if (keys.has('title') && !title) {
            errors.push(`${fileName}: title 为空`);
        }
        if (title) {
            const normalized = normalizeTitle(title);
            if (normalized && seenTitles.has(normalized)) {
                errors.push(`${fileName}: 标题与 ${seenTitles.get(normalized)} 重复`);
            } else if (normalized) {
                seenTitles.set(normalized, fileName);
            }
        }

        const dateValue = readScalar(frontMatter.data, frontMatter.format, 'date');
        if (keys.has('date') && !Number.isFinite(Date.parse(dateValue))) {
            errors.push(`${fileName}: date 无法解析（${dateValue || '空'}）`);
        }

        const body = frontMatter.body.trim();
        if (!body) {
            errors.push(`${fileName}: 正文为空`);
        }
    }

    return {
        errors,
        stats: { total: posts.length },
    };
}

export function loadPosts(postsDir: string): PostInput[] {
    if (!fs.existsSync(postsDir)) {
        return [];
    }
    return fs
        .readdirSync(postsDir)
        .filter((fileName) => fileName.endsWith('.md') && !fileName.startsWith('_'))
        .sort()
        .map((fileName) => ({
            fileName,
            raw: fs.readFileSync(path.join(postsDir, fileName), 'utf8'),
        }));
}

export function main() {
    const postsDir = path.join(ROOT, 'content', 'posts');
    const posts = loadPosts(postsDir);
    const { errors, stats } = validatePosts(posts);

    console.log(`内容校验：${stats.total} 篇，错误 ${errors.length}`);
    for (const error of errors) {
        console.error(`[错误] ${error}`);
    }

    if (errors.length > 0) {
        process.exit(1);
    }
}

if (require.main === module) {
    main();
}
