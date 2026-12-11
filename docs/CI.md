**何时读我**：修改 `.github/workflows/`、调整 PR 门禁、排查 Actions 失败或核对 Secrets 时读。
**单一事实来源**：工作流实现只认 `.github/workflows/*.yml`；Node 与 Hugo 版本只认 `.ci-node-version`、`.node-version`、`.hugo-version`；周报范围只认 `config/weekly-report.json`。
**维护边界**：本页只做工作流地图与触发矩阵；部署参数见 [Cloudflare Pages 部署](cloudflare-deployment.md)，写作链路见 [周报自动生成配置](weekly-report-setup.md)。新增工作流必须在本页登记，`pnpm run verify:docs` 会强制校验。

# CI / CD 工作流地图

Actions 按职责拆成六条工作流。PR 门禁、定时周报、线上巡检、Cloudflare 间接管控与两条安全扫描互不耦合；站点构建部署仍由 Cloudflare Pages Git 集成负责，运维与统计报表通过受控的 `cloudflare-ops.yml` 间接调用 Cloudflare API。

## 工作流一览

| 工作流 | 触发 | 用途 | 产物 / 影响 |
| --- | --- | --- | --- |
| [ci.yml](../.github/workflows/ci.yml) | PR、push `main`、手动、周报完成后 `workflow_run` | 六个 job：`static` 格式/Lint/类型/文档门禁，`content` 内容契约与单测，`build` 主题编译 + Hugo 构建 + 产物契约，`audit` 生产依赖审计，`link-check` Lychee 死链，`e2e` Playwright | PR 检查结果，不部署 |
| [weekly-report.yml](../.github/workflows/weekly-report.yml) | 每周一 00:00 UTC（北京 08:00）、手动 | 采集公开 GitHub 活动 → OpenCode + Step 5 Preview 写作 → 内容契约校验 → 用 `WEEKLY_PR_TOKEN` 创建 `weekly-report/YYYY-Www` 分支与 PR | 周报 PR，需人工合并 |
| [smoke.yml](../.github/workflows/smoke.yml) | 每天 01:00 UTC、手动 | 对线上站点做冒烟巡检，捕捉证书、路由与静态资源回归 | 只读 |
| [codeql.yml](../.github/workflows/codeql.yml) | PR、push `main`、每周一 03:17 UTC、手动 | `javascript-typescript` SAST 静态安全分析并上传 SARIF | GitHub Security 告警 |
| [scorecard.yml](../.github/workflows/scorecard.yml) | 分支保护变更、push `main`、每周一 04:23 UTC、手动 | OpenSSF Scorecard 供应链安全评分并上传 SARIF | OpenSSF Scorecard / SARIF |
| [cloudflare-ops.yml](../.github/workflows/cloudflare-ops.yml) | 每周一 01:30 UTC、手动（`inspect`/`analytics`/`rollback`/`retry`） | 间接巡检 Cloudflare Pages 配置与部署、拉取 Web Analytics 统计报表或执行回滚/重试 | 脱敏报表 Artifact（`cloudflare-ops-report`，保留 14 天） |

## ci.yml 的六个 job

| Job | 内容 |
| --- | --- |
| `static` | Prettier → ESLint → 三份 TypeScript 类型检查 → `verify:docs` |
| `content` | 编译 scripts → 内容契约 → 全部 `node:test` 单测 |
| `build` | 编译 scripts → Babel 编译主题 → Hugo 0.169.0 构建 → 产物契约 → 上传 `public/` |
| `audit` | `pnpm audit` 只审计生产依赖的高危漏洞 |
| `link-check` | Lychee 检查构建产物中的站内与站外链接（排除归档与已知外部站点） |
| `e2e` | 下载 `public/`、安装 Chromium，跑首页/导航/搜索/主题/移动端/404 |

前四个 job 并行；`link-check` 与 `e2e` 依赖 `build`。PR 与 push 都会执行，Cloudflare Pages 负责部署。

## 触发与接续约定

- `weekly-report.yml` 用 `WEEKLY_PR_TOKEN` 推送 `weekly-report/*` 分支并创建 PR；新 PR 自动触发 `ci.yml`。分支已存在时用 `gh workflow run ci.yml` 补跑。
- `ci.yml` 额外声明 `workflow_run` 接续周报工作流，避免“周报完成后没有门禁”的盲区。
- `workflow_run` 场景下 checkout 显式使用 `github.event.workflow_run.head_branch || github.ref`，确保检出的是最新分支。
- `main` 受保护，人工与 Agent 改动都必须走 PR；不要新增直推 `main` 的 workflow。

## 版本基线

| 组件 | 当前值 | 单一事实来源 |
| --- | --- | --- |
| CI Node.js | 26.13.1 | `.ci-node-version` |
| Cloudflare Pages Node.js | 24 | `.node-version` |
| Hugo Extended | 0.169.0 | `.hugo-version` |
| pnpm | 11.22.0 | `package.json` 的 `packageManager` |

Cloudflare Pages 未设置 `HUGO_VERSION` 时使用平台默认版本（当前 0.147.7）；模板兼容 0.140+，与 CI 对齐可设 `HUGO_VERSION=0.169.0`。

## Secrets / Variables

| 名称 | 用途 |
| --- | --- |
| `NVIDIA_API_KEY` | Step 5 Preview 主 key（`nvapi-` 开头） |
| `NVIDIA_API_KEY_2` / `NVIDIA_API_KEY_3` | 可选备用 key，按顺序探测 |
| `GH_PAT` | 公开仓库只读 PAT，用于跨仓库采集活动 |
| `WEEKLY_PR_TOKEN` | 仅本仓库 `Pull requests: Read and write` + `Contents: Read`，用于创建周报 PR |
| `CLOUDFLARE_API_TOKEN` | 受限自定义 Cloudflare API Token（Pages Edit + Account Analytics Read），仅用于 `cloudflare-ops.yml` |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Account ID，仅用于 `cloudflare-ops.yml` |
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
- 分支保护建议把 `ci.yml` 的六个 job 全部设为 required checks（以 GitHub 显示的 job 名为准）；调整 job 名称时同步更新本节。
