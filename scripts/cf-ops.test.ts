import assert from 'node:assert/strict';
import test from 'node:test';

import { runCfOps, sanitizeEnvVars, validateSafeId } from './cf-ops.js';

test('validateSafeId 允许合法标识符并拦截路径穿越', () => {
    assert.equal(validateSafeId('project', 'hugo-blog-loveit-theme'), 'hugo-blog-loveit-theme');
    assert.throws(() => validateSafeId('project', '../other'));
    assert.throws(() => validateSafeId('deployment', 'abc/def'));
    assert.throws(() => validateSafeId('account', ''));
});

test('sanitizeEnvVars 强制脱敏 secret_text 与敏感键名', () => {
    const result = sanitizeEnvVars({
        HUGO_VERSION: { type: 'plain_text', value: '0.169.0' },
        MY_SECRET: { type: 'secret_text', value: 'should-never-appear' },
        CUSTOM_API_TOKEN: { type: 'plain_text', value: 'leaked-token' },
        EMPTY_ENTRY: null,
    });

    assert.deepEqual(result, [
        { name: 'CUSTOM_API_TOKEN', type: 'plain_text', value: '[REDACTED]' },
        { name: 'HUGO_VERSION', type: 'plain_text', value: '0.169.0' },
        { name: 'MY_SECRET', type: 'secret_text', value: '[REDACTED]' },
    ]);
});

test('runCfOps inspect 返回脱敏后的项目与部署报告', async () => {
    const mockFetch: typeof fetch = async (input) => {
        const url = String(input);
        if (url.endsWith('/pages/projects')) {
            return new Response(
                JSON.stringify({
                    success: true,
                    result: [
                        {
                            name: 'hugo-blog-loveit-theme',
                            subdomain: 'hugo-blog-loveit-theme.pages.dev',
                            domains: ['blog.sumingkai.de5.net'],
                            production_branch: 'main',
                            build_config: { build_command: 'hugo --gc --minify', destination_dir: 'public' },
                            deployment_configs: {
                                production: {
                                    env_vars: {
                                        HUGO_VERSION: { type: 'plain_text', value: '0.169.0' },
                                        CF_SECRET_KEY: { type: 'secret_text', value: 'top-secret' },
                                    },
                                },
                            },
                        },
                    ],
                }),
                { status: 200 },
            );
        }
        if (url.includes('/deployments?per_page=10')) {
            return new Response(
                JSON.stringify({
                    success: true,
                    result: [
                        {
                            id: 'dep-001',
                            environment: 'production',
                            created_on: '2026-12-11T00:00:00Z',
                            latest_stage: { status: 'success' },
                            deployment_trigger: { metadata: { branch: 'main', commit_hash: 'abcdef1234567' } },
                        },
                    ],
                }),
                { status: 200 },
            );
        }
        throw new Error(`Unexpected URL: ${url}`);
    };

    const res = await runCfOps(
        {
            accountId: 'acc123456',
            apiToken: 'tok-test',
            action: 'inspect',
            days: 7,
            outDir: '/tmp/cf-test',
        },
        mockFetch,
    );

    assert.equal(res.project, 'hugo-blog-loveit-theme');
    const target = res.data.target as { domains: string[] };
    assert.deepEqual(target.domains, ['blog.sumingkai.de5.net']);
    assert.ok(res.markdown.includes('`[REDACTED]`'));
    assert.ok(!res.markdown.includes('top-secret'));
    assert.ok(res.markdown.includes('dep-001'));
});

test('runCfOps analytics 汇总 GraphQL RUM 数据并生成 Markdown', async () => {
    const mockFetch: typeof fetch = async (input) => {
        const url = String(input);
        if (url.endsWith('/rum/site_info/list')) {
            return new Response(
                JSON.stringify({ success: true, result: [{ host: 'blog.sumingkai.de5.net', site_tag: 'tag1' }] }),
                { status: 200 },
            );
        }
        if (url.endsWith('/graphql')) {
            return new Response(
                JSON.stringify({
                    data: {
                        viewer: {
                            accounts: [
                                {
                                    totals: [{ count: 120, sum: { visits: 45 } }],
                                    topPaths: [{ count: 60, sum: { visits: 25 }, dimensions: { requestPath: '/' } }],
                                    topReferers: [
                                        { count: 20, sum: { visits: 12 }, dimensions: { refererHost: 'github.com' } },
                                    ],
                                    topCountries: [
                                        { count: 80, sum: { visits: 30 }, dimensions: { countryName: 'HK' } },
                                    ],
                                },
                            ],
                        },
                    },
                }),
                { status: 200 },
            );
        }
        if (url.endsWith('/pages/projects')) {
            return new Response(JSON.stringify({ success: true, result: [] }), { status: 200 });
        }
        throw new Error(`Unexpected URL: ${url}`);
    };

    const res = await runCfOps(
        {
            accountId: 'acc123456',
            apiToken: 'tok-test',
            action: 'analytics',
            days: 7,
            outDir: '/tmp/cf-test',
        },
        mockFetch,
    );

    assert.ok(res.summary.includes('Pageviews=120'));
    const topReferers = res.data.topReferers as Array<{ key: string; pageviews: number }>;
    const sites = res.data.sites as Array<{ host?: string }>;
    assert.equal(topReferers[0]?.key, 'github.com');
    assert.equal(sites[0]?.host, 'blog.sumingkai.de5.net');
    assert.ok(res.markdown.includes('总浏览量（Pageviews）：**120**'));
});

test('runCfOps rollback 在缺少 deploymentId 时拒绝执行', async () => {
    await assert.rejects(
        () =>
            runCfOps({
                accountId: 'acc123456',
                apiToken: 'tok-test',
                action: 'rollback',
                days: 7,
                outDir: '/tmp/cf-test',
            }),
        /CF_DEPLOYMENT_ID/,
    );
});
