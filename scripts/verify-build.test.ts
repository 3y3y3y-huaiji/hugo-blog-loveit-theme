import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { verifyBuild } from './verify-build.js';

function createValidPublicDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-build-test-'));
    const write = (relPath: string, content: string): void => {
        const fullPath = path.join(dir, relPath);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(fullPath, content, 'utf8');
    };

    write(
        'index.html',
        '<html><head><link rel="canonical" href="https://blog.sumingkai.de5.net/"><script type="application/ld+json">{"@context":"https://schema.org"}</script></head></html>',
    );
    write('zh-cn.search-data.json', JSON.stringify({ '/about/': { data: { '': '关于' }, title: '关于' } }));
    write('sitemap.xml', '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
    write('index.xml', '<?xml version="1.0"?><rss version="2.0"></rss>');
    write('robots.txt', 'User-agent: *\nSitemap: https://blog.sumingkai.de5.net/sitemap.xml\n');
    write('llms.txt', '# 安卓人的博客\n\n- Website: https://blog.sumingkai.de5.net/\n');
    write('404.html', '<html><body>404</body></html>');
    write(path.join('posts', 'index.html'), '<html><body>posts</body></html>');
    write(path.join('about', 'index.html'), '<html><body>about</body></html>');
    return dir;
}

test('verifyBuild 在完整合法产物目录下无错误', () => {
    const dir = createValidPublicDir();
    try {
        const { errors } = verifyBuild(dir);
        assert.deepEqual(errors, []);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('verifyBuild 能检出缺失的关键产物文件', () => {
    const dir = createValidPublicDir();
    try {
        fs.rmSync(path.join(dir, 'zh-cn.search-data.json'));
        fs.rmSync(path.join(dir, 'llms.txt'));
        fs.rmSync(path.join(dir, '404.html'));
        fs.rmSync(path.join(dir, 'about', 'index.html'));
        const { errors } = verifyBuild(dir);
        assert.ok(errors.some((msg) => msg.includes('public/zh-cn.search-data')));
        assert.ok(errors.some((msg) => msg.includes('public/llms.txt')));
        assert.ok(errors.some((msg) => msg.includes('public/404.html')));
        assert.ok(errors.some((msg) => msg.includes('public/about/index.html')));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('verifyBuild 能检出错误的 baseURL、localhost 泄漏或缺失 JSON-LD', () => {
    const dir = createValidPublicDir();
    try {
        fs.writeFileSync(
            path.join(dir, 'index.html'),
            '<html><head><link rel="canonical" href="http://localhost:1313/"></head></html>',
            'utf8',
        );
        const { errors } = verifyBuild(dir);
        assert.ok(errors.some((msg) => msg.includes('baseURL')));
        assert.ok(errors.some((msg) => msg.includes('localhost')));
        assert.ok(errors.some((msg) => msg.includes('JSON-LD')));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('verifyBuild 能检出非法或空的搜索索引', () => {
    const dir = createValidPublicDir();
    try {
        fs.writeFileSync(path.join(dir, 'zh-cn.search-data.json'), '{}', 'utf8');
        const emptyResult = verifyBuild(dir);
        assert.ok(emptyResult.errors.some((msg) => msg.includes('搜索索引未生成')));

        fs.writeFileSync(path.join(dir, 'zh-cn.search-data.json'), '[]', 'utf8');
        const arrayResult = verifyBuild(dir);
        assert.ok(arrayResult.errors.some((msg) => msg.includes('搜索索引未生成')));

        fs.writeFileSync(path.join(dir, 'zh-cn.search-data.json'), '{bad json', 'utf8');
        const badJsonResult = verifyBuild(dir);
        assert.ok(badJsonResult.errors.some((msg) => msg.includes('不是合法 JSON')));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('verifyBuild 支持生产构建带指纹的 zh-cn.search-data.min.<hash>.json', () => {
    const dir = createValidPublicDir();
    try {
        fs.unlinkSync(path.join(dir, 'zh-cn.search-data.json'));
        fs.writeFileSync(
            path.join(dir, 'zh-cn.search-data.min.a1b2c3d4.json'),
            JSON.stringify({ '/about/': { title: '关于', data: { '': '正文' } } }),
        );
        const { errors } = verifyBuild(dir);
        assert.deepEqual(errors, []);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
