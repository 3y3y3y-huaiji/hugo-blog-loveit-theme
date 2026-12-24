import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { loadPosts, normalizeTitle, parseFrontMatter, validatePosts } from './verify-content.js';

const tomlPost = (fields: { title?: string; date?: string; draft?: string; body?: string } = {}): string => {
    const lines: string[] = ['+++'];
    if (fields.title !== undefined) lines.push(`title = "${fields.title}"`);
    if (fields.date !== undefined) lines.push(`date = ${fields.date}`);
    if (fields.draft !== undefined) lines.push(`draft = ${fields.draft}`);
    lines.push('+++', '');
    if (fields.body !== undefined) lines.push(fields.body);
    return lines.join('\n');
};

test('parseFrontMatter 支持 TOML 与 YAML 并保留正文', () => {
    const toml = parseFrontMatter(tomlPost({ title: 'Hello', date: '2026-12-01', draft: 'false', body: '正文内容' }));
    assert.equal(toml?.format, 'toml');
    assert.equal(toml?.body.trim(), '正文内容');

    const yaml = parseFrontMatter('---\ntitle: "Hi"\ndate: 2026-12-01\ndraft: false\n---\n\nYAML body\n');
    assert.equal(yaml?.format, 'yaml');
    assert.equal(yaml?.body.trim(), 'YAML body');

    assert.equal(parseFrontMatter('# 无 front matter'), null);
});

test('validatePosts 接受合法 TOML 与 YAML 博文', () => {
    const result = validatePosts([
        {
            fileName: 'post-a.md',
            raw: tomlPost({ title: '第一篇文章', date: '2026-12-01T10:00:00+08:00', draft: 'false', body: '内容 A' }),
        },
        {
            fileName: 'post-b.md',
            raw: '---\ntitle: Second Post\ndate: 2026-12-02\ndraft: true\n---\n\nBody B\n',
        },
    ]);
    assert.deepEqual(result.errors, []);
    assert.equal(result.stats.total, 2);
});

test('validatePosts 检出缺少 front matter、必需字段与非法日期', () => {
    const result = validatePosts([
        { fileName: 'no-fm.md', raw: 'plain markdown\n' },
        { fileName: 'missing-keys.md', raw: '+++\ntitle = "Only Title"\n+++\n\nbody\n' },
        {
            fileName: 'bad-date.md',
            raw: tomlPost({ title: '坏日期', date: '"not-a-date"', draft: 'false', body: '正文' }),
        },
        {
            fileName: 'empty-title.md',
            raw: tomlPost({ title: '', date: '2026-12-01', draft: 'false', body: '正文' }),
        },
    ]);
    assert.ok(result.errors.some((e) => e.includes('no-fm.md') && e.includes('缺少')));
    assert.ok(result.errors.some((e) => e.includes('missing-keys.md') && e.includes('缺少 date')));
    assert.ok(result.errors.some((e) => e.includes('missing-keys.md') && e.includes('缺少 draft')));
    assert.ok(result.errors.some((e) => e.includes('bad-date.md') && e.includes('date 无法解析')));
    assert.ok(result.errors.some((e) => e.includes('empty-title.md') && e.includes('title 为空')));
});

test('validatePosts 检出空正文与归一化标题重复', () => {
    const result = validatePosts([
        {
            fileName: 'empty-body.md',
            raw: tomlPost({ title: '空正文', date: '2026-12-01', draft: 'false', body: '   \n\t  ' }),
        },
        {
            fileName: 'dup-1.md',
            raw: tomlPost({ title: 'Hello, World!', date: '2026-12-01', draft: 'false', body: '正文 1' }),
        },
        {
            fileName: 'dup-2.md',
            raw: tomlPost({ title: 'hello world', date: '2026-12-02', draft: 'false', body: '正文 2' }),
        },
    ]);
    assert.equal(normalizeTitle('Hello, World!'), 'helloworld');
    assert.ok(result.errors.some((e) => e.includes('empty-body.md') && e.includes('正文为空')));
    assert.ok(result.errors.some((e) => e.includes('dup-2.md') && e.includes('dup-1.md')));
});

test('loadPosts 跳过 _index.md 等下划线前缀文件', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-content-test-'));
    try {
        fs.writeFileSync(path.join(dir, '_index.md'), '+++\ntitle = "Posts"\n+++\n');
        fs.writeFileSync(
            path.join(dir, 'hello.md'),
            tomlPost({ title: 'Hello', date: '2026-12-01', draft: 'false', body: 'Hi' }),
        );
        fs.writeFileSync(path.join(dir, 'notes.txt'), 'ignored');

        const loaded = loadPosts(dir);
        assert.deepEqual(
            loaded.map((p) => p.fileName),
            ['hello.md'],
        );
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
