**何时读我**：本地开发、运行门禁、改周报链路或排查 CI / 部署问题时读。
**单一事实来源**：命令只认 `package.json`；版本只认 `.ci-node-version` / `.node-version` / `.hugo-version`；工作流细节见 [CI 地图](CI.md)。
**维护边界**：本手册负责整体开发与运维；部署参数见 [Cloudflare Pages 部署](cloudflare-deployment.md)，周报配置见 [周报自动生成配置](weekly-report-setup.md)。

# 开发与运维手册

本手册记录本站的技术架构、本地开发规范、周报生成链路与 CI/CD 流程。

---

## 1. 技术栈概述

* **静态站点生成器：** Hugo Extended 0.169.0（CI 验证版本；Cloudflare Pages 未设 `HUGO_VERSION` 时使用默认 0.147.7，模板兼容 0.140+）
* **主题：** LoveIt（局部 TypeScript 重写，Babel 编译）
* **周报脚本：** Node.js + TypeScript（`tsc` 编译到 `dist/`）+ GitHub CLI
* **写作 agent：** OpenCode CLI 2.2.7 + Step 5 Preview（`nvidia/stepfun-ai/step-5-preview`）
* **CI：** GitHub Actions（Node.js 26.13.1、pnpm 11.22.0）
* **托管部署：** Cloudflare Pages Git 集成（不需要 API Token）
* **站点域名：** https://hugo-blog-loveit-theme.pages.dev/

---

## 2. 本地开发

### 2.1 环境要求

- 本机全局 Node.js 26.13.1（CI 使用 `.ci-node-version` 固定 26.13.1；Cloudflare Pages 读取 `.node-version` 的 `24` 并自动安装依赖）
- 全局 pnpm 11.22.0
- Hugo Extended 0.169.0
- GitHub CLI（本地采集活动）
- OpenCode CLI 2.2.7（本机 Windows 上 native binary 不兼容，建议 WSL/CI）

```bash
pnpm install
pnpm run build:theme
hugo server -D
```

本地预览地址：http://localhost:1313

### 2.2 常用命令

| 指令 | 用途 |
|------|------|
| `pnpm run check` | 格式 + ESLint + 类型检查 + 单测 + 内容契约 |
| `pnpm run check:full` | check + Hugo 构建 + 产物契约 |
| `pnpm run lint` | ESLint（主题 + scripts） |
| `pnpm run typecheck` | 主题 + scripts TypeScript 类型检查 |
| `pnpm run build:scripts` | tsc 编译 `scripts/*.ts` 到 `dist/` |
| `pnpm run verify:content` | 周报与归档文章 front matter 校验 |
| `pnpm run verify:docs` | 文档断链、幽灵命令、工作流登记、版本与索引同步 |
| `pnpm run test` | 内容、活动采集、周报解析与文档门禁单测 |
| `pnpm run collect:activity` | 采集公开 GitHub 活动，输出 JSON |
| `pnpm run report:weekly` | 调用 OpenCode + Step 5 Preview 生成周报 |
| `pnpm run build:theme` | Babel 编译主题 TS → JS |
| `pnpm run build` | 编译主题并执行 Hugo 构建 |
| `pnpm run smoke` | 线上冒烟（可用 `SITE_ORIGIN` 指定目标） |
| `pnpm run e2e:install` | 安装 Playwright Chromium（首次或版本更新后） |
| `pnpm run e2e` | 浏览器端到端检查（需先生成 `public/`） |
| `hugo server -D` | 本地预览（包含草稿） |

---

## 3. 写作与发布流程

### 3.1 周报

1. 每周一 00:00 UTC（北京 08:00），`weekly-report.yml` 采集公开 GitHub 活动。
2. `generate-weekly-report.ts` 在临时目录调用 OpenCode CLI + Step 5 Preview，只允许读取 `prompt.md` 与 `activity.json`。
3. 脚本重建 front matter、校验正文与标签，写入 `content/posts/weekly-YYYY-Www.md`。
4. workflow 再跑 `verify:content`，通过后用 `WEEKLY_PR_TOKEN` 创建 `weekly-report/YYYY-Www` 分支和 PR。
5. 人工合并后，Cloudflare Pages Git 集成自动构建并发布。

### 3.2 普通文章

1. 从 `main` 创建 Feature 分支：`git checkout -b post/my-new-post`。
2. 在 `content/posts/` 新建 Markdown 文件，文件名使用 kebab-case。
3. 本地运行 `hugo server -D` 检查排版与链接。
4. 提交并推送分支，创建 Pull Request。
5. CI 通过后合并到 `main`，Cloudflare Pages 自动部署。

> 人工/Agent 改动禁止直推 `main`；周报由 `weekly-report.yml` 创建 `weekly-report/YYYY-Www` 分支和 PR，仍需人工合并。

### 3.3 浏览器 E2E

`e2e/` 下是 Playwright 用例，覆盖首页、桌面导航、归档、关于、搜索、主题切换、移动端菜单和 404。CI 的 `Browser E2E` job 会先构建 `public/`，再启动 `scripts/serve-public.ts` 和 Chromium。

```bash
pnpm run e2e:install
pnpm run build
pnpm run e2e
```

---

## 4. CI 流水线设计

`.github/workflows/ci.yml` 包含六个任务：

1. **static**：Prettier → ESLint → 三份 TypeScript 类型检查 → 文档门禁 `verify:docs`
2. **content**：内容契约 → 全部 `node:test` 单测
3. **build**：编译主题 → Hugo 0.169.0 构建 → 产物契约
4. **audit**：仅审计生产依赖的高危漏洞
5. **link-check**：Lychee 检查 `public/` 中的站内与站外链接
6. **e2e**：Playwright Chromium 浏览器端到端检查

另有 `codeql.yml` 与 `scorecard.yml` 两条安全扫描，以及 `smoke.yml` 每日线上巡检，详见 [CI / CD 工作流地图](CI.md)。

`weekly-report.yml` 使用 `WEEKLY_PR_TOKEN` 创建周报 PR；`ci.yml` 通过 `workflow_run` 接续检查，保证周报也有门禁。Cloudflare Pages 负责部署，CI 不执行 `wrangler deploy`。

---

## 5. 常见故障排查

### 本地找不到 `hugo`

安装 Hugo Extended 0.169.0 并加入 PATH，或使用与 CI/Pages 相同的版本。

### 周报任务提示缺少 GH_PAT

创建一个只读公开仓库的 PAT，保存为 `GH_PAT`。不要授予私有仓库权限。

### 周报任务提示找不到 opencode

确认 workflow 执行了 `npm install -g @opencode/cli@2.2.7`；本地 Windows 建议用 WSL 或直接跑 CI。

### 周报内容为空或过短

检查 `prompts/weekly-report.md` 的输出标记是否被改坏，以及 `activity.json` 是否有足够活动。模型输出不合约时任务会直接失败，不会写入残缺文章。

### 本周没有周报

本周没有公开 GitHub 活动时脚本会跳过，这是正常行为。

### Cloudflare Pages 构建失败

参见 `docs/cloudflare-deployment.md` 的故障排查章节。
