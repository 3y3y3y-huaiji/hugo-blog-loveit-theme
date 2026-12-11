# 安卓人的技术周记

[English](README.en.md)

[![CI](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/actions/workflows/ci.yml/badge.svg)](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/actions/workflows/ci.yml)
[![Hosting](https://badgen.net/badge/Hosting/Cloudflare%20Pages/F38020)](https://pages.cloudflare.com/)
[![Code License](https://badgen.net/badge/Code/Apache--2.0%20%7C%20MulanPSL--2.0/green)](LICENSE)
[![Content License](https://badgen.net/badge/Content/CC%20BY%204.0/blue)](LICENSE-CONTENT)

基于 **Hugo + LoveIt** 构建的个人技术博客与周记，托管于 **Cloudflare Pages**，评论区接入本仓 **GitHub Discussions（Giscus）**，日常构建、周报与 Pages 巡检通过 GitHub Actions 自动化完成。

- **在线站点**：<https://blog.sumingkai.de5.net/>
- **评论与交流**：[GitHub Discussions](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/discussions)

## 本地开发

```bash
pnpm install
pnpm run build     # 编译主题 JS + Hugo 生成 public/
pnpm run check     # 格式、Lint、类型检查、单测、内容与文档校验
hugo server -D     # 本地预览
```

## 文档

- [文档索引](docs/README.md) · [CI / 工作流](docs/CI.md) · [Cloudflare Pages 部署](docs/cloudflare-deployment.md)
- [参与勘误](CONTRIBUTING.md) · [安全反馈](SECURITY.md)

## 许可协议

- **代码与脚本**：采用 [Apache-2.0](LICENSE) 与 [木兰宽松许可证 v2（MulanPSL-2.0）](LICENSE-MULAN) 双协议（任选其一）。
- **文章内容**：`content/` 下的原创文章采用 [CC BY 4.0](LICENSE-CONTENT) 协议。
