/**
 * Domino v3 显式依赖调度内核（Sans-I/O 纯函数，零外部运行时依赖）：
 *
 * 1. 从 PR 描述解析 `Blocked by #N` / `Depends on #N`（忽略 HTML 注释与围栏代码块）。
 * 2. 计算严格单调拓扑秩（`ranks[u] < ranks[v]`）、传递解锁下游计数（`unblockCounts`），
 *    并对依赖环（`cycleBlocked`）及外部未决依赖（`externalBlocked`）执行 Fail-Closed 级联隔离。
 * 3. 按 `docs_only (0) < leaf (1) < root (2)` 分层，层内按「下游阻塞数降序 → 已开 auto-merge 优先 → PR 号升序」调度；
 *    支持 Root 在途保护、头节点失败自动故障转移、防饥饿老化提权，以及 Leaf/Docs 文件不相交并行刷新（Root 严格串行 k=1）。
 */

export type PrTier = 'docs_only' | 'leaf' | 'root';

export interface StatusCheckContext {
    status?: string | null;
    conclusion?: string | null;
    state?: string | null;
}

export interface DominoPrInput {
    number: number;
    isDraft?: boolean;
    isCrossRepository?: boolean;
    mergeable?: string | null;
    mergeStateStatus?: string | null;
    updatedAt?: string | null;
    headRefOid?: string | null;
    body?: string | null;
    autoMergeEnabled?: boolean;
    labels?: readonly string[];
    labelsTruncated?: boolean;
    changedFiles?: readonly string[] | null;
    filesTruncated?: boolean;
    statusContexts?: readonly StatusCheckContext[] | null;
    rollupState?: string | null;
    contextsTruncated?: boolean;
    /** 该 PR 声明过 Blocked-by/Depends-on 依赖，且所有依赖均已关闭/合并 */
    hadResolvedBlocker?: boolean;
    /** 该 PR 的基准提交落后于 main 最新提交 */
    isBehindMain?: boolean;
}

export interface DependencyDag {
    ranks: Record<number, number>;
    unblockCounts: Record<number, number>;
    dependents: Record<number, number[]>;
    externalBlocked: Record<number, number[]>;
    cycleBlocked: Record<number, number[]>;
    topoOrder: number[];
}

export interface DominoSelection {
    selected: number[];
    reason:
        | 'disabled'
        | 'root-in-flight'
        | 'no-eligible-behind'
        | 'root-aging-promoted'
        | 'root-single'
        | 'docs_only-single'
        | 'leaf-single'
        | 'leaf-disjoint-batch';
    tiers: Record<number, PrTier>;
    dag: DependencyDag;
}

export interface DominoPlanOptions {
    openBlockersByPr?: Record<number, readonly number[]>;
    maxRefreshes?: number;
    consecutiveFastMerges?: number;
    rootAgingThreshold?: number;
    nowMs?: number;
    rootMaxWaitMs?: number;
}

const FENCE_START_RE = /^\s*(`{3,}|~{3,})/;
const BLOCKED_BY_CLAUSE_RE = /\b(?:blocked[\s-]+by|depends[\s-]+on)\s*:?\s*((?:(?:,|\band\b|&|\/|\s)*#\d+)+)/gi;
const ISSUE_NUM_RE = /#(\d+)/g;

const BLOCKING_LABELS = new Set(['do-not-merge', 'external-request', 'status:blocked']);

const FAILING_CONCLUSIONS = new Set([
    'FAILURE',
    'ERROR',
    'TIMED_OUT',
    'CANCELLED',
    'ACTION_REQUIRED',
    'STARTUP_FAILURE',
]);

const FAILING_STATES = new Set(['FAILURE', 'ERROR']);

const ACTIVE_STATUSES = new Set(['IN_PROGRESS', 'QUEUED', 'PENDING', 'WAITING', 'REQUESTED']);

const ACTIVE_STATES = new Set(['PENDING', 'EXPECTED']);

const TIER_PRIORITY: Record<PrTier, number> = {
    docs_only: 0,
    leaf: 1,
    root: 2,
};

const ROOT_PREFIXES = ['.github/', 'scripts/'];
const ROOT_EXACT_FILES = new Set([
    'AGENTS.md',
    'package.json',
    'pnpm-lock.yaml',
    'hugo.toml',
    'eslint.config.js',
    'playwright.config.ts',
    'tsconfig.scripts.json',
    'tsconfig.e2e.json',
    '.prettierrc',
]);

const DOCS_PREFIXES = ['docs/', 'content/', 'data/'];

const DEFAULT_ROOT_AGING_THRESHOLD = 3;
const DEFAULT_ROOT_MAX_WAIT_MS = 2 * 60 * 60 * 1000;

export const stripHtmlComments = (text: string): string => {
    const parts: string[] = [];
    let cursor = 0;
    while (cursor < text.length) {
        const start = text.indexOf('<!--', cursor);
        if (start === -1) {
            parts.push(text.slice(cursor));
            break;
        }
        parts.push(text.slice(cursor, start));
        const end = text.indexOf('-->', start + 4);
        if (end === -1) {
            break;
        }
        cursor = end + 3;
    }
    return parts.join('');
};

export const normalizeRepoPath = (filePath: string): string => {
    let clean = filePath.trim().replaceAll('\\', '/');
    while (clean.startsWith('./')) {
        clean = clean.slice(2);
    }
    return clean;
};

/**
 * 解析 PR 描述中的 `Blocked by #N` / `Depends on #N` 引用，忽略 HTML 注释与围栏代码块。
 */
export const extractBlockedByRefs = (prBody: string): number[] => {
    if (!prBody) {
        return [];
    }

    const sanitized = stripHtmlComments(prBody);
    const refs = new Set<number>();
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;

    for (const line of sanitized.split(/\r?\n/)) {
        const fenceMatch = FENCE_START_RE.exec(line);
        if (fenceMatch) {
            const marker = fenceMatch[1];
            if (!inFence) {
                inFence = true;
                fenceChar = marker[0];
                fenceLen = marker.length;
            } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
                inFence = false;
                fenceChar = '';
                fenceLen = 0;
            }
            continue;
        }
        if (inFence) {
            continue;
        }

        BLOCKED_BY_CLAUSE_RE.lastIndex = 0;
        let clauseMatch: RegExpExecArray | null;
        while ((clauseMatch = BLOCKED_BY_CLAUSE_RE.exec(line)) !== null) {
            ISSUE_NUM_RE.lastIndex = 0;
            let numMatch: RegExpExecArray | null;
            while ((numMatch = ISSUE_NUM_RE.exec(clauseMatch[1])) !== null) {
                const num = Number.parseInt(numMatch[1], 10);
                if (Number.isInteger(num) && num > 0) {
                    refs.add(num);
                }
            }
        }
    }

    return [...refs].sort((a, b) => a - b);
};

/**
 * 确定性检出所有初等依赖环，按最小 PR 号旋转并字典序排序。
 */
export const detectBlockerCycles = (openBlockersByPr: Record<number, readonly number[]>): number[][] => {
    const adj = new Map<number, number[]>();
    for (const [rawKey, rawDeps] of Object.entries(openBlockersByPr)) {
        const node = Number.parseInt(rawKey, 10);
        if (!Number.isInteger(node) || node <= 0) {
            continue;
        }
        const deps = [...new Set(rawDeps.filter((d) => Number.isInteger(d) && d > 0))].sort((a, b) => a - b);
        if (deps.length > 0) {
            adj.set(node, deps);
        }
    }

    const cycleKeys = new Set<string>();
    const cycles: number[][] = [];

    const dfs = (start: number, curr: number, path: number[], inPath: Set<number>): void => {
        for (const nxt of adj.get(curr) ?? []) {
            if (nxt === start) {
                const cycle = [...path, start];
                const key = cycle.join(',');
                if (!cycleKeys.has(key)) {
                    cycleKeys.add(key);
                    cycles.push(cycle);
                }
            } else if (nxt > start && !inPath.has(nxt) && adj.has(nxt)) {
                path.push(nxt);
                inPath.add(nxt);
                dfs(start, nxt, path, inPath);
                inPath.delete(nxt);
                path.pop();
            }
        }
    };

    const sortedStarts = [...adj.keys()].sort((a, b) => a - b);
    for (const start of sortedStarts) {
        dfs(start, start, [start], new Set([start]));
    }

    cycles.sort((a, b) => {
        const len = Math.min(a.length, b.length);
        for (let i = 0; i < len; i += 1) {
            if (a[i] !== b[i]) {
                return a[i] - b[i];
            }
        }
        return a.length - b.length;
    });

    return cycles;
};

/**
 * 计算开放 PR 上的严格单调依赖 DAG（`ranks[u] < ranks[v]`）、下游解锁计数与级联隔离集合。
 */
export const computeDependencyDag = (
    prNumbers: readonly number[],
    openBlockersByPr: Record<number, readonly number[]> = {},
): DependencyDag => {
    const known = [...new Set(prNumbers.filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
    const knownSet = new Set(known);

    const depsMap = new Map<number, number[]>();
    for (const prNum of known) {
        const rawDeps = openBlockersByPr[prNum] ?? [];
        const cleanDeps = [...new Set(rawDeps.filter((d) => Number.isInteger(d) && d > 0))].sort((a, b) => a - b);
        depsMap.set(prNum, cleanDeps);
    }

    const depsRecord: Record<number, number[]> = {};
    for (const [k, v] of depsMap.entries()) {
        depsRecord[k] = v;
    }

    const cycles = detectBlockerCycles(depsRecord);
    const cycleBlocked: Record<number, number[]> = {};
    const sortedCycles = [...cycles].sort((a, b) => {
        if (a.length !== b.length) {
            return a.length - b.length;
        }
        for (let i = 0; i < a.length; i += 1) {
            if (a[i] !== b[i]) {
                return a[i] - b[i];
            }
        }
        return 0;
    });
    for (const cycle of sortedCycles) {
        const members = cycle.length >= 2 && cycle[0] === cycle[cycle.length - 1] ? cycle.slice(0, -1) : cycle;
        for (const member of members) {
            if (!(member in cycleBlocked)) {
                cycleBlocked[member] = [...cycle];
            }
        }
    }

    // 级联隔离任何传递依赖环节点的下游 PR
    let changed = true;
    while (changed) {
        changed = false;
        for (const prNum of known) {
            if (prNum in cycleBlocked) {
                continue;
            }
            for (const dep of depsMap.get(prNum) ?? []) {
                if (dep in cycleBlocked) {
                    cycleBlocked[prNum] = [...cycleBlocked[dep]];
                    changed = true;
                    break;
                }
            }
        }
    }

    // 识别并级联隔离依赖集合外未决 Issue/PR 的节点
    const externalBlocked: Record<number, number[]> = {};
    for (const prNum of known) {
        if (prNum in cycleBlocked) {
            continue;
        }
        const ext = (depsMap.get(prNum) ?? []).filter((d) => !knownSet.has(d));
        if (ext.length > 0) {
            externalBlocked[prNum] = ext;
        }
    }

    changed = true;
    while (changed) {
        changed = false;
        for (const prNum of known) {
            if (prNum in cycleBlocked || prNum in externalBlocked) {
                continue;
            }
            const inherited = new Set<number>();
            for (const dep of depsMap.get(prNum) ?? []) {
                if (dep in externalBlocked) {
                    for (const extDep of externalBlocked[dep]) {
                        inherited.add(extDep);
                    }
                }
            }
            if (inherited.size > 0) {
                externalBlocked[prNum] = [...inherited].sort((a, b) => a - b);
                changed = true;
            }
        }
    }

    const valid = known.filter((n) => !(n in cycleBlocked) && !(n in externalBlocked));
    const validSet = new Set(valid);

    const ranks: Record<number, number> = {};
    const computeRank = (node: number): number => {
        if (node in ranks) {
            return ranks[node];
        }
        const validDeps = (depsMap.get(node) ?? []).filter((d) => validSet.has(d));
        const rank = validDeps.length === 0 ? 0 : 1 + Math.max(...validDeps.map((d) => computeRank(d)));
        ranks[node] = rank;
        return rank;
    };
    for (const prNum of valid) {
        computeRank(prNum);
    }

    const dependents: Record<number, number[]> = {};
    for (const prNum of valid) {
        dependents[prNum] = [];
    }
    for (const prNum of valid) {
        for (const dep of depsMap.get(prNum) ?? []) {
            if (validSet.has(dep)) {
                dependents[dep].push(prNum);
            }
        }
    }
    for (const prNum of valid) {
        dependents[prNum].sort((a, b) => a - b);
    }

    const unblockCounts: Record<number, number> = {};
    for (const prNum of valid) {
        const visited = new Set<number>();
        const stack = [...dependents[prNum]];
        while (stack.length > 0) {
            const cur = stack.pop();
            if (cur === undefined || visited.has(cur)) {
                continue;
            }
            visited.add(cur);
            for (const nxt of dependents[cur] ?? []) {
                stack.push(nxt);
            }
        }
        unblockCounts[prNum] = visited.size;
    }

    const topoOrder = [...valid].sort((a, b) => {
        if (ranks[a] !== ranks[b]) {
            return ranks[a] - ranks[b];
        }
        return a - b;
    });

    return {
        ranks,
        unblockCounts,
        dependents,
        externalBlocked,
        cycleBlocked,
        topoOrder,
    };
};

/**
 * 将 PR 按变更路径分类为 `docs_only` / `leaf` / `root`（缺失或截断文件列表一律 Fail-Closed 归为 `root`）。
 */
export const classifyPrTier = (changedFiles: readonly string[] | null | undefined, filesTruncated = false): PrTier => {
    if (filesTruncated || !changedFiles || changedFiles.length === 0) {
        return 'root';
    }

    const normalized = [...new Set(changedFiles.map(normalizeRepoPath).filter(Boolean))];
    if (normalized.length === 0) {
        return 'root';
    }

    for (const file of normalized) {
        if (ROOT_EXACT_FILES.has(file) || ROOT_PREFIXES.some((prefix) => file.startsWith(prefix))) {
            return 'root';
        }
    }

    const isDocsOnly = normalized.every(
        (file) => DOCS_PREFIXES.some((prefix) => file.startsWith(prefix)) || file.endsWith('.md'),
    );
    if (isDocsOnly) {
        return 'docs_only';
    }

    return 'leaf';
};

export const hasFailingStatusCheck = (pr: DominoPrInput): boolean => {
    if (pr.contextsTruncated) {
        return true;
    }
    const rollupState = (pr.rollupState ?? '').trim().toUpperCase();
    if (FAILING_STATES.has(rollupState)) {
        return true;
    }
    for (const ctx of pr.statusContexts ?? []) {
        const conclusion = (ctx.conclusion ?? '').trim().toUpperCase();
        if (FAILING_CONCLUSIONS.has(conclusion)) {
            return true;
        }
        const state = (ctx.state ?? '').trim().toUpperCase();
        if (FAILING_STATES.has(state)) {
            return true;
        }
    }
    return false;
};

export const hasActiveStatusCheck = (pr: DominoPrInput): boolean => {
    if (hasFailingStatusCheck(pr)) {
        return false;
    }
    const rollupState = (pr.rollupState ?? '').trim().toUpperCase();
    if (ACTIVE_STATES.has(rollupState)) {
        return true;
    }
    for (const ctx of pr.statusContexts ?? []) {
        const status = (ctx.status ?? '').trim().toUpperCase();
        if (ACTIVE_STATUSES.has(status)) {
            return true;
        }
        const state = (ctx.state ?? '').trim().toUpperCase();
        if (ACTIVE_STATES.has(state)) {
            return true;
        }
    }
    return false;
};

const hasBlockingLabels = (pr: DominoPrInput): boolean => {
    if (pr.labelsTruncated) {
        return true;
    }
    for (const rawLabel of pr.labels ?? []) {
        if (BLOCKING_LABELS.has(rawLabel.trim().toLowerCase())) {
            return true;
        }
    }
    return false;
};

/**
 * Domino v3 调度主函数：选出本轮应刷新的 `BEHIND` 同仓 PR。
 */
export const selectDominoPlan = (prs: readonly DominoPrInput[], options: DominoPlanOptions = {}): DominoSelection => {
    const maxRefreshes = options.maxRefreshes ?? 2;
    const openBlockersByPr = options.openBlockersByPr ?? {};
    const consecutiveFastMerges = options.consecutiveFastMerges ?? 0;
    const rootAgingThreshold = options.rootAgingThreshold ?? DEFAULT_ROOT_AGING_THRESHOLD;
    const nowMs = options.nowMs ?? Date.now();
    const rootMaxWaitMs = options.rootMaxWaitMs ?? DEFAULT_ROOT_MAX_WAIT_MS;

    const allOpenNums = prs.map((pr) => pr.number).filter((n) => Number.isInteger(n) && n > 0);
    const dag = computeDependencyDag(allOpenNums, openBlockersByPr);

    if (maxRefreshes <= 0) {
        return { selected: [], reason: 'disabled', tiers: {}, dag };
    }

    const tiers: Record<number, PrTier> = {};
    const filesMap = new Map<number, Set<string>>();

    interface Candidate {
        number: number;
        tier: PrTier;
        tierRank: number;
        unblockCount: number;
        autoMerge: boolean;
        updatedAtMs: number;
    }

    const behindCandidates: Candidate[] = [];

    for (const pr of prs) {
        if (!Number.isInteger(pr.number) || pr.number <= 0) {
            continue;
        }
        if (pr.isDraft || pr.isCrossRepository) {
            continue;
        }

        const mergeable = (pr.mergeable ?? '').trim().toUpperCase();
        const mergeState = (pr.mergeStateStatus ?? '').trim().toUpperCase();
        if (mergeable === 'CONFLICTING' || mergeState === 'DIRTY') {
            continue;
        }
        if ((openBlockersByPr[pr.number] ?? []).length > 0) {
            continue;
        }
        if (pr.number in dag.cycleBlocked || pr.number in dag.externalBlocked) {
            continue;
        }
        if (hasBlockingLabels(pr)) {
            continue;
        }
        // 刚解锁的依赖 PR（依赖刚合并到 main 且当前分支仍落后于 main）即使在旧 main 上 CI 失败，也应允许刷新一次重跑
        const isFreshlyUnblockedBehind =
            Boolean(pr.hadResolvedBlocker) &&
            Boolean(pr.isBehindMain) &&
            (mergeState === 'BEHIND' || mergeState === 'BLOCKED');

        if (!isFreshlyUnblockedBehind && (mergeState === 'UNSTABLE' || hasFailingStatusCheck(pr))) {
            continue;
        }

        const tier = classifyPrTier(pr.changedFiles, Boolean(pr.filesTruncated));
        tiers[pr.number] = tier;
        filesMap.set(pr.number, new Set((pr.changedFiles ?? []).map(normalizeRepoPath).filter(Boolean)));

        const isBehind = mergeState === 'BEHIND' || isFreshlyUnblockedBehind;
        if (!isBehind) {
            const isExplicitlyUpToDate = mergeState !== '' && mergeState !== 'UNKNOWN';
            if (isExplicitlyUpToDate && tier === 'root' && hasActiveStatusCheck(pr)) {
                return { selected: [], reason: 'root-in-flight', tiers, dag };
            }
            continue;
        }

        const parsedUpdatedAt = pr.updatedAt ? Date.parse(pr.updatedAt) : Number.NaN;
        behindCandidates.push({
            number: pr.number,
            tier,
            tierRank: TIER_PRIORITY[tier],
            unblockCount: dag.unblockCounts[pr.number] ?? 0,
            autoMerge: Boolean(pr.autoMergeEnabled),
            updatedAtMs: Number.isNaN(parsedUpdatedAt) ? nowMs : parsedUpdatedAt,
        });
    }

    if (behindCandidates.length === 0) {
        return { selected: [], reason: 'no-eligible-behind', tiers, dag };
    }

    behindCandidates.sort((a, b) => {
        if (a.tierRank !== b.tierRank) {
            return a.tierRank - b.tierRank;
        }
        if (a.unblockCount !== b.unblockCount) {
            return b.unblockCount - a.unblockCount;
        }
        if (a.autoMerge !== b.autoMerge) {
            return a.autoMerge ? -1 : 1;
        }
        return a.number - b.number;
    });

    // Root 防饥饿老化：连续快车道合入达到阈值，或存在等待超过 rootMaxWaitMs 的 Root PR 时，提权单个 Root PR（k=1）
    const rootCandidates = behindCandidates.filter((c) => c.tier === 'root');
    const hasStarvingRoot = rootCandidates.some((c) => nowMs - c.updatedAtMs > rootMaxWaitMs);
    const shouldPromoteRoot =
        rootCandidates.length > 0 &&
        ((rootAgingThreshold > 0 && consecutiveFastMerges >= rootAgingThreshold) || hasStarvingRoot);

    if (shouldPromoteRoot) {
        return {
            selected: [rootCandidates[0].number],
            reason: 'root-aging-promoted',
            tiers,
            dag,
        };
    }

    const top = behindCandidates[0];
    if (top.tier === 'root') {
        return {
            selected: [top.number],
            reason: 'root-single',
            tiers,
            dag,
        };
    }

    if (maxRefreshes === 1) {
        return {
            selected: [top.number],
            reason: top.tier === 'docs_only' ? 'docs_only-single' : 'leaf-single',
            tiers,
            dag,
        };
    }

    // docs_only / leaf 并行刷新：仅挑选文件集合两两不相交的候选 PR
    const selected: number[] = [];
    const claimedFiles = new Set<string>();

    for (const candidate of behindCandidates) {
        if (candidate.tier === 'root') {
            continue;
        }
        const prFiles = filesMap.get(candidate.number) ?? new Set<string>();
        if (prFiles.size === 0) {
            continue;
        }
        let overlaps = false;
        for (const file of prFiles) {
            if (claimedFiles.has(file)) {
                overlaps = true;
                break;
            }
        }
        if (overlaps) {
            continue;
        }
        selected.push(candidate.number);
        for (const file of prFiles) {
            claimedFiles.add(file);
        }
        if (selected.length >= maxRefreshes) {
            break;
        }
    }

    if (selected.length === 1) {
        return {
            selected,
            reason: top.tier === 'docs_only' ? 'docs_only-single' : 'leaf-single',
            tiers,
            dag,
        };
    }

    return {
        selected,
        reason: 'leaf-disjoint-batch',
        tiers,
        dag,
    };
};
