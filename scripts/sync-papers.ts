import fs from 'node:fs';
import path from 'node:path';

export interface PaperEntry {
    slug: string;
    aixiv_id: string;
    title: string;
    short_title: string;
    category: string;
    version: number;
    listed: boolean;
    zenodo_doi: string | null;
    license: string;
    aixiv_url: string;
    source_url: string;
    repo: string;
}

export interface UpstreamAixivMeta {
    aixiv_id?: string | number | null;
    id?: string | number | null;
    title?: string;
    short_title?: string;
    category?: string;
    categories?: string[];
    version?: number | string;
    listed?: boolean;
    zenodo_doi?: string | null;
    license?: string;
    aixiv_url?: string;
    repo?: string;
}

interface GitTreeResponse {
    tree: Array<{ path: string; sha: string; type: string }>;
}

interface GitBlobResponse {
    content: string;
    encoding: string;
}

const DEFAULT_UPSTREAM_OWNER = 'androidpoeple-research-bot';
const DEFAULT_UPSTREAM_REPO = 'aixiv-research';

const parsePositiveInt = (value: unknown): number | null => {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 1) {
        return value;
    }
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
        const parsed = Number.parseInt(value.trim(), 10);
        return parsed >= 1 ? parsed : null;
    }
    return null;
};

/**
 * 将上游 aixiv.json 与现有本地条目合并，规范化为 data/papers.json 契约格式。
 * 无 aixiv_id 的草稿论文返回 null（跳过）。
 */
export const normalizePaperEntry = (
    slug: string,
    meta: UpstreamAixivMeta,
    existing?: PaperEntry,
    upstreamFullName = `${DEFAULT_UPSTREAM_OWNER}/${DEFAULT_UPSTREAM_REPO}`,
): PaperEntry | null => {
    const rawId = meta.aixiv_id ?? meta.id;
    const aixivId = rawId !== undefined && rawId !== null ? String(rawId).trim() : '';
    if (!aixivId) {
        return null;
    }

    const repoUrl = `https://github.com/${upstreamFullName}`;
    const title = (meta.title ?? existing?.title ?? slug).trim();
    const shortTitle = (meta.short_title ?? existing?.short_title ?? title).trim();
    const category = (
        meta.category ??
        (Array.isArray(meta.categories) ? meta.categories[0] : undefined) ??
        existing?.category ??
        ''
    ).trim();

    const incomingVersion = parsePositiveInt(meta.version);
    const existingVersion = parsePositiveInt(existing?.version);
    const version = Math.max(existingVersion ?? 1, incomingVersion ?? 1);

    const listed = typeof meta.listed === 'boolean' ? meta.listed : (existing?.listed ?? true);

    const rawDoi = typeof meta.zenodo_doi === 'string' ? meta.zenodo_doi.trim() : '';
    const zenodoDoi = rawDoi || existing?.zenodo_doi || null;

    const license = (meta.license ?? existing?.license ?? 'CC BY 4.0').trim();
    const aixivUrl = (meta.aixiv_url ?? existing?.aixiv_url ?? `https://aixiv.online/abs/${aixivId}`).trim();
    const sourceUrl = `${repoUrl}/tree/main/papers/${slug}`;

    return {
        slug,
        aixiv_id: aixivId,
        title,
        short_title: shortTitle,
        category,
        version,
        listed,
        zenodo_doi: zenodoDoi,
        license,
        aixiv_url: aixivUrl,
        source_url: sourceUrl,
        repo: repoUrl,
    };
};

/**
 * 合并现有清单与上游最新元数据，按 aixiv_id 降序（同 ID 按 slug 升序）稳定排序。
 */
export const mergePapers = (
    existingList: PaperEntry[],
    upstreamEntries: Array<{ slug: string; meta: UpstreamAixivMeta }>,
    upstreamFullName = `${DEFAULT_UPSTREAM_OWNER}/${DEFAULT_UPSTREAM_REPO}`,
): PaperEntry[] => {
    const existingBySlug = new Map<string, PaperEntry>();
    for (const item of existingList) {
        existingBySlug.set(item.slug, item);
    }

    const mergedBySlug = new Map<string, PaperEntry>(existingBySlug);
    for (const { slug, meta } of upstreamEntries) {
        const normalized = normalizePaperEntry(slug, meta, existingBySlug.get(slug), upstreamFullName);
        if (normalized) {
            mergedBySlug.set(slug, normalized);
        }
    }

    return Array.from(mergedBySlug.values()).sort((a, b) => {
        const idCmp = b.aixiv_id.localeCompare(a.aixiv_id);
        if (idCmp !== 0) return idCmp;
        return a.slug.localeCompare(b.slug);
    });
};

const fetchGitHubJson = async <T>(url: string, token?: string): Promise<T> => {
    const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': '3y3y3y-huaiji-blog-papers-sync',
        'X-GitHub-Api-Version': '2022-11-28',
    };
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(url, { headers });
    if (!res.ok) {
        const body = await res.text();
        throw new Error(`GitHub API ${res.status} for ${url}: ${body.slice(0, 200)}`);
    }
    return (await res.json()) as T;
};

export const syncPapersFromUpstream = async (options?: {
    rootDir?: string;
    upstreamFullName?: string;
    token?: string;
}): Promise<{ total: number; added: number; changed: boolean }> => {
    const rootDir = options?.rootDir ?? process.cwd();
    const upstreamFullName = options?.upstreamFullName ?? `${DEFAULT_UPSTREAM_OWNER}/${DEFAULT_UPSTREAM_REPO}`;
    const token = options?.token ?? process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;

    const papersPath = path.resolve(rootDir, 'data/papers.json');
    const existingRaw = fs.existsSync(papersPath) ? fs.readFileSync(papersPath, 'utf8') : '[]';
    const existingList = JSON.parse(existingRaw) as PaperEntry[];

    const treeUrl = `https://api.github.com/repos/${upstreamFullName}/git/trees/main?recursive=1`;
    const treeData = await fetchGitHubJson<GitTreeResponse>(treeUrl, token);

    const manifestNodes = treeData.tree.filter(
        (node) => node.type === 'blob' && /^papers\/[^/]+\/aixiv\.json$/.test(node.path),
    );

    const upstreamEntries: Array<{ slug: string; meta: UpstreamAixivMeta }> = [];
    for (const node of manifestNodes) {
        const slug = node.path.split('/')[1];
        const blobUrl = `https://api.github.com/repos/${upstreamFullName}/git/blobs/${node.sha}`;
        const blob = await fetchGitHubJson<GitBlobResponse>(blobUrl, token);
        const decoded = Buffer.from(blob.content, 'base64').toString('utf8');
        const meta = JSON.parse(decoded) as UpstreamAixivMeta;
        upstreamEntries.push({ slug, meta });
    }

    const merged = mergePapers(existingList, upstreamEntries, upstreamFullName);
    const nextRaw = `${JSON.stringify(merged, null, 2)}\n`;
    const changed = nextRaw !== existingRaw;

    if (changed) {
        fs.mkdirSync(path.dirname(papersPath), { recursive: true });
        fs.writeFileSync(papersPath, nextRaw, 'utf8');
    }

    const existingSlugs = new Set(existingList.map((p) => p.slug));
    const added = merged.filter((p) => !existingSlugs.has(p.slug)).length;
    return { total: merged.length, added, changed };
};

if (require.main === module) {
    syncPapersFromUpstream()
        .then(({ total, added, changed }) => {
            console.log(`论文清单同步完成：共 ${total} 篇（新增 ${added} 篇，变更=${changed}）`);
        })
        .catch((err: unknown) => {
            console.error('论文清单同步失败：', err);
            process.exit(1);
        });
}
