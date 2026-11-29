# 贡献指南

> 本页管「怎么参与」。Agent 的硬约束、单一事实来源与已知陷阱见 [.agents/AGENTS.md](.agents/AGENTS.md)；
> 本地命令与架构见 [开发与运维手册](docs/development-guide.md)；工作流与 Secrets 见 [CI / CD 工作流地图](docs/CI.md)。

简体中文 | [English](CONTRIBUTING.en.md)

## 先选一条路

| 想做的事 | 去哪 |
| --- | --- |
| 报告站点 Bug、搜索/主题/移动端异常 | [Issues](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/issues) 选「站点问题」模板 |
| 指出文章错字、事实错误、代码或链接失效 | [Issues](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/issues) 选「内容勘误」模板 |
| 提功能建议、排版或体验改进 | [Issues](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/issues) 选「功能建议」模板 |
| 改代码、改主题、补文档 | 从最新 `main` 拉分支提 PR，流程见下 |
| 上报安全漏洞 | 不要开公开 Issue，按 [SECURITY.md](SECURITY.md) 私下联系 |

## 本地开发

需要 **Node 24+**，包管理只允许 `pnpm`（`pnpm-lock.yaml` 是唯一锁文件，`npm` / `yarn` 会污染它）。
本地预览还需要 Hugo Extended 0.169.0。

```bash
pnpm install
pnpm run build:theme   # 主题 TS → themes/LoveIt/assets/js/theme.js
hugo server -D         # http://localhost:1313
```

## 测试与门禁

本地不要硬跑全套；推送分支提 PR 后由 CI 统一验证。需要快速确认时按改动范围跑：

| 命令 | 用来确认什么 |
| --- | --- |
| `pnpm run format:check` | Prettier 格式（Markdown 由 `.prettierignore` 排除） |
| `pnpm run lint` | ESLint：主题与自动化脚本 |
| `pnpm run typecheck` | 主题、scripts、e2e 三份 TypeScript 配置 |
| `pnpm run test` | 编译 scripts 后跑全部 `node:test` 单测 |
| `pnpm run verify:content` | 周报与归档文章的 front matter / 标签 / 正文契约 |
| `pnpm run verify:docs` | 文档断链、幽灵命令、工作流登记、版本与索引同步 |
| `pnpm run check` | 上述格式、Lint、类型、单测、内容契约与文档门禁 |

改了导航、搜索、主题切换、移动端菜单或 404 时，再跑浏览器 E2E：

```bash
pnpm run e2e:install   # 首次安装 Chromium
pnpm run build
pnpm run e2e
```

改了主题、布局或 `hugo.toml` 时，跑完整构建门禁（需要 Hugo 0.169.0）：

```bash
pnpm run check:full
```

## 提 PR

1. **从最新 `main` 拉干净分支**，一件改动一个 PR。分支名建议 `fix/…`、`feat/…`、`docs/…`。
2. **提交信息**：`<type>(<scope>): 一句话结论`，例如 `fix(search): 中文关键词不再漏召回`。
3. **不要直接 push `main`**，也不要在未被授权时代为合并 PR。
4. **填完 PR 模板**：变更摘要、关联 Issue、验证方式、红线自查。
5. **等 CI 全绿**再请人 review；纯文档改动也会跑 `verify:docs`。

## 内容规范

### 周报

- 文件：`content/posts/weekly-YYYY-Www.md`，由 `weekly-report.yml` 生成，不手工新建。
- 必须包含 `title`、`date`、`draft = false`、`description`、`author`；标签含 `周报`、`AI Generated`、`Step 5 Preview`；分类含 `周报`。
- 正文 ≥ 500 字符，事实只来自 `activity.json`，引用真实公开 commit / PR 链接。
- 改语气与结构只改 `prompts/weekly-report.md`，不要改 `TITLE/DESCRIPTION/BODY/END_OF_REPORT` 标记。

### 普通文章

- 文件：`content/posts/<kebab-case-title>.md`，Front Matter 使用 TOML（`+++`）。
- 支持 KaTeX inline `$ ... $` 与 display `$$ ... $$`。
- 不要在 `content/posts/` 写 RSS 热点水文；历史自动文章只在 `content/archive/`。

### 归档

- `content/archive/ai-generated-*` 不改名、不改正文、不批量清理历史警告。

## 平台红线速查

改到下面任何一项，请在 PR 描述里说明影响与回退方式（完整清单见 [.agents/AGENTS.md](.agents/AGENTS.md)）：

- 站点地址只认 `hugo.toml` 的 `baseURL`，不要在模板或文章里硬编码其他域名。
- CI Node 版本只认 `.ci-node-version`，Pages Node 版本只认 `.node-version`，两者不能合并。
- 周报输出标记不能改，否则 `generate-weekly-report.ts` 无法解析。
- 归档文章不批量改写；历史契约问题只告警，不为了“变绿”降低校验强度。
- 不要把 `NVIDIA_API_KEY`、`GH_PAT`、`WEEKLY_PR_TOKEN` 写进仓库或文章。
- 改了主题源码必须重新执行 `pnpm run build:theme` 并提交 `theme.js`。

## 安全与隐私

发现安全问题不要开公开 Issue，按 [SECURITY.md](SECURITY.md) 的渠道私下报告。

## 行为准则

讨论对事不对人：可以尖锐地批评方案，不要攻击提交者。反复灌水、贴广告或刻意消耗维护者时间的账号会被静音。
