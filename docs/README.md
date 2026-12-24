# 文档索引

博客文档按「先解决什么问题」组织，避免在 README、运维笔记和架构记录之间来回找。

## 按任务查

| 文档 | 读它来解决什么 |
| --- | --- |
| [开发与运维手册](development-guide.md) | 技术栈、本地开发、文章发布、CI 流水线与故障排查 |
| [CI / CD 工作流地图](CI.md) | 每个 GitHub Actions 工作流的触发、权限、Secrets 与 required checks |
| [架构决策记录（ADR）](DECISIONS.md) | 为什么这样设计，以及哪些方案禁止回退 |
| [Cloudflare Pages 部署](cloudflare-deployment.md) | 构建配置、域名、响应头、自动部署与排障 |

## 其他入口

- 项目介绍与快速上手：[中文 README](../README.md) / [English README](../README.en.md)
- 参与流程（分支、提交、门禁、红线）：[CONTRIBUTING](../CONTRIBUTING.md)（[English](../CONTRIBUTING.en.md)）
- 漏洞上报与支持范围：[SECURITY](../SECURITY.md)
- AI Agent 根目录宪章（SSOT）：[AGENTS.md](../AGENTS.md)
- 个人博客写作风格与去人机味约束：[prompts/blog-voice.md](../prompts/blog-voice.md)

## 当前基线

- 站点：<https://blog.sumingkai.de5.net/>，经 `.github/workflows/deploy-pages.yml`（GitHub Actions + Wrangler）构建并部署至 Cloudflare Pages，构建命令 `hugo --gc --minify`。
- 版本：CI 与部署 Node 26.13.1（`.ci-node-version`）、Hugo Extended 0.172.0（`.hugo-version`，构建期 KaTeX）。
- 写作：直接对话协同写作或手工撰写博文（遵循 `prompts/blog-voice.md`），经 PR 通过 CI 门禁并合并后自动部署。
