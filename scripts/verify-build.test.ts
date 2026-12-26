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
        '<html><head><meta property="og:description" content="安卓人的个人技术博客"><link rel="canonical" href="https://blog.sumingkai.de5.net/"><script type="application/ld+json">{"@context":"https://schema.org"}</script></head></html>',
    );
    write('zh-cn.search-data.json', JSON.stringify({ '/about/': { data: { '': '关于' }, title: '关于' } }));
    write('sitemap.xml', '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
    write(
        'index.xml',
        '<?xml version="1.0"?><rss version="2.0"><channel><item><title>示例文章</title></item></channel></rss>',
    );
    write(
        path.join('posts', 'index.xml'),
        '<?xml version="1.0"?><rss version="2.0"><channel><item><title>示例文章</title></item></channel></rss>',
    );
    write('robots.txt', 'User-agent: *\nSitemap: https://blog.sumingkai.de5.net/sitemap.xml\n');
    write('llms.txt', '# 安卓人的博客\n\n- Website: https://blog.sumingkai.de5.net/\n');
    write('404.html', '<html><body>404</body></html>');
    write(
        '_headers',
        [
            '/*',
            '  X-Content-Type-Options: nosniff',
            '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
            "  Content-Security-Policy-Report-Only: default-src 'self'",
            '',
            '/llms.txt',
            '  Content-Type: text/plain; charset=utf-8',
            '',
        ].join('\n'),
    );
    write(
        'site.webmanifest',
        JSON.stringify({
            name: '安卓人的博客',
            icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
        }),
    );
    write('icon-192.png', 'fake-png-content');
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

test('verifyBuild 能检出缺失或不完整的 public/_headers', () => {
    const dir = createValidPublicDir();
    try {
        fs.rmSync(path.join(dir, '_headers'));
        const missing = verifyBuild(dir);
        assert.ok(missing.errors.some((msg) => msg.includes('public/_headers')));

        fs.writeFileSync(path.join(dir, '_headers'), '/*\n  X-Content-Type-Options: nosniff\n', 'utf8');
        const incomplete = verifyBuild(dir);
        assert.ok(incomplete.errors.some((msg) => msg.includes('Strict-Transport-Security')));
        assert.ok(incomplete.errors.some((msg) => msg.includes('Content-Security-Policy')));
        assert.ok(incomplete.errors.some((msg) => msg.includes('/llms.txt')));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('verifyBuild 能检出非法 public/site.webmanifest 或缺失/空图标文件', () => {
    const dir = createValidPublicDir();
    try {
        fs.writeFileSync(path.join(dir, 'icon-192.png'), '', 'utf8');
        const emptyIcon = verifyBuild(dir);
        assert.ok(emptyIcon.errors.some((msg) => msg.includes('public/icon-192.png')));

        fs.rmSync(path.join(dir, 'icon-192.png'));
        const missingIcon = verifyBuild(dir);
        assert.ok(missingIcon.errors.some((msg) => msg.includes('public/icon-192.png')));

        fs.writeFileSync(path.join(dir, 'site.webmanifest'), '{invalid', 'utf8');
        const badJson = verifyBuild(dir);
        assert.ok(badJson.errors.some((msg) => msg.includes('site.webmanifest 不是合法 JSON')));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('verifyBuild 能检出缺少 <item> 或非 XML 开头的 RSS 订阅源', () => {
    const dir = createValidPublicDir();
    try {
        fs.writeFileSync(
            path.join(dir, 'index.xml'),
            '<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>',
            'utf8',
        );
        const emptyRootFeed = verifyBuild(dir);
        assert.ok(emptyRootFeed.errors.some((msg) => msg.includes('public/index.xml') && msg.includes('<item>')));

        fs.writeFileSync(
            path.join(dir, 'index.xml'),
            '<?xml version="1.0"?><rss version="2.0"><channel><item><title>ok</title></item></channel></rss>',
            'utf8',
        );
        fs.writeFileSync(
            path.join(dir, 'posts', 'index.xml'),
            '<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>',
            'utf8',
        );
        const emptyPostsFeed = verifyBuild(dir);
        assert.ok(
            emptyPostsFeed.errors.some((msg) => msg.includes('public/posts/index.xml') && msg.includes('<item>')),
        );

        fs.writeFileSync(path.join(dir, 'posts', 'index.xml'), '<rss version="2.0"><item></item></rss>', 'utf8');
        const noXmlHeader = verifyBuild(dir);
        assert.ok(noXmlHeader.errors.some((msg) => msg.includes('public/posts/index.xml') && msg.includes('<?xml')));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('verifyBuild 能检出首页缺失、空白或仅含空格的 og:description', () => {
    const dir = createValidPublicDir();
    try {
        fs.writeFileSync(
            path.join(dir, 'index.html'),
            '<html><head><meta property="og:description" content="   "><link rel="canonical" href="https://blog.sumingkai.de5.net/"><script type="application/ld+json">{}</script></head></html>',
            'utf8',
        );
        const blankOg = verifyBuild(dir);
        assert.ok(blankOg.errors.some((msg) => msg.includes('og:description')));

        fs.writeFileSync(
            path.join(dir, 'index.html'),
            '<html><head><link rel="canonical" href="https://blog.sumingkai.de5.net/"><script type="application/ld+json">{}</script></head></html>',
            'utf8',
        );
        const missingOg = verifyBuild(dir);
        assert.ok(missingOg.errors.some((msg) => msg.includes('og:description')));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
