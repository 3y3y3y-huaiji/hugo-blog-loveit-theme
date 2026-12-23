+++
title = "研究与论文"
date = 2026-12-23T20:30:00+08:00
draft = false
author = "安卓人"
description = "MingKai Su（安卓人）的学术身份、aiXiv 预印本、Zenodo Concept DOI 永久归档与核心形式化验证开源项目索引。"
summary = "五端学术互链（博客、GitHub、ORCID、aiXiv、Zenodo）与基于 aixiv.json 的论文清单。"
keywords = ["ORCID", "aiXiv", "Zenodo", "DOI", "Lean 4", "形式化验证", "论文"]
+++

本页汇集我的形式化验证与理论计算研究产出，打通 **博客 ↔ GitHub ↔ ORCID ↔ aiXiv ↔ Zenodo** 五端身份与制品索引。每篇论文均附带机器可核验源码与证明仓库链接；Zenodo 永久归档采用可追加版本的 **Concept DOI**。

## 五端权威入口

| 平台 | 链接与说明 |
| :--- | :--- |
| **ORCID** | [`0009-0008-2312-6913`](https://orcid.org/0009-0008-2312-6913)（作者权威身份与 Works 汇总） |
| **GitHub 个人主页** | [`3y3y3y-huaiji`](https://github.com/3y3y3y-huaiji)（开源项目与主页） |
| **研究总库（SSOT）** | [`androidpoeple-research-bot/aixiv-research`](https://github.com/androidpoeple-research-bot/aixiv-research)（Lean 4 证明、零浮点 Rust 验证器与 `aixiv.json` 清单） |
| **aiXiv 预印本平台** | [`aixiv.online`](https://aixiv.online/)（公开发布与版本记录） |
| **核心组织** | [`Qedium`](https://github.com/Qedium)（[`criticalthinking.de5.net`](https://criticalthinking.de5.net/)） · [`fermix-lang`](https://github.com/fermix-lang) |

## aiXiv 预印本与 Zenodo DOI 清单

{{< papers-index >}}

## 核心开源、方法论与许可归档（Zenodo Concept DOI）

| 项目 / 规范 | Zenodo Concept DOI |
| :--- | :--- |
| **Qedium**（浏览器原生 Lean 4.36.0 Wasm IDE 与 Init-only 非标准分析核心） | [`10.5281/zenodo.25445877`](https://doi.org/10.5281/zenodo.25445877) |
| **Fermix**（无生命周期标注、可形式化验证与零 Rust 自举系统语言） | [`10.5281/zenodo.25446058`](https://doi.org/10.5281/zenodo.25446058) |
| **Mahler 3/2**（有理数基轨道符号排除区间与 p-adic 障碍 Lean 4 形式化） | [`10.5281/zenodo.24491264`](https://doi.org/10.5281/zenodo.24491264) |
| **lean4-carmichael**（Carmichael 数与 561 的 Lean 4 形式化） | [`10.5281/zenodo.22683621`](https://doi.org/10.5281/zenodo.22683621) |
| **Tavern v5.0 & Three-Tier Formal Verification**（盲隔离对抗研究方法论） | [`10.5281/zenodo.25470295`](https://doi.org/10.5281/zenodo.25470295) |
| **Open Ladder Reciprocal Research License v2.0**（双语研究互惠许可与 TDM 套件） | [`10.5281/zenodo.25470287`](https://doi.org/10.5281/zenodo.25470287) |

> **自动同步说明**：`aixiv-research` 已启用每 30 分钟运行一次的 `publish-zenodo-queue.yml`，自动为 `listed: true` 的论文校验 PDF MD5 并铸造可追加版本的 Zenodo Concept DOI。本站 `data/papers.json` 与 `aixiv-research/papers/*/aixiv.json` 字段对齐；如需无人值守自动刷新，后续可单独走带 `allow-gate-edit` 标签的 PR 新增定时同步工作流。
