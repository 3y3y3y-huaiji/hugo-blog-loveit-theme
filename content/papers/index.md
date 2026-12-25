+++
title = "研究与论文"
date = 2026-12-25T18:30:00+08:00
draft = false
author = "安卓人"
description = "苏铭楷（安卓人）的可验证研究账本：收录经 Lean 4 证明内核与零浮点精确 Rust 校验器核验的预印本、Zenodo Concept DOI 归档与源码入口。"
summary = "基于 Lean 4 证明内核、零浮点精确 Rust 校验器与 Zenodo Concept DOI 的预印本与开源归档索引。"
keywords = ["ORCID", "aiXiv", "Zenodo", "DOI", "Lean 4", "形式化验证", "论文"]
+++

这里收的是我用确定性工具验过的研究账本：能过 Lean 4 证明内核、零浮点精确 Rust 校验器，并归档到 Zenodo Concept DOI 的，才放进这张表。“Zero trust 算是我的老祖师爷”——能过编译器的才算数。说白了就是“蚂蚁撼大树”，把每一步推理和数值边界摊在明处，谁想复现，直接拉源码跑一遍。

{{< papers-index >}}

## 核心开源、方法论与许可归档

- **Qedium**（浏览器原生 Lean 4 Wasm IDE 与 Init-only 非标准分析核心）：[`10.5281/zenodo.25445877`](https://doi.org/10.5281/zenodo.25445877)
- **Fermix**（无生命周期标注、可形式化验证与自举系统语言）：[`10.5281/zenodo.25446058`](https://doi.org/10.5281/zenodo.25446058)
- **Mahler 3/2**（有理数基轨道符号排除区间与 p-adic 障碍 Lean 4 形式化）：[`10.5281/zenodo.24491264`](https://doi.org/10.5281/zenodo.24491264)
- **lean4-carmichael**（Carmichael 数与 561 的 Lean 4 形式化）：[`10.5281/zenodo.22683621`](https://doi.org/10.5281/zenodo.22683621)
- **Tavern v5.0 & Three-Tier Formal Verification**（盲隔离对抗研究方法论）：[`10.5281/zenodo.25470295`](https://doi.org/10.5281/zenodo.25470295)
- **Open Ladder Reciprocal Research License v2.0**（双语研究互惠许可与 TDM 套件）：[`10.5281/zenodo.25470287`](https://doi.org/10.5281/zenodo.25470287)

## 身份与代码入口

- ORCID：[`0009-0008-2312-6913`](https://orcid.org/0009-0008-2312-6913)
- GitHub：[`3y3y3y-huaiji`](https://github.com/3y3y3y-huaiji)
- 研究总库：[`androidpoeple-research-bot/aixiv-research`](https://github.com/androidpoeple-research-bot/aixiv-research)（Lean 4 证明、零浮点 Rust 校验器与 `aixiv.json` 清单）
- 预印本平台：[`aixiv.online`](https://aixiv.online/)
- 核心组织：[`Qedium`](https://github.com/Qedium)（[`criticalthinking.de5.net`](https://criticalthinking.de5.net/)） · [`fermix-lang`](https://github.com/fermix-lang)

如果你在某篇预印本里抓到了确定的反例或证明缺口，直接给 [`androidpoeple-research-bot/aixiv-research`](https://github.com/androidpoeple-research-bot/aixiv-research) 提 Issue 或 PR 就行。
