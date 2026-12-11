# 个人博客 AI 原生仓库开发与维护宪章（AGENTS.md）

本文件是本仓库所有人工协作与 AI Agent 的**单一事实来源（SSOT）**，严格控制在 200 行以内。脚本细节见 [scripts/AGENTS.md](scripts/AGENTS.md)，文档索引见 [docs/README.md](docs/README.md)，工作流地图见 [docs/CI.md](docs/CI.md)，不可回退决策见 [docs/DECISIONS.md](docs/DECISIONS.md)。

## 1. 项目基线

- **站长与定位**：安卓人（`3y3y3y-huaiji`）的个人技术博客，记录形式化验证、数学与 AI 研究、系统工程与日常折腾，并保留周报流水线。
- **线上地址**：`https://blog.sumingkai.de5.net/`（SSOT 仅认 `hugo.toml` 的 `baseURL`）。
- **技术栈**：Hugo Extended `0.172.0`（`.hugo-version`）+ Vendored Hextra `v0.13.0`（构建期 KaTeX）+ Node `26.13.1`（`.ci-node-version`）+ pnpm `11.22.0` + TypeScript `~6.0.3`。
- **部署链路**：`.github/workflows/deploy-pages.yml` 在 `main` 推送后构建并部署至 Cloudflare Pages。

## 2. 零信任 GitOps 与分支纪律

- **严禁直推 `main`**、**严禁 Bot 自合并 PR**：所有改动必须走 Feature 分支 + Pull Request，等待 CI 全绿并由维护者审阅合并。
- **合并自动清理**：PR 合入 `main` 后由 `.github/workflows/pr-cleanup.yml` 自动删除同仓已合并分支（保护 `main`、`release/*`、`spike/*`）。
- **提交规范（Conventional Commits）**：`<type>(<scope>): <简要描述>`，常用类型 `feat`、`fix`、`docs`、`refactor`、`chore`、`ci`。
- **QED Todo 清单联动**：本仓库总待办追踪在 GitHub Master Roadmap Issue（如 `#54`）。提交或 PR 描述中写入 `Refs: #54` 与 `Check: <关键词1>, <关键词2>`，合入 `main` 后由 `.github/workflows/sync-issue-checklist.yml` 自动勾选并回写短 SHA。

## 3. 治理门禁与防篡改红线

- **防篡改门禁（`scripts/check-anti-tamper.ts`）**：修改 `.github/workflows/**`、`AGENTS.md`、`.agents/AGENTS.md`、`scripts/AGENTS.md`、`eslint.config.js`、`tsconfig*.json`、`playwright.config.ts`、`scripts/verify-*.ts`、`scripts/check-*.ts`、`scripts/sync-issue-checklist.ts` 时，PR 必须持有维护者添加的 `allow-gate-edit` 标签；`*.test.ts` 单测始终放行。
- **PR 描述门禁（`scripts/check-pr-body.ts`）**：禁止空描述、空 `## 变更摘要` 或残留模板占位符。
- **零信任 Agent 防护（`scripts/check-agent-guard.ts`）**：扫描 PR 新增 diff 与描述中的疑似凭证泄漏；带有 `external-request` 标签的 PR 无条件锁死受保护门禁路径（即使存在 `allow-gate-edit`）。
- **外部提及分级（`.github/workflows/agent-mention-guard.yml`）**：提及 `@androidpoeple-agent-bot` 时按 `author_association` 自动加 `agent-queue` + `maintainer-request` / `external-request` 标签。
- **严禁弱化门禁**：不要为了“跑绿”删除检查、扩大忽略名单、放宽校验阈值或跳过测试。

## 4. 内容与周报契约

- **普通文章**：`content/posts/<kebab-case-title>.md`，支持构建期 KaTeX（`$ ... $` 与 `$$ ... $$`），严禁写入 RSS 热点水文。
- **周报**：`content/posts/weekly-YYYY-Www.md`，TOML front matter（`+++`），必需 `title`、`date`、`draft = false`、`description`、`author = "安卓人"`，标签含 `周报`、`AI Generated`、`Step 5 Preview`（兼容历史 `GLM 5.3 Flash`），分类含 `周报`，正文 ≥ 500 字符且事实仅来自公开 GitHub 活动。
- **周报提示词红线**：调整风格只改 `prompts/weekly-report.md`，严禁破坏 `TITLE/DESCRIPTION/BODY/END_OF_REPORT` 解析标记；本周无公开活动时直接跳过，严禁编造。

## 5. 本地与 CI 质量命令

```bash
pnpm run check            # format:check + lint + typecheck + test + verify:content + verify:docs
pnpm run check:full       # check + build + verify:build（改主题/布局/Hugo 配置必跑）
pnpm run e2e              # Playwright 浏览器 E2E（改导航/搜索/主题/移动端/404 必跑）
pnpm run audit            # 生产依赖高危漏洞审计（内置 npmjs registry）
pnpm run smoke            # 线上冒烟巡检
```

- 新增纯函数、解析器、门禁规则必须同步补齐 `node:test` 单元测试。
- TypeScript 固定 `~6.0.3`（`typescript-eslint` 暂不支持 TS 7，勿盲升）。

## 6. 文档不变量同步矩阵（`verify:docs` 强制）

| 改动内容 | 必须同步更新 |
| --- | --- |
| 新增或删除 `.github/workflows/*.yml` | `docs/CI.md` 工作流清单 |
| 修改 `.ci-node-version` / `.node-version` / `.hugo-version` | `docs/CI.md` 版本基线表 |
| 新增或删除 `docs/*.md` | `docs/README.md` 文档索引，且非历史文档顶部必须含三项 AI 定位头 |
| 修改 `package.json` 脚本名或文档内 `pnpm run` 命令 | 所有活文档中的命令引用 |
| 变更核心架构或替换底层方案 | 先在 `docs/DECISIONS.md` 追加 ADR，再改实现 |
