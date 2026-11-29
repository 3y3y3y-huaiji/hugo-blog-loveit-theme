# Security Policy · 安全政策

## Reporting a Vulnerability / 漏洞上报

请**勿**在公开的 GitHub Issues、Pull Requests 或文章评论中披露尚未修复的安全漏洞。

- **联系邮箱 / Contact**：<sumingkai1@outlook.com>
- **建议提供 / What to include**：受影响的页面或文件（如 `themes/LoveIt/` 主题脚本、`.github/workflows/` 工作流、Giscus 评论配置、`static/_headers` 安全响应头）、复现步骤、潜在影响与可行的缓解建议。

Please **do not** disclose unpatched vulnerabilities in public GitHub Issues, Pull Requests or post comments. Send a private report to <sumingkai1@outlook.com> with the affected path, reproduction steps and impact.

## Response SLA / 响应周期

- **确认收到 / Acknowledgement**：72 小时内确认邮件并建立沟通。
- **评估与修复 / Triage & Fix**：14 天内完成严重性评估并给出修复计划或临时缓解；高危问题优先修复，修复发布后协调公开致谢。

## Supported Versions / 受支持版本

| Scope / 范围 | Status / 状态 | Notes / 说明 |
| --- | --- | --- |
| `main` 分支与线上站点（`hugo-blog-loveit-theme.pages.dev`） | Supported / 受支持 | 持续接收安全修复与依赖更新 |
| 历史提交、已归档分支 / Older commits & archived branches | Unsupported / 不支持 | 请对照最新 `main` |
| `content/archive/` 历史自动文章 | Unsupported / 不支持 | 仅做归档展示，不承诺内容或链接的时效性 |

## Scope / 范围

本仓库主要处理以下安全面：

- 主题前端脚本与搜索索引（`themes/LoveIt/src/js/`、`layouts/`）；
- Cloudflare Pages 响应头与缓存策略（`static/_headers`）；
- GitHub Actions 工作流、凭据与发布链路（`.github/workflows/`）；
- Giscus 评论与第三方嵌入配置（`hugo.toml`）。

不涉及：上游 [LoveIt](https://github.com/dillonzq/LoveIt) 主题本身的漏洞（请向上游报告）、NVIDIA 模型后端、Cloudflare 平台自身故障。

## Secrets / 凭据

仓库不应包含任何真实密钥。若怀疑以下凭据泄漏，请立即在 GitHub Secrets 中轮换并私下联系：

- `NVIDIA_API_KEY` / `NVIDIA_API_KEY_2` / `NVIDIA_API_KEY_3`
- `GH_PAT`
- `WEEKLY_PR_TOKEN`
