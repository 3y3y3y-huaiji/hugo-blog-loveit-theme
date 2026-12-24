+++
title = "关于"
date = 2026-12-11T19:00:00+08:00
draft = false
author = "安卓人"
description = "安卓人的个人技术站：聚焦形式化验证、系统工程与受控实证分析。"
summary = "站点定位、内容规范、技术栈与联系方式。"
keywords = ["安卓人", "个人博客", "Lean 4", "系统工程", "编译器", "实证评估"]
+++

**安卓人**的个人技术站点，用于归档形式化验证、系统工程、编译器与工具链相关的实证分析与工程笔记。

## 主题范围

| 领域 | 关注切入点 |
| :--- | :--- |
| **形式化验证与数学工具链** | Lean 4、Mathlib4、浏览器端 Wasm64 / OPFS 构建管线与证明工程化 |
| **编译器与底层系统** | C++ / Rust / Zig 语义模型与 LLVM / GCC 后端优化、SIMD 向量化、内存序与硬件微架构 |
| **软件工程与工具链治理** | 包管理器与依赖图健全性、软件供应链默认防御、CI/CD 零信任门禁与自动化校验 |

## 文章规范

本站正式技术文章遵循**受控实证与形式化建模**范式：

- **显式建模**：涉及架构权衡或技术选型时，给出可检验的代价函数、约束条件与结论翻转边界，避免脱离前提的定性断言。
- **一手可复现数据**：性能、存储与编译器代码生成结论均附带硬件/内核/工具链版本基线、重复试验统计（中位数与 IQR）以及机器可读的 JSON 制品清单（Artifact Manifest）。
- **明确有效性威胁**：显式披露内部、外部、构念与结论四类有效性威胁及数据边界。

## 站点架构与许可

- **构建与渲染**：[Hugo Extended](https://gohugo.io/) + [Hextra](https://imfing.github.io/hextra/)，启用 Goldmark `passthrough` 与构建期 KaTeX 数学公式渲染。
- **校验与部署**：GitHub 托管源码，经 GitHub Actions 执行格式、ESLint、TypeScript 类型检查、单元测试、内容契约与产物校验后自动部署至 Cloudflare Pages。
- **开源许可**：站点仓库代码采用 `Apache-2.0 OR MulanPSL-2.0` 双许可；原创文章默认采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。

## 学术与开源档案

- **ORCID**：[0009-0008-2312-6913](https://orcid.org/0009-0008-2312-6913)
- **论文与 DOI 索引**：本站 [研究与论文](/papers/) · [aixiv-research 总库](https://github.com/androidpoeple-research-bot/aixiv-research) · [aiXiv 平台](https://aixiv.online/)
- **核心开源组织**：[Qedium](https://github.com/Qedium)（[Lean Init IDE](https://criticalthinking.de5.net/)） · [fermix-lang](https://github.com/fermix-lang)

## 联系方式

- GitHub：[3y3y3y-huaiji](https://github.com/3y3y3y-huaiji)
- 博客仓库：[3y3y3y-huaiji.github.io](https://github.com/3y3y3y-huaiji/3y3y3y-huaiji.github.io)
- 邮箱：`sumingkai1@outlook.com`
