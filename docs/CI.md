**何时读我**：修改 `.github/workflows/`、调整 PR 门禁、排查 Actions 失败或核对 Secrets 时读。
**单一事实来源**：工作流实现只认 `.github/workflows/*.yml`；Node 与 Hugo 版本只认 `.ci-node-version`、`.node-version`、`.hugo-version`；周报范围只认 `config/weekly-report.json`。
**维护边界**：本页只做工作流地图与触发矩阵；部署参数见 [Cloudflare Pages 部署](cloudflare-deployment.md)，写作链路见 [周报自动生成配置](weekly-report-setup.md)。新增工作流必须在本页登记，`pnpm run verify:docs` 会强制校验。

# CI / CD 工作流地图

Actions 按职责拆成十条工作流。PR 治理与质量门禁、Pages 发布、定时周报、线上巡检、Cloudflare 运维报表、Issue 清单联动、零信任提及分级、已合并分支清理与两条安全扫描互不耦合；所有 Action 均锁定 40 位 Commit SHA 并禁用默认凭据持久化。

## 工作流一览

| 工作流 | 触发 | 用途 | 产物 / 影响 |
| --- | --- | --- | --- |
| [ci.yml](../.github/workflows/ci.yml) | PR、push `main`、手动 | 七个 job：`governance` 防篡改/PR 描述/零信任凭证扫描，`static` 格式/Lint/类型/文档门禁，`content` 内容契约与单测，`build` Hugo 0.172.0 构建与产物契约，`audit` 生产依赖审计，`link-check` Lychee 死链，`e2e` Playwright | PR 检查结果，不部署 |
| [deploy-pages.yml](../.github/workflows/deploy-pages.yml) | push `main`、手动 | Hugo 0.172.0 构建并通过产物契约后，经 `wrangler pages deploy` 发布到 Cloudflare Pages | 线上站点更新 |
| [sync-issue-checklist.yml](../.github/workflows/sync-issue-checklist.yml) | push `main` | 解析提交消息中的 `Check:` / `Done:` / `Checklist:` 与 `Refs: #N`，自动勾选对应 GitHub Issue 待办条目并回写短 SHA | 自动更新 Roadmap / TODO Issue |
| [agent-mention-guard.yml](../.github/workflows/agent-mention-guard.yml) | Issue 创建、评论创建、PR 创建 | 监听 `@androidpoeple-agent-bot` 提及，按 `author_association` 自动打 `agent-queue` + `maintainer-request` / `external-request` 标签 | Issue / PR 标签与外部请求透明提示 |
| [pr-cleanup.yml](../.github/workflows/pr-cleanup.yml) | PR 关闭 | PR 合入 `main` 后自动删除同仓已合并分支（保护 `main`、`release/*`、`spike/*`） | 清理已合并远程分支 |
| [weekly-report.yml](../.github/workflows/weekly-report.yml) | 每周一 00:00 UTC（北京 08:00）、手动 | 采集公开 GitHub 活动 → OpenCode + Step 5 Preview 写作 → 内容契约校验 → 用 `WEEKLY_PR_TOKEN` 创建 `weekly-report/YYYY-Www` 分支与 PR | 周报 PR，需人工合并 |
| [smoke.yml](../.github/workflows/smoke.yml) | 每天 01:00 UTC、手动 | 对线上站点做冒烟巡检，捕捉证书、路由与静态资源回归 | 只读 |
| [cloudflare-ops.yml](../.github/workflows/cloudflare-ops.yml) | 每周一 01:30 UTC、手动（`inspect`/`analytics`/`rollback`/`retry`） | 间接巡检 Cloudflare Pages 配置与部署、拉取 Web Analytics 统计报表或执行回滚/重试 | 脱敏报表 Artifact（`cloudflare-ops-report`，保留 14 天） |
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

- `weekly-report.yml` 用 `WEEKLY_PR_TOKEN` 推送 `weekly-report/*` 分支并创建 PR；新 PR 自动触发 `ci.yml`。分支已存在时用 `gh workflow run ci.yml` 补跑。
- `main` 受保护，人工与 Agent 改动都必须走 PR；不要新增直推 `main` 的 workflow。
- 修改受保护门禁或工作流文件时，PR 需由维护者添加 `allow-gate-edit` 标签，`ci.yml` 的 `labeled` 事件会自动重跑 `governance`。

## 版本基线

| 组件 | 当前值 | 单一事实来源 |
| --- | --- | --- |
| CI Node.js | 26.13.1 | `.ci-node-version` |
| Cloudflare Pages Node.js | 24 | `.node-version` |
| Hugo Extended | 0.172.0 | `.hugo-version` |
| pnpm | 11.22.0 | `package.json` 的 `packageManager` |

线上发布由 `deploy-pages.yml` 直接读取 `.hugo-version`（`0.172.0`）执行构建并推送至 Cloudflare Pages，不再受限于 Cloudflare Pages 构建镜像的旧版 Hugo。

## Secrets / Variables

| 名称 | 用途 |
| --- | --- |
| `NVIDIA_API_KEY` | Step 5 Preview 主 key（`nvapi-` 开头） |
| `NVIDIA_API_KEY_2` / `NVIDIA_API_KEY_3` | 可选备用 key，按顺序探测 |
| `GH_PAT` | 公开仓库只读 PAT，用于跨仓库采集活动 |
| `WEEKLY_PR_TOKEN` | 仅本仓库 `Pull requests: Read and write` + `Contents: Read`，用于创建周报 PR |
| `CLOUDFLARE_API_TOKEN` | 受限自定义 Cloudflare API Token（Pages Edit + Account Analytics Read），用于 `deploy-pages.yml` 与 `cloudflare-ops.yml` |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Account ID，用于 `deploy-pages.yml` 与 `cloudflare-ops.yml` |
| `SITE_ORIGIN`（变量，可选） | 部署后冒烟目标，默认 `https://blog.sumingkai.de5.net` |

## 常见操作

```bash
# 手动跑周报
gh workflow run weekly-report.yml

# 手动巡检线上站点
gh workflow run smoke.yml -f origin=https://blog.sumingkai.de5.net

# 手动巡检 Cloudflare Pages 或拉取近 7 天统计报表
gh workflow run cloudflare-ops.yml -f action=inspect
gh workflow run cloudflare-ops.yml -f action=analytics -f days=7

# 本地先过文档门禁
pnpm run verify:docs
```

## 安全扫描

- `codeql.yml` 与 `scorecard.yml` 只读仓库并上传 SARIF，不参与部署。
- Dependabot 每周一检查 npm 与 GitHub Actions 依赖，更新以 PR 形式提出，仍需通过 `ci.yml`。
- 分支保护建议把 `ci.yml` 的七个 job 全部设为 required checks（以 GitHub 显示的 job 名为准）；调整 job 名称时同步更新本节。
