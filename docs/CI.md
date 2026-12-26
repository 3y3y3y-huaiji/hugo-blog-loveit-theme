# CI / CD 工作流地图

Actions 按职责拆成十一条工作流：PR 治理与质量门禁、Pages 发布、站点体验与 Cloudflare 只读巡检、Issue 清单联动、零信任提及分级、多米诺自动合并与分支刷新、已合并分支清理以及两条安全扫描互不耦合；所有 Action 均锁定 40 位 Commit SHA 并禁用默认凭据持久化。

## 工作流一览

| 工作流 | 触发 | 用途 | 产物 / 影响 |
| --- | --- | --- | --- |
| [ci.yml](../.github/workflows/ci.yml) | PR、push `main`、手动 | 七个 job：`governance` 防篡改/PR 描述/零信任凭证扫描，`static` 格式/Lint/类型/文档门禁，`content` 内容契约与单测，`build` Hugo 0.172.0 构建与产物契约，`audit` 生产依赖审计，`link-check` Lychee 死链，`e2e` Playwright | PR 检查结果，不部署 |
| [deploy-pages.yml](../.github/workflows/deploy-pages.yml) | push `main`、手动 | Hugo 0.172.0 构建并通过产物契约后，经 `wrangler pages deploy` 发布到 Cloudflare Pages | 线上站点更新 |
| [site-audit.yml](../.github/workflows/site-audit.yml) | 手动（`workflow_dispatch`） | 对线上站点运行官方 Google Lighthouse（移动/桌面四项评分与 Core Web Vitals），并只读巡检 Cloudflare Pages 项目状态与 Token 权限边界 | Lighthouse 与 Cloudflare 只读巡检报告（Artifact） |
| [sync-papers.yml](../.github/workflows/sync-papers.yml) | 每 6 小时定时、手动 | 运行 `pnpm run sync:papers` 从 `androidpoeple-research-bot/aixiv-research` 无损同步最新预印本与 Zenodo Concept DOI 至 `data/papers.json`，有变更时开同仓 PR 走 CI 与自动合并；同时检查 `main` 是否有未部署提交并自动补触发 `deploy-pages.yml` | 自动同步论文清单与补触发 Pages 部署 |
| [sync-issue-checklist.yml](../.github/workflows/sync-issue-checklist.yml) | push `main` | 解析提交消息中的 `Check:` / `Done:` / `Checklist:` 与 `Refs: #N`，自动勾选对应 GitHub Issue 待办条目并回写短 SHA | 自动更新 Roadmap / TODO Issue |
| [agent-mention-guard.yml](../.github/workflows/agent-mention-guard.yml) | Issue 创建、评论创建、PR 创建 | 监听 `@androidpoeple-agent-bot` 提及，按 `author_association` 自动打 `agent-queue` + `maintainer-request` / `external-request` 标签 | Issue / PR 标签与外部请求透明提示 |
| [pr-auto-merge.yml](../.github/workflows/pr-auto-merge.yml) | PR（opened/reopened/ready_for_review/labeled/unlabeled/synchronize） | 零 Zizmor 同仓自动合并门禁：校验白名单作者与受保护路径 `allow-gate-edit` 标签后，开启 SQUASH 自动合并 | 自动合并已就绪同仓 PR |
| [pr-domino-refresh.yml](../.github/workflows/pr-domino-refresh.yml) | push `main`、每 30 分钟定时、手动 | 多米诺 v3 显式依赖调度（`scripts/domino-refresh.ts`）：解析 `Depends on`/`Blocked by` DAG、瓶颈优先（下游解锁数降序）、环/外部依赖隔离、Root 在途保护与防饥饿提权、Leaf/Docs 文件不相交并行刷新 | 刷新落后 PR 分支 |
| [pr-cleanup.yml](../.github/workflows/pr-cleanup.yml) | PR 关闭 | PR 合入 `main` 后自动删除同仓已合并分支（保护 `main`、`release/*`、`spike/*`） | 清理已合并远程分支 |
| [codeql.yml](../.github/workflows/codeql.yml) | PR、push `main`、每周一 03:17 UTC、手动 | `javascript-typescript` SAST 静态安全分析并上传 SARIF | GitHub Security 告警 |
| [scorecard.yml](../.github/workflows/scorecard.yml) | 分支保护变更、push `main`、每周一 04:23 UTC、手动 | OpenSSF Scorecard 供应链安全评分并上传 SARIF | OpenSSF Scorecard / SARIF |

## ci.yml 的七个 job

| Job | 内容 |
| --- | --- |
| `governance` | 仅 PR 运行：`check:anti-tamper` 防篡改 → `check:pr-body` PR 描述规范 → `check:agent-guard` 凭证泄漏与外部请求门禁锁 |
| `static` | Prettier → ESLint → TypeScript 类型检查（scripts + e2e）→ `verify:docs` |
| `content` | 编译 scripts → 内容契约 → 全部 `node:test` 单测 |
| `build` | 编译 scripts → Hugo 0.172.0（构建期 KaTeX）构建 → 产物契约 → 上传 `public/` |
| `audit` | `pnpm audit` 只审计生产依赖的高危漏洞 |
| `link-check` | Lychee 检查构建产物中的站内与站外链接（排除已知外部站点） |
| `e2e` | 下载 `public/`、安装 Chromium，跑首页/导航/搜索/主题/移动端/404 |

前五个 job 并行（`governance` 仅在 PR 触发）；`link-check` 与 `e2e` 依赖 `build`。

## 触发与接续约定

- `main` 受保护，人工与 Agent 改动都必须走 PR；不要新增直推 `main` 的 workflow。
- 修改受保护门禁或工作流文件时，PR 需由维护者添加 `allow-gate-edit` 标签，`ci.yml` 的 `labeled` 事件会自动重跑 `governance`。

## 版本基线

| 组件 | 当前值 | 单一事实来源 |
| --- | --- | --- |
| CI / 部署 Node.js | 26.13.1 | `.ci-node-version` |
| Hugo Extended | 0.172.0 | `.hugo-version` |
| pnpm | 11.22.0 | `package.json` 的 `packageManager` |

线上发布由 `deploy-pages.yml` 直接读取 `.hugo-version`（`0.172.0`）执行构建并推送至 Cloudflare Pages，不再受限于 Cloudflare Pages 构建镜像的旧版 Hugo。

## Secrets / Variables

| 名称 | 用途 |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | 受限自定义 Cloudflare API Token（Pages Edit），用于 `deploy-pages.yml` 与 `site-audit.yml` 只读巡检 |
| `CI_BOT_TOKEN` | （可选）最小权限 Fine-grained PAT（`Contents`/`Pull requests`/`Workflows` 读写），用于 `pr-auto-merge.yml`、`pr-domino-refresh.yml` 与 `sync-papers.yml` 跨工作流自动触发 CI/部署/多米诺 |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Account ID，用于 `deploy-pages.yml` 与 `site-audit.yml` |

## 常见操作

```bash
# 本地先过文档门禁
pnpm run verify:docs
```

## 安全扫描

- `codeql.yml` 与 `scorecard.yml` 只读仓库并上传 SARIF，不参与部署。
- Dependabot 每周一检查 npm 与 GitHub Actions 依赖（已按 `codeql-action` 等分组避免版本撕裂），更新以 PR 形式提出，仍需通过 `ci.yml`。
- 分支保护建议把 `ci.yml` 的七个 job 全部设为 required checks（以 GitHub 显示的 job 名为准）；调整 job 名称时同步更新本节。
