import fs from 'node:fs';
import path from 'node:path';

export type CfOpsAction = 'inspect' | 'analytics' | 'rollback' | 'retry';

export interface CfApiEnvelope<T> {
    success: boolean;
    errors?: Array<{ code?: number; message?: string }>;
    messages?: Array<{ code?: number; message?: string }>;
    result?: T;
}

export interface CfEnvVarEntry {
    type?: string;
    value?: string;
}

export interface CfPagesDeployment {
    id: string;
    short_id?: string;
    environment?: string;
    url?: string;
    created_on?: string;
    latest_stage?: {
        name?: string;
        status?: string;
        ended_on?: string | null;
    };
    deployment_trigger?: {
        type?: string;
        metadata?: {
            branch?: string;
            commit_hash?: string;
            commit_message?: string;
        };
    };
}

export interface CfPagesProject {
    name: string;
    subdomain?: string;
    domains?: string[];
    production_branch?: string;
    created_on?: string;
    build_config?: {
        build_command?: string;
        destination_dir?: string;
        root_dir?: string;
    };
    deployment_configs?: {
        production?: { env_vars?: Record<string, CfEnvVarEntry | null> };
        preview?: { env_vars?: Record<string, CfEnvVarEntry | null> };
    };
}

export interface SanitizedEnvVar {
    name: string;
    type: string;
    value: string;
}

export interface CfRumSite {
    site_tag?: string;
    host?: string;
    auto_install?: boolean;
    created?: string;
}

export interface CfOpsConfig {
    accountId: string;
    apiToken: string;
    action: CfOpsAction;
    project?: string;
    deploymentId?: string;
    days: number;
    outDir: string;
}

export interface CfOpsResult {
    action: CfOpsAction;
    generatedAt: string;
    project?: string;
    summary: string;
    data: Record<string, unknown>;
    markdown: string;
}

const CF_API_BASE = 'https://api.cloudflare.com/client/v4';
const SAFE_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const SENSITIVE_KEY_REGEX = /(?:token|secret|key|password|passwd|auth|cookie|credential|private)/i;

/** 校验路径参数（项目名、部署 ID）防止路径穿越或注入。 */
export const validateSafeId = (label: string, value: string): string => {
    const trimmed = value.trim();
    if (!SAFE_ID_REGEX.test(trimmed)) {
        throw new Error(`非法的 ${label}：仅允许字母、数字、点、下划线和短横线`);
    }
    return trimmed;
};

/** 脱敏 Pages 环境变量：secret_text 与敏感键名永远不输出明文。 */
export const sanitizeEnvVars = (envVars?: Record<string, CfEnvVarEntry | null>): SanitizedEnvVar[] => {
    if (!envVars) return [];
    return Object.entries(envVars)
        .filter((entry): entry is [string, CfEnvVarEntry] => entry[1] !== null && typeof entry[1] === 'object')
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, meta]) => {
            const type = meta.type ?? 'unknown';
            const isSecret = type === 'secret_text' || SENSITIVE_KEY_REGEX.test(name);
            return {
                name,
                type,
                value: isSecret ? '[REDACTED]' : String(meta.value ?? ''),
            };
        });
};

const cfFetchJson = async <T>(
    fetchImpl: typeof fetch,
    apiToken: string,
    endpoint: string,
    init?: RequestInit,
): Promise<T> => {
    const response = await fetchImpl(`${CF_API_BASE}${endpoint}`, {
        ...init,
        headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
            ...(init?.headers ?? {}),
        },
    });
    const text = await response.text();
    let payload: CfApiEnvelope<T>;
    try {
        payload = JSON.parse(text) as CfApiEnvelope<T>;
    } catch {
        throw new Error(`Cloudflare API 返回非 JSON（HTTP ${response.status}）`);
    }
    if (!response.ok || payload.success === false) {
        const msg =
            payload.errors
                ?.map((e) => `${e.code ?? 'ERR'}: ${e.message ?? 'unknown'}`)
                .join('; ')
                .trim() || `HTTP ${response.status}`;
        throw new Error(`Cloudflare API 调用失败 (${endpoint}): ${msg}`);
    }
    if (payload.result === undefined) {
        throw new Error(`Cloudflare API 缺少 result 字段 (${endpoint})`);
    }
    return payload.result;
};

interface GraphqlResponse {
    data?: {
        viewer?: {
            accounts?: Array<{
                totals?: Array<{ count?: number; sum?: { visits?: number } }>;
                topPaths?: Array<{ count?: number; sum?: { visits?: number }; dimensions?: { requestPath?: string } }>;
                topReferers?: Array<{
                    count?: number;
                    sum?: { visits?: number };
                    dimensions?: { refererHost?: string };
                }>;
                topCountries?: Array<{
                    count?: number;
                    sum?: { visits?: number };
                    dimensions?: { countryName?: string };
                }>;
            }>;
        };
    };
    errors?: Array<{ message?: string }>;
}

const cfFetchGraphql = async (
    fetchImpl: typeof fetch,
    apiToken: string,
    query: string,
    variables: Record<string, unknown>,
): Promise<GraphqlResponse> => {
    const response = await fetchImpl(`${CF_API_BASE}/graphql`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query, variables }),
    });
    const text = await response.text();
    let parsed: GraphqlResponse;
    try {
        parsed = JSON.parse(text) as GraphqlResponse;
    } catch {
        throw new Error(`Cloudflare GraphQL 返回非 JSON（HTTP ${response.status}）`);
    }
    if (!response.ok) {
        throw new Error(`Cloudflare GraphQL 请求失败（HTTP ${response.status}）`);
    }
    return parsed;
};

const pickProject = (projects: CfPagesProject[], requested?: string): CfPagesProject | undefined => {
    if (requested) {
        return projects.find((p) => p.name === requested);
    }
    return projects.find((p) => p.name === 'hugo-blog-loveit-theme') ?? projects[0];
};

const formatDeploymentRow = (dep: CfPagesDeployment): string => {
    const stage = dep.latest_stage?.status ?? 'unknown';
    const env = dep.environment ?? '-';
    const branch = dep.deployment_trigger?.metadata?.branch ?? '-';
    const commit = (dep.deployment_trigger?.metadata?.commit_hash ?? '-').slice(0, 7);
    const created = dep.created_on ?? '-';
    return `| \`${dep.id}\` | ${env} | ${stage} | ${branch} | \`${commit}\` | ${created} |`;
};

export const buildInspectMarkdown = (
    projects: CfPagesProject[],
    target: CfPagesProject | undefined,
    deployments: CfPagesDeployment[],
    generatedAt: string,
): string => {
    const lines: string[] = [
        '# Cloudflare Pages 巡检报告',
        '',
        `- 生成时间（UTC）：${generatedAt}`,
        `- 账号下 Pages 项目数：${projects.length}`,
        `- 项目列表：${projects.map((p) => `\`${p.name}\``).join(', ') || '无'}`,
        '',
    ];

    if (!target) {
        lines.push('未找到匹配的 Cloudflare Pages 项目。');
        return lines.join('\n');
    }

    const prodEnv = sanitizeEnvVars(target.deployment_configs?.production?.env_vars);
    const previewEnv = sanitizeEnvVars(target.deployment_configs?.preview?.env_vars);

    lines.push(
        `## 目标项目：\`${target.name}\``,
        '',
        `- 子域名：${target.subdomain ?? '-'}`,
        `- 绑定域名：${target.domains?.join(', ') || '-'}`,
        `- 生产分支：\`${target.production_branch ?? '-'}\``,
        `- 构建命令：\`${target.build_config?.build_command ?? '-'}\``,
        `- 输出目录：\`${target.build_config?.destination_dir ?? '-'}\``,
        '',
        '### 环境变量（密钥已自动脱敏）',
        '',
        '| 环境 | 变量名 | 类型 | 值 |',
        '| --- | --- | --- | --- |',
        ...prodEnv.map((v) => `| production | \`${v.name}\` | ${v.type} | \`${v.value}\` |`),
        ...previewEnv.map((v) => `| preview | \`${v.name}\` | ${v.type} | \`${v.value}\` |`),
        ...(prodEnv.length === 0 && previewEnv.length === 0 ? ['| - | 无环境变量 | - | - |'] : []),
        '',
        '### 最近部署记录',
        '',
        '| Deployment ID | 环境 | 状态 | 分支 | Commit | 创建时间 |',
        '| --- | --- | --- | --- | --- | --- |',
        ...(deployments.length > 0 ? deployments.map(formatDeploymentRow) : ['| - | - | 无记录 | - | - | - |']),
        '',
    );

    return lines.join('\n');
};

export const buildAnalyticsMarkdown = (params: {
    generatedAt: string;
    days: number;
    sinceIso: string;
    untilIso: string;
    sites: CfRumSite[];
    totalPageviews: number;
    totalVisits: number;
    topPaths: Array<{ key: string; pageviews: number; visits: number }>;
    topReferers: Array<{ key: string; pageviews: number; visits: number }>;
    topCountries: Array<{ key: string; pageviews: number; visits: number }>;
    graphqlErrors: string[];
    deployments: CfPagesDeployment[];
}): string => {
    const lines: string[] = [
        `# Cloudflare 博客统计报表（近 ${params.days} 天）`,
        '',
        `- 生成时间（UTC）：${params.generatedAt}`,
        `- 统计窗口：${params.sinceIso} → ${params.untilIso}`,
        `- Web Analytics 站点：${params.sites.map((s) => s.host ?? s.site_tag ?? 'unknown').join(', ') || '未检测到 RUM 站点'}`,
        `- 总浏览量（Pageviews）：**${params.totalPageviews}**`,
        `- 总访问次数（Visits）：**${params.totalVisits}**`,
        '',
    ];

    if (params.graphqlErrors.length > 0) {
        lines.push('## GraphQL 告警', ...params.graphqlErrors.map((e) => `- ${e}`), '');
    }

    const pushTable = (title: string, col: string, rows: Array<{ key: string; pageviews: number; visits: number }>) => {
        lines.push(`## ${title}`, '', `| ${col} | Pageviews | Visits |`, '| --- | ---: | ---: |');
        if (rows.length === 0) {
            lines.push('| 暂无数据 | 0 | 0 |');
        } else {
            for (const row of rows) {
                lines.push(`| ${row.key || '(direct/empty)'} | ${row.pageviews} | ${row.visits} |`);
            }
        }
        lines.push('');
    };

    pushTable('热门页面（Top Paths）', '路径', params.topPaths);
    pushTable('来源域名（Top Referrers）', '来源', params.topReferers);
    pushTable('访客地区（Top Countries）', '地区', params.topCountries);

    if (params.deployments.length > 0) {
        lines.push(
            '## 最近 Pages 部署快照',
            '',
            '| Deployment ID | 环境 | 状态 | 分支 | Commit | 创建时间 |',
            '| --- | --- | --- | --- | --- | --- |',
            ...params.deployments.map(formatDeploymentRow),
            '',
        );
    }

    return lines.join('\n');
};

const RUM_ANALYTICS_QUERY = `
query BlogWebAnalytics($accountTag: String!, $since: Time!, $until: Time!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      totals: rumPageloadEventsAdaptiveGroups(
        filter: { datetime_geq: $since, datetime_leq: $until }
        limit: 1
      ) {
        count
        sum { visits }
      }
      topPaths: rumPageloadEventsAdaptiveGroups(
        filter: { datetime_geq: $since, datetime_leq: $until }
        limit: 15
        orderBy: [count_DESC]
      ) {
        count
        sum { visits }
        dimensions { requestPath }
      }
      topReferers: rumPageloadEventsAdaptiveGroups(
        filter: { datetime_geq: $since, datetime_leq: $until }
        limit: 15
        orderBy: [count_DESC]
      ) {
        count
        sum { visits }
        dimensions { refererHost }
      }
      topCountries: rumPageloadEventsAdaptiveGroups(
        filter: { datetime_geq: $since, datetime_leq: $until }
        limit: 10
        orderBy: [count_DESC]
      ) {
        count
        sum { visits }
        dimensions { countryName }
      }
    }
  }
}
`;

export const runCfOps = async (config: CfOpsConfig, fetchImpl: typeof fetch = fetch): Promise<CfOpsResult> => {
    const accountId = validateSafeId('CLOUDFLARE_ACCOUNT_ID', config.accountId);
    const apiToken = config.apiToken.trim();
    if (!apiToken) {
        throw new Error('缺少 CLOUDFLARE_API_TOKEN');
    }

    const generatedAt = new Date().toISOString();
    const requestedProject = config.project ? validateSafeId('CF_PAGES_PROJECT', config.project) : undefined;

    if (config.action === 'inspect') {
        const projects = await cfFetchJson<CfPagesProject[]>(
            fetchImpl,
            apiToken,
            `/accounts/${accountId}/pages/projects`,
        );
        const target = pickProject(projects, requestedProject);
        let deployments: CfPagesDeployment[] = [];
        if (target) {
            deployments = await cfFetchJson<CfPagesDeployment[]>(
                fetchImpl,
                apiToken,
                `/accounts/${accountId}/pages/projects/${validateSafeId('project', target.name)}/deployments?per_page=10`,
            );
        }

        const sanitizedTarget = target
            ? {
                  name: target.name,
                  subdomain: target.subdomain,
                  domains: target.domains ?? [],
                  production_branch: target.production_branch,
                  build_config: target.build_config,
                  env_vars: {
                      production: sanitizeEnvVars(target.deployment_configs?.production?.env_vars),
                      preview: sanitizeEnvVars(target.deployment_configs?.preview?.env_vars),
                  },
              }
            : null;

        const markdown = buildInspectMarkdown(projects, target, deployments, generatedAt);
        return {
            action: 'inspect',
            generatedAt,
            project: target?.name,
            summary: `inspect 完成：发现 ${projects.length} 个 Pages 项目，目标项目 ${target?.name ?? '无'}，最近部署 ${deployments.length} 条。`,
            data: {
                generatedAt,
                projectNames: projects.map((p) => p.name),
                target: sanitizedTarget,
                deployments,
            },
            markdown,
        };
    }

    if (config.action === 'analytics') {
        const days = Math.min(30, Math.max(1, Math.floor(config.days || 7)));
        const until = new Date();
        const since = new Date(until.getTime() - days * 24 * 60 * 60 * 1000);
        const sinceIso = since.toISOString();
        const untilIso = until.toISOString();

        let sites: CfRumSite[] = [];
        try {
            sites = await cfFetchJson<CfRumSite[]>(fetchImpl, apiToken, `/accounts/${accountId}/rum/site_info/list`);
        } catch {
            // 部分账号未开通或权限不含 RUM 站点列表接口时降级继续查 GraphQL。
            sites = [];
        }

        const gql = await cfFetchGraphql(fetchImpl, apiToken, RUM_ANALYTICS_QUERY, {
            accountTag: accountId,
            since: sinceIso,
            until: untilIso,
        });

        const accountNode = gql.data?.viewer?.accounts?.[0];
        const totals = accountNode?.totals?.[0];
        const totalPageviews = totals?.count ?? 0;
        const totalVisits = totals?.sum?.visits ?? 0;
        const topPaths = (accountNode?.topPaths ?? []).map((r) => ({
            key: r.dimensions?.requestPath ?? '/',
            pageviews: r.count ?? 0,
            visits: r.sum?.visits ?? 0,
        }));
        const topReferers = (accountNode?.topReferers ?? []).map((r) => ({
            key: r.dimensions?.refererHost ?? '',
            pageviews: r.count ?? 0,
            visits: r.sum?.visits ?? 0,
        }));
        const topCountries = (accountNode?.topCountries ?? []).map((r) => ({
            key: r.dimensions?.countryName ?? '',
            pageviews: r.count ?? 0,
            visits: r.sum?.visits ?? 0,
        }));
        const graphqlErrors = (gql.errors ?? []).map((e) => e.message ?? 'Unknown GraphQL error');

        let deployments: CfPagesDeployment[] = [];
        let projectName = requestedProject;
        try {
            const projects = await cfFetchJson<CfPagesProject[]>(
                fetchImpl,
                apiToken,
                `/accounts/${accountId}/pages/projects`,
            );
            const target = pickProject(projects, requestedProject);
            if (target) {
                projectName = target.name;
                deployments = await cfFetchJson<CfPagesDeployment[]>(
                    fetchImpl,
                    apiToken,
                    `/accounts/${accountId}/pages/projects/${validateSafeId('project', target.name)}/deployments?per_page=5`,
                );
            }
        } catch {
            deployments = [];
        }

        const markdown = buildAnalyticsMarkdown({
            generatedAt,
            days,
            sinceIso,
            untilIso,
            sites,
            totalPageviews,
            totalVisits,
            topPaths,
            topReferers,
            topCountries,
            graphqlErrors,
            deployments,
        });

        return {
            action: 'analytics',
            generatedAt,
            project: projectName,
            summary: `analytics 完成（近 ${days} 天）：Pageviews=${totalPageviews}, Visits=${totalVisits}, RUM 站点=${sites.length}。`,
            data: {
                generatedAt,
                days,
                sinceIso,
                untilIso,
                sites,
                totals: { pageviews: totalPageviews, visits: totalVisits },
                topPaths,
                topReferers,
                topCountries,
                graphqlErrors,
                deployments,
            },
            markdown,
        };
    }

    // rollback / retry
    if (!config.deploymentId) {
        throw new Error(`${config.action} 操作必须提供 CF_DEPLOYMENT_ID`);
    }
    const deploymentId = validateSafeId('CF_DEPLOYMENT_ID', config.deploymentId);
    const projectName = requestedProject ?? 'hugo-blog-loveit-theme';

    const deployment = await cfFetchJson<CfPagesDeployment>(
        fetchImpl,
        apiToken,
        `/accounts/${accountId}/pages/projects/${projectName}/deployments/${deploymentId}/${config.action}`,
        { method: 'POST', body: '{}' },
    );

    const markdown = [
        `# Cloudflare Pages ${config.action} 结果`,
        '',
        `- 生成时间（UTC）：${generatedAt}`,
        `- 项目：\`${projectName}\``,
        `- 目标 Deployment ID：\`${deploymentId}\``,
        `- 返回 Deployment ID：\`${deployment.id}\``,
        `- 当前阶段状态：${deployment.latest_stage?.status ?? 'unknown'}`,
        '',
    ].join('\n');

    return {
        action: config.action,
        generatedAt,
        project: projectName,
        summary: `${config.action} 完成：项目 ${projectName}，部署 ${deployment.id}。`,
        data: { generatedAt, project: projectName, targetDeploymentId: deploymentId, deployment },
        markdown,
    };
};

const parseAction = (raw?: string): CfOpsAction => {
    const value = (raw ?? 'inspect').trim().toLowerCase();
    if (value === 'inspect' || value === 'analytics' || value === 'rollback' || value === 'retry') {
        return value;
    }
    throw new Error(`不支持的 CF_OPS_ACTION: ${value}（仅支持 inspect / analytics / rollback / retry）`);
};

const main = async (): Promise<void> => {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? '';
    const apiToken = process.env.CLOUDFLARE_API_TOKEN ?? '';
    const action = parseAction(process.env.CF_OPS_ACTION);
    const project = process.env.CF_PAGES_PROJECT?.trim() || undefined;
    const deploymentId = process.env.CF_DEPLOYMENT_ID?.trim() || undefined;
    const days = Number.parseInt(process.env.CF_ANALYTICS_DAYS ?? '7', 10) || 7;
    const outDir = path.resolve(process.cwd(), process.env.CF_OPS_OUT_DIR ?? '.cf-ops-output');

    const result = await runCfOps({
        accountId,
        apiToken,
        action,
        project,
        deploymentId,
        days,
        outDir,
    });

    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'cf-report.json'), `${JSON.stringify(result.data, null, 2)}\n`, 'utf8');
    fs.writeFileSync(path.join(outDir, 'cf-report.md'), `${result.markdown}\n`, 'utf8');

    // 公开仓库日志只输出简短状态，完整报表通过 Artifact 回收。
    console.log(result.summary);
};

if (require.main === module) {
    main().catch((err: unknown) => {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
    });
}
