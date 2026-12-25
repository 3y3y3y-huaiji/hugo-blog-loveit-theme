+++
title = "关于"
date = 2026-12-25T18:15:00+08:00
draft = false
author = "安卓人"
description = "苏铭楷（安卓人 / 3y3y3y-huaiji）的个人工作台：数学、物理、系统工程与多智能体实验，以及用真实工具链检验结论的记录。"
summary = "苏铭楷（安卓人）的个人工作台，记录用编译器、证明内核和硬件实测推进数学、物理与系统工程实验的过程。"
keywords = ["安卓人", "苏铭楷", "个人博客", "Lean 4", "Fermix", "系统工程", "AI"]
+++

我是苏铭楷，网名**安卓人**（`3y3y3y-huaiji`），ORCID 为 [0009-0008-2312-6913](https://orcid.org/0009-0008-2312-6913)。按行业标签来算，我“既不是专业工程师，也不是专业数学家”，只是一个习惯把想法拉到真实工具链上跑一遍的独立构建者。

这里是一个公开的工作台，放着我在数学、物理、系统工程和多智能体协作上的实验记录、阶段性结论，以及跑通或跑翻的验证过程。

## 我怎么想问题

Zero trust 算是我的老祖师爷。比起头衔、叙事或者听起来圆润的推理，我更信编译器、证明内核、硬件计时和能复现的测试脚本。结论只要站得住，就应该经得起确定性工具的拆解。

我的抽象高度关联生活物理直觉，对过于悬空的符号推演并不擅长。遇到一个机制，我通常先想它在 CPU、分配器、内存布局或现实激励里到底怎么运转，等物理画面清楚了，再把它翻译成公式、类型或代码。

我对大模型的判断很简单：“AI 是函数，人类是状态机。”它适合在局部上下文里做高频生成，却容易丢掉跨模块的全局不变量。所以我在研究和工程里更喜欢搭对抗式的多智能体流程，“让 AI 自己进去吵架”，再把最终裁决交给确定性校验。靠着公开模型、公开算力和严格的验证门禁，以“蚂蚁撼大树”的方式去碰一碰前沿数学、物理和系统问题，对我来说本身就是纯粹的好奇心驱动。

## 目前在折腾什么

- **[Qedium](https://github.com/Qedium)**：围绕 Lean 4 / Mathlib 形式化、浏览器端 Wasm64 工具链（[Lean Init IDE](https://criticalthinking.de5.net/)）以及形式数学与计算物理预印本的独立开源组织。
- **[Fermix Lang](https://github.com/fermix-lang)**：面向人机协作的系统编程语言与能力微内核实验，追求零未定义行为、免 `'a` 生命周期标注、显式 `using(...)` 能力隔离，并输出干净的 ISO C23。
- **研究与论文**：站内 [研究与论文](/papers/) 汇总了阶段性产出，配套归档与工具链见 [aixiv-research](https://github.com/androidpoeple-research-bot/aixiv-research)、[aiXiv](https://aixiv.online/) 与 ORCID [0009-0008-2312-6913](https://orcid.org/0009-0008-2312-6913)。
- **多智能体与零信任工作流**：对抗式多智能体评审协议（Tavern v5）、确定性 CI/CD 验证门禁，以及自动化的代码与研究审计流程。

代码和证明之外，我也常顺手琢磨认识论、制度设计和激励机制这类问题。

## 这个站点

站点基于 [Hugo Extended](https://gohugo.io/) 与 [Hextra](https://imfing.github.io/hextra/) 构建，数学公式在构建期由 KaTeX 渲染，经 GitHub Actions 完成格式化、lint、类型检查、单元测试与内容/构建契约检查后部署至 Cloudflare Pages。仓库代码采用 `Apache-2.0 OR MulanPSL-2.0` 双协议开源，原创文章采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。

## 联系与源码

- GitHub：[3y3y3y-huaiji](https://github.com/3y3y3y-huaiji)
- 博客源码：[3y3y3y-huaiji.github.io](https://github.com/3y3y3y-huaiji/3y3y3y-huaiji.github.io)
- ORCID：[0009-0008-2312-6913](https://orcid.org/0009-0008-2312-6913)
- 邮箱：`sumingkai1@outlook.com`

如果文章里有推导漏洞、数据偏差或代码反例，欢迎直接发邮件或到仓库提 Issue 指出。
