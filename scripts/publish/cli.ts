import fs from 'node:fs';
import path from 'node:path';

import { ROOT } from '../root.js';
import { loadPostFile, readSiteBaseUrl } from './markdown.js';
import { buildIndexHtml, buildPreviewHtml } from './preview.js';
import { compileForWeChat } from './wechat.js';
import { pushWeChatDraft } from './wechat-api.js';
import { compileForZhihu } from './zhihu.js';

const OUTPUT_DIR = path.resolve(ROOT, 'dist', 'publish');

const collectPostFiles = (args: readonly string[]): string[] => {
    const fileArgs = args.filter((arg) => !arg.startsWith('--'));
    if (fileArgs.length > 0) {
        return fileArgs.map((arg) => (path.isAbsolute(arg) ? arg : path.resolve(ROOT, arg)));
    }

    const postsDir = path.resolve(ROOT, 'content', 'posts');
    if (!fs.existsSync(postsDir)) return [];

    return fs
        .readdirSync(postsDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.md') && !entry.name.startsWith('_index'))
        .map((entry) => path.join(postsDir, entry.name))
        .sort();
};

const runBuild = (args: readonly string[]): void => {
    const baseUrl = readSiteBaseUrl(ROOT);
    const files = collectPostFiles(args);
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });

    const indexEntries: Array<{ slug: string; title: string; date: string }> = [];

    for (const file of files) {
        const post = loadPostFile(ROOT, file, baseUrl);
        if (post.meta.draft) {
            console.log(`跳过草稿文章：${post.sourcePath}`);
            continue;
        }

        const wechat = compileForWeChat(post, baseUrl);
        const zhihu = compileForZhihu(post, baseUrl);
        const postOutDir = path.join(OUTPUT_DIR, post.slug);
        fs.mkdirSync(postOutDir, { recursive: true });

        fs.writeFileSync(path.join(postOutDir, 'wechat.html'), wechat.html, 'utf8');
        fs.writeFileSync(path.join(postOutDir, 'zhihu.md'), zhihu.markdown, 'utf8');
        fs.writeFileSync(path.join(postOutDir, 'preview.html'), buildPreviewHtml(wechat, zhihu), 'utf8');

        indexEntries.push({ slug: post.slug, title: post.meta.title, date: post.meta.date });
        console.log(
            `已编译 ${post.slug} -> dist/publish/${post.slug}/ (wechat.html, zhihu.md, preview.html; 脚注 ${wechat.footnotes.length} 条)`,
        );
    }

    fs.writeFileSync(path.join(OUTPUT_DIR, 'index.html'), buildIndexHtml(indexEntries), 'utf8');
    console.log(`多平台发布产物构建完成：共 ${indexEntries.length} 篇文章，索引位于 dist/publish/index.html`);
};

const runPushWeChat = async (args: readonly string[]): Promise<void> => {
    const dryRun = args.includes('--dry-run');
    const files = collectPostFiles(args);
    if (files.length !== 1) {
        console.error('用法：pnpm run publish:wechat -- content/posts/<slug>.md [--dry-run]');
        process.exit(1);
    }

    const baseUrl = readSiteBaseUrl(ROOT);
    const post = loadPostFile(ROOT, files[0], baseUrl);
    const compiled = compileForWeChat(post, baseUrl);

    const res = await pushWeChatDraft(compiled, {
        appId: process.env.WECHAT_APP_ID ?? '',
        appSecret: process.env.WECHAT_APP_SECRET ?? '',
        thumbMediaId: process.env.WECHAT_THUMB_MEDIA_ID,
        apiBase: process.env.WECHAT_API_BASE,
        dryRun,
    });

    if (res.dryRun) {
        console.log(
            `WeChat 草稿箱 Dry-Run 校验通过：标题="${res.payload.articles[0].title}"，正文长度=${compiled.html.length} 字符。`,
        );
        return;
    }

    console.log(`已成功推送至微信公众号草稿箱：media_id=${res.mediaId}`);
};

const main = async (): Promise<void> => {
    const subcommand = process.argv[2] ?? 'build';
    const rest = process.argv.slice(3);

    if (subcommand === 'build') {
        runBuild(rest);
        return;
    }
    if (subcommand === 'wechat') {
        await runPushWeChat(rest);
        return;
    }

    console.error(`未知子命令 ${subcommand}，仅支持 build 或 wechat。`);
    process.exit(1);
};

if (require.main === module) {
    main().catch((err: unknown) => {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
    });
}
