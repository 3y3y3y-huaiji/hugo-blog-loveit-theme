**何时读我**：第一次查技术文档、不确定某个主题写在哪份文件时先读这里。
**单一事实来源**：站点地址只认 `hugo.toml` 的 `baseURL`；版本只认 `.ci-node-version` / `.node-version` / `.hugo-version`；周报范围只认 `config/weekly-report.json`。
**维护边界**：本页只做索引与阅读顺序，不复制细节；新增或删除 `docs/*.md` 时必须同步本页，`pnpm run verify:docs` 会强制校验。

简体中文（技术文档目前以中文为主，README 提供中英双语）

# 文档索引

博客文档按「先解决什么问题」组织，避免在 README、运维笔记和架构记录之间来回找。

## 按任务查

| 文档 | 读它来解决什么 |
| --- | --- |
| [开发与运维手册](development-guide.md) | 技术栈、本地开发、周报链路、CI 流水线与故障排查 |
| [CI / CD 工作流地图](CI.md) | 每个 GitHub Actions 工作流的触发、权限、Secrets 与 required checks |
| [架构决策记录（ADR）](DECISIONS.md) | 为什么这样设计，以及哪些方案禁止回退 |
| [Cloudflare Pages 部署](cloudflare-deployment.md) | 构建配置、域名、响应头、自动部署与排障 |
| [多平台图文联动](multi-platform-publish.md) | 个人博客一键编译与分发至微信公众号、知乎专栏 |
| [周报自动生成配置](weekly-report-setup.md) | 写作模型、采集范围、Secrets、定时与本地测试 |
| [TypeScript 重构与静态分析](ts-refactoring-guide.md) | ESLint / tsc 的脚本与 E2E 编译及静态分析方式 |

## 历史快照

这些文档记录当时的计划与状态，保留作追溯，不作为当前操作的依据：

| 文档 | 说明 |
| --- | --- |
| [项目状态](项目状态.md) | 某一时点的功能与部署状态摘要 |
| [待办清单](待办清单.md) | 历史任务清单与完成情况（当前总待办已迁移至 GitHub Roadmap Issue） |
| [需求文档](需求文档.md) | 早期需求与验收标准 |

## 其他入口

- 项目介绍与快速上手：[中文 README](../README.md) / [English README](../README.en.md)
- 参与流程（分支、提交、门禁、红线）：[CONTRIBUTING](../CONTRIBUTING.md)（[English](../CONTRIBUTING.en.md)）
- 漏洞上报与支持范围：[SECURITY](../SECURITY.md)
- AI Agent 根目录宪章（SSOT）：[AGENTS.md](../AGENTS.md)（`scripts/` 子规范见 [scripts/AGENTS.md](../scripts/AGENTS.md)）

## 当前基线

- 站点：<https://blog.sumingkai.de5.net/>，经 `.github/workflows/deploy-pages.yml`（GitHub Actions + Wrangler）构建并部署至 Cloudflare Pages，构建命令 `hugo --gc --minify`。
- 版本：CI Node 26.13.1、Pages Node 24、Hugo Extended 0.172.0（构建期 KaTeX）；分别以 `.ci-node-version`、`.node-version`、`.hugo-version` 为准。
- 周报：每周一 08:00（北京时间）采集公开 GitHub 活动，OpenCode + Step 5 Preview 写作，校验后创建 PR，人工合并后部署。
