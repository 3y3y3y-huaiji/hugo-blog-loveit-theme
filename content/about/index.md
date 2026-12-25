+++
title = "关于"
date = 2026-12-25T18:15:00+08:00
draft = false
author = "安卓人"
description = "苏铭楷（安卓人 / 3y3y3y-huaiji）的个人工作台：数学、物理、系统工程与多智能体实验，以及用真实工具链检验结论的记录。"
summary = "苏铭楷（安卓人）的个人工作台，记录用编译器、证明内核和硬件实测推进数学、物理与系统工程实验的过程。"
keywords = ["安卓人", "苏铭楷", "个人博客", "Lean 4", "Fermix", "系统工程", "AI"]
images = ["images/og-about.png"]
+++

我是苏铭楷，网名**安卓人**（`3y3y3y-huaiji`），ORCID 是 [0009-0008-2312-6913](https://orcid.org/0009-0008-2312-6913)。我既不是科班工程师，也不是职业数学家，平时就是喜欢把想法拉到编译器、证明内核和真机里跑一遍，看看它到底站不站得住。

这里算我的公开工作台，数学、物理、系统工程和 AI 实验都往这儿放，跑通的和跑翻的都留着。

## 我怎么干活

Zero trust 算是我的老祖师爷。口头论证听个乐，能过编译器的才算数。我不太擅长纯在纸面上空推符号，遇到新机制通常先想明白它在 CPU、分配器、内存布局或现实激励里到底怎么动，画面清楚了再写公式和代码。

用大模型也一样。AI 是无状态函数，人类才是跨时间扛状态的状态机；与其让一个模型顺着我的话一路点头，我更喜欢搭对抗流程，让几个 AI 自己进去吵架，最后把裁决交给测试和反例。现在模型和算力都够便宜，我想试试靠它们外加确定性校验，自己能摸到多深的问题——说到底就是手痒、好奇。

## 最近在折腾什么

- **[Qedium](https://github.com/Qedium)**：围绕 Lean 4 / Mathlib 形式化、浏览器端 Wasm64 工具链（[Lean Init IDE](https://criticalthinking.de5.net/)）以及形式数学与计算物理预印本的独立开源组织。
- **[Fermix Lang](https://github.com/fermix-lang)**：面向人机协作的系统编程语言与能力微内核实验，目标零未定义行为、免写 `'a` 生命周期标注、用显式 `using(...)` 做能力隔离，并输出干净的 ISO C23。
- **研究与论文**：站内 [研究与论文](/papers/) 汇总了阶段性产出，配套归档与工具链见 [aixiv-research](https://github.com/androidpoeple-research-bot/aixiv-research)、[aiXiv](https://aixiv.online/) 与 ORCID [0009-0008-2312-6913](https://orcid.org/0009-0008-2312-6913)。
- **Tavern v5**：对抗式多智能体评审协议、确定性 CI/CD 验证门禁，以及自动化的代码与研究审计流程。

写完代码和证明，闲下来也爱琢磨一个制度为什么会被人钻空子——说到底还是同一件事：规则写成什么样，激励就会往哪边跑。

## 这个站点

站点基于 [Hugo Extended](https://gohugo.io/) 与 [Hextra](https://imfing.github.io/hextra/) 构建，数学公式在构建期由 KaTeX 渲染，经 GitHub Actions 跑完格式化、lint、类型检查、单元测试、工作流静态审计（`actionlint` / `zizmor`）与构建契约后自动部署至 Cloudflare Pages。仓库代码采用 `Apache-2.0 OR MulanPSL-2.0` 双协议开源，原创文章采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。

## 联系与源码

- GitHub：[3y3y3y-huaiji](https://github.com/3y3y3y-huaiji)
- 博客源码：[3y3y3y-huaiji.github.io](https://github.com/3y3y3y-huaiji/3y3y3y-huaiji.github.io)
- ORCID：[0009-0008-2312-6913](https://orcid.org/0009-0008-2312-6913)
- 邮箱：`sumingkai1@outlook.com`

如果文章里有推导漏洞、数据偏差或代码反例，欢迎直接发邮件或到仓库提 Issue 指出。
