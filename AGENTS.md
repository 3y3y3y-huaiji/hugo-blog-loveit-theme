# 个人博客 AI 原生仓库开发与维护宪章（AGENTS.md）

本文件是本仓库所有人工协作与 AI Agent 的**单一事实来源（SSOT）**，严格控制在 200 行以内。文档索引见 [docs/README.md](docs/README.md)，工作流地图见 [docs/CI.md](docs/CI.md)，不可回退决策见 [docs/DECISIONS.md](docs/DECISIONS.md)。

## 1. 项目基线

- **仓库**：`3y3y3y-huaiji/3y3y3y-huaiji.github.io`（原名 `hugo-blog-loveit-theme`）。
- **站长与定位**：安卓人（`3y3y3y-huaiji`）的个人博客，内容不限主题（技术随笔、数学与 AI 研究、社评杂谈、日常折腾等），文章通过直接对话协同写作或手工撰写后走 PR 发布。
- **线上地址**：Cloudflare Pages `https://blog.sumingkai.de5.net/`（SSOT 仅认 `hugo.toml` 的 `baseURL`）。
- **技术栈**：Hugo Extended `0.172.0`（`.hugo-version`）+ Vendored Hextra `v0.13.0`（构建期 KaTeX）+ Node `26.13.1`（`.ci-node-version`）+ pnpm `11.22.0` + TypeScript `~6.0.3`。
- **部署链路**：`.github/workflows/deploy-pages.yml` 在 `main` 推送后构建并部署至 Cloudflare Pages（唯一部署目标）。

## 2. 零信任 GitOps 与双助理协作纪律

- **严禁直推 `main`**、**严禁 Bot 手动自合并 PR**：所有改动必须走 Feature 分支 + Pull Request，由 CI 多米诺自动合并门禁（`.github/workflows/pr-auto-merge.yml`）在全部 required checks 通过后执行 SQUASH 自动合并，并由 `.github/workflows/pr-domino-refresh.yml` 维护 `BEHIND` 分支刷新。
- **双助理协作**：`@androidpoeple-agent-bot`（助理 1）与 `@androidpoeple-research-bot`（助理 2）。助理可按常规流程添加普通标签；仅在维护者于对话中明确口头批准后，方可添加 `allow-gate-edit` 标签。
- **合并自动清理**：PR 合入 `main` 后由 `.github/workflows/pr-cleanup.yml` 自动删除同仓已合并分支（保护 `main`、`release/*`、`spike/*`）。
- **提交与 PR 标题规范（Conventional Commits）**：`<type>(<scope>): <简要描述>`，PR 标题使用**单个 scope**（scope 内禁止使用逗号），常用类型 `feat`、`fix`、`docs`、`refactor`、`chore`、`ci`。
- **QED Todo 清单联动**：本仓库总待办追踪在 GitHub Master Roadmap Issue（如 `#54`）。提交或 PR 描述中写入 `Refs: #54` 与 `Check: <关键词1>, <关键词2>`，合入 `main` 后由 `.github/workflows/sync-issue-checklist.yml` 自动勾选并回写短 SHA。

## 3. 治理门禁与防篡改红线

- **防篡改门禁（`scripts/check-anti-tamper.ts`）**：修改 `.github/workflows/**`、`AGENTS.md`、`eslint.config.js`、`tsconfig*.json`、`playwright.config.ts`、`scripts/verify-*.ts`、`scripts/check-*.ts`、`scripts/sync-issue-checklist.ts` 时，PR 必须持有 `allow-gate-edit` 标签；`*.test.ts` 单测始终放行。
- **PR 描述门禁（`scripts/check-pr-body.ts`）**：禁止空描述、空 `## 变更摘要` 或残留模板占位符。
- **零信任 Agent 防护（`scripts/check-agent-guard.ts`）**：扫描 PR 新增 diff 与描述中的疑似凭证泄漏；带有 `external-request` 标签的 PR 无条件锁死受保护门禁路径（即使存在 `allow-gate-edit`）。
- **外部提及分级（`.github/workflows/agent-mention-guard.yml`）**：提及 `@androidpoeple-agent-bot` 时按 `author_association` 自动加 `agent-queue` + `maintainer-request` / `external-request` 标签。
- **严禁弱化门禁**：不要为了“跑绿”删除检查、扩大忽略名单、放宽校验阈值或跳过测试。

## 4. 内容与写作契约

- **正式文章**：`content/posts/<kebab-case-title>.md`，支持构建期 KaTeX（`$ ... $` 与 `$$ ... $$`），严禁写入 RSS 热点水文；需通过 `pnpm run verify:content` 校验 front matter 结构、必需字段（`title`、`date`、`draft`）、非空正文与标题唯一性。
- **Blog Tavern 人味写作**：协同写稿或润色时统一使用 `blog-tavern` 工作流并遵循 `prompts/blog-voice.md`；以具体的切入点或真实张力开篇，用真实的观察与证据支撑观点，保持站长自然的口语节奏与底层视角。

## 5. `scripts/` 编译、安全与测试规范

- 所有脚本使用 TypeScript（`tsconfig.scripts.json`，`strict: true`，`module: Node16`），通过 `pnpm run build:scripts` 编译至 `dist/*.js` 后由 Node 26 执行；内部相对导入必须写 `.js` 扩展名（如 `import { ROOT } from './root.js';`）。
- 优先使用 Node 内置模块（`node:fs`、`node:path`、`node:child_process`、`node:test`、`node:assert/strict`、全局 `fetch`），**治理与校验脚本严禁引入外部 npm 依赖**。
- 严禁使用 `execSync` / `exec` 拼接不可信字符串；执行子进程一律使用 `execFileSync` 并传入参数数组。
- 处理 HTTP 或文件系统路径时必须做根目录规范化与前缀边界校验，避免 Path Traversal 告警。
- 严禁硬编码真实密钥或疑似真实格式的 token；单测中的模拟 token 必须通过字符串拼接构造，避免触发 Secret Scanning 或 `check-agent-guard` 自检误报。
- 每个门禁、解析器或纯逻辑模块（`verify-*.ts`、`check-*.ts`、`sync-*.ts`）都必须配套同级 `*.test.ts` 并在 `package.json` 的 `test` 脚本中注册。

## 6. 本地、沙箱与 CI 质量命令

```bash
pnpm run check            # format:check + lint + typecheck + test + verify:content + verify:docs
pnpm run check:full       # check + build + verify:build（改主题/布局/Hugo 配置必跑）
pnpm run e2e              # Playwright 浏览器 E2E（改导航/搜索/主题/移动端/404 必跑）
pnpm run audit            # 生产依赖高危漏洞审计（内置 npmjs registry）
```

- **沙箱纪律**：Playwright E2E 在 GitHub Actions CI 中执行，**云端沙箱内不要启动本地无头 Chromium**。
- TypeScript 固定 `~6.0.3`（`typescript-eslint` 暂不支持 TS 7，勿盲升）。

## 7. 文档不变量同步矩阵（`verify:docs` 强制）

| 改动内容 | 必须同步更新 |
| --- | --- |
| 新增或删除 `.github/workflows/*.yml` | `docs/CI.md` 工作流清单 |
| 修改 `.ci-node-version` / `.hugo-version` | `docs/CI.md` 版本基线表 |
| 新增或删除 `docs/*.md` | `docs/README.md` 文档索引 |
| 修改 `package.json` 脚本名或文档内 `pnpm run` 命令 | 所有活文档中的命令引用 |
| 变更核心架构或替换底层方案 | 先在 `docs/DECISIONS.md` 追加 ADR，再改实现 |
