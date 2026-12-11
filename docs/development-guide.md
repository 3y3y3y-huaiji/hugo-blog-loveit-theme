**何时读我**：本地开发、运行门禁、撰写文章或排查 CI / 部署问题时读。
**单一事实来源**：命令只认 `package.json`；版本只认 `.ci-node-version` / `.node-version` / `.hugo-version`；工作流细节见 [CI 地图](CI.md)。
**维护边界**：本手册负责整体开发与运维；部署参数见 [Cloudflare Pages 部署](cloudflare-deployment.md)，多平台分发见 [多平台图文联动](multi-platform-publish.md)。

# 开发与运维手册

本手册记录本站的技术架构、本地开发规范、文章发布与 CI/CD 流程。

---

## 1. 技术栈概述

* **静态站点生成器：** Hugo Extended 0.172.0（由 `.hugo-version` 锁定）
* **主题：** Hextra v0.13.0（内置 FlexSearch 与构建期 KaTeX 数学公式预渲染）
* **工程脚本：** Node.js + TypeScript（`tsc` 编译到 `dist/`）
* **CI / 部署：** GitHub Actions（Node.js 26.13.1、pnpm 11.22.0）经 Wrangler 部署至 Cloudflare Pages
* **站点域名：** https://blog.sumingkai.de5.net/

---

## 2. 本地开发

### 2.1 环境要求

- 本机全局 Node.js 26.13.1（CI 使用 `.ci-node-version` 固定 26.13.1；Pages 配置保留 `.node-version` 的 `24`）
- 全局 pnpm 11.22.0
- Hugo Extended 0.172.0

```bash
pnpm install
hugo server -D
```

本地预览地址：http://localhost:1313

### 2.2 常用命令

| 指令 | 用途 |
|------|------|
| `pnpm run check` | 格式 + ESLint + 类型检查 + 单测 + 内容契约 + 文档门禁 |
| `pnpm run check:full` | check + Hugo 构建 + 产物契约 |
| `pnpm run lint` | ESLint（scripts + e2e） |
| `pnpm run typecheck` | scripts + e2e TypeScript 类型检查 |
| `pnpm run build:scripts` | tsc 编译 `scripts/*.ts` 到 `dist/` |
| `pnpm run verify:content` | 博文 front matter 与内容契约校验 |
| `pnpm run verify:docs` | 文档断链、幽灵命令、工作流登记、版本与索引同步 |
| `pnpm run test` | 门禁、内容、发布与运维脚本 `node:test` 单测 |
| `pnpm run publish:build` | 将指定博文编译为微信公众号 HTML 与知乎 Markdown |
| `pnpm run publish:wechat` | 将编译产物推送至微信公众号草稿箱 |
| `pnpm run build` | 执行 Hugo 生产构建（`hugo --gc --minify`） |
| `pnpm run smoke` | 线上冒烟（可用 `SITE_ORIGIN` 指定目标） |
| `pnpm run e2e:install` | 安装 Playwright Chromium（首次或版本更新后） |
| `pnpm run e2e` | 浏览器端到端检查（需先生成 `public/`） |
| `hugo server -D` | 本地预览（包含草稿） |

---

## 3. 写作与发布流程

### 3.1 普通文章

1. 从 `main` 创建 Feature 分支：`git checkout -b post/my-new-post`。
2. 在 `content/posts/` 新建 Markdown 文件，文件名使用 kebab-case；协同写稿参考 `prompts/blog-voice.md`。
3. 本地运行 `hugo server -D` 与 `pnpm run check` 检查排版、链接与内容契约。
4. 提交并推送分支，创建 Pull Request。
5. CI 通过并合并到 `main` 后，`.github/workflows/deploy-pages.yml` 自动构建并发布至 Cloudflare Pages。

> 人工/Agent 改动均禁止直推 `main`，必须走 PR 并等待维护者合并。

### 3.2 浏览器 E2E

`e2e/` 下是 Playwright 用例，覆盖首页、桌面导航、归档、关于、搜索、主题切换、移动端菜单和 404。CI 的 `Browser E2E` job 会先构建 `public/`，再启动 `scripts/serve-public.ts` 和 Chromium。

```bash
pnpm run e2e:install
pnpm run build
pnpm run e2e
```

---

## 4. CI 流水线设计

`.github/workflows/ci.yml` 包含七个任务：

1. **governance**：仅 PR 运行，执行防篡改、PR 描述规范与零信任凭证扫描
2. **static**：Prettier → ESLint → TypeScript 类型检查 → 文档门禁 `verify:docs`
3. **content**：内容契约 → 全部 `node:test` 单测
4. **build**：Hugo 0.172.0 构建 → 产物契约
5. **audit**：仅审计生产依赖的高危漏洞
6. **link-check**：Lychee 检查 `public/` 中的站内与站外链接
7. **e2e**：Playwright Chromium 浏览器端到端检查

另有 `deploy-pages.yml`、`codeql.yml`、`scorecard.yml`、`cloudflare-ops.yml` 与 `smoke.yml` 等工作流，详见 [CI / CD 工作流地图](CI.md)。

---

## 5. 常见故障排查

### 本地找不到 `hugo`

安装 Hugo Extended 0.172.0 并加入 PATH，或使用与 CI 相同的版本。

### Cloudflare Pages 构建或发布失败

参见 `docs/cloudflare-deployment.md` 的故障排查章节。
