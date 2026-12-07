+++
title = "Mathlib 按需加载、8 GiB 天花板与 NNG4 的真核门禁"
date = 2026-12-07T15:21:00+08:00
draft = false
tags = ["周报","GitHub","AI Generated","Step 5 Preview"]
categories = ["周报","工程复盘"]
description = "Mathlib 按需加载落地 wasm64 浏览器 IDE：R2/ModelScope 发布链路、内存护栏与 8 GiB 天花板，卡点在 chunk 局部性；NNG4 与新游戏靠 Lean 4.36 真核门禁兜底，四个 PR 落实架构瘦身。"
author = "安卓人"
+++

## 把 Mathlib 搬进浏览器

Mathlib 全量前置下载不现实，这周把它改成按需加载。IDE 侧三刀：[#168](https://github.com/Qedium/lean-init-ide/pull/168) 加按需加载器、内存护栏和 CI E2E；[#169](https://github.com/Qedium/lean-init-ide/pull/169) 激活 mathlib-full manifest，文档和 UI 一起改，再加一道 doc-drift 门禁，免得代码和文档各说一套；[#170](https://github.com/Qedium/lean-init-ide/pull/170) 把桌面端 wasm64 内存天花板抬到 8 GiB——加载器一次能吃下多大的 chunk，天花板说了算。wasm 侧跟着对齐：[lean4-wasm #31](https://github.com/Qedium/lean4-wasm/pull/31) 手动把 Mathlib 构建产物发到 R2，[#32](https://github.com/Qedium/lean4-wasm/pull/32) 接 ModelScope 镜像，[#21](https://github.com/Qedium/lean4-wasm/pull/21) 做 on-demand 规划和运行时调优，[#33](https://github.com/Qedium/lean4-wasm/pull/33) 把 Emscripten 的 MAXIMUM_MEMORY 也抬到 8 GiB。两端不同步，就会变成一边按 8 GiB 规划、一边分配不出来。

还没解决的留在 issue 里：[lean4-wasm #34](https://github.com/Qedium/lean4-wasm/issues/34) 指出常用战术和核心模块的 chunk 局部性不足，按需加载反而放大了下载量。

## NNG4：移植容易，真核难

NNG 的移植从 [#122](https://github.com/Qedium/lean-init-ide/pull/122) 上线，之后一路在长：分步防呆、lemma 清单和撤销/重置（[#124](https://github.com/Qedium/lean-init-ide/pull/124)）、HPow prelude 修复和三栏时间线（[#125](https://github.com/Qedium/lean-init-ide/pull/125)）、1:1 搬迁（[#131](https://github.com/Qedium/lean-init-ide/pull/131)）、pill 清单/步骤 tab/1-2-3 大厅/plain Goal/自动补全（[#153](https://github.com/Qedium/lean-init-ide/pull/153)），再到三栏布局下的输入框锚定（[#165](https://github.com/Qedium/lean-init-ide/pull/165)）和宽屏适配（[#167](https://github.com/Qedium/lean-init-ide/pull/167)）。

难的不是搬，是「关卡里的证明是不是真 Lean」。prelude 宏坏了，79 关全躺，[#136](https://github.com/Qedium/lean-init-ide/pull/136) 借 Lean 4.36 真核 CI 门禁重修；漏翻的 317 处中文字段（[#137](https://github.com/Qedium/lean-init-ide/issues/137)）由 [#138](https://github.com/Qedium/lean-init-ide/pull/138) 补齐，防偷懒的 .zh 检查也由此转成正式门禁。本想一步到位上「全量真核门禁」的 draft（[#135](https://github.com/Qedium/lean-init-ide/pull/135)）当天就关了，最后落地的是 #136/#138 这种小门禁。同一套做法搬到新游戏：[#141](https://github.com/Qedium/lean-init-ide/pull/141) 加集合论 24 关、逻辑 18 关纯 Init 关卡，[#142](https://github.com/Qedium/lean-init-ide/pull/142) 统一多游戏证明引擎、大厅与成就。课程侧没那么顺：[BATCH-03] 的 [#143](https://github.com/Qedium/lean-init-ide/pull/143) 开了四天，12-06 关掉没合，对应的 issue [#128](https://github.com/Qedium/lean-init-ide/issues/128) 还开着。

## 性能、实验与没合的账

启动优化按批推进：B1/B3/B4（[#118](https://github.com/Qedium/lean-init-ide/pull/118)）、B0/B2/B5/B7（[#119](https://github.com/Qedium/lean-init-ide/pull/119) [#120](https://github.com/Qedium/lean-init-ide/pull/120)）；OPFS 懒读按 64 MiB 分片（[#114](https://github.com/Qedium/lean-init-ide/pull/114)），A/B 性能门禁固化进 CI（[#115](https://github.com/Qedium/lean-init-ide/pull/115) [#121](https://github.com/Qedium/lean-init-ide/pull/121)）。lean4-wasm 侧给 #eval 上堆帧蹦床，不让 C++ 栈跟着涨（[#13](https://github.com/Qedium/lean4-wasm/pull/13)），锁死 wasm-llvm（[#22](https://github.com/Qedium/lean4-wasm/pull/22)），并干掉「4 分钟全历史 clone 拖出 20 分钟 wasm64 构建」（[#30](https://github.com/Qedium/lean4-wasm/pull/30)）。两个 OPFS 预取实验（[#112](https://github.com/Qedium/lean-init-ide/pull/112) [#113](https://github.com/Qedium/lean-init-ide/pull/113)）都是 draft，开完即关；线程池调优（[#15](https://github.com/Qedium/lean4-wasm/pull/15)）12-06 关掉没合。没想明白的没进主干，进了 CI 的都是量得出来的数。

## 收口杂务

[#140](https://github.com/Qedium/lean-init-ide/issues/140) 的四刀瘦身 12-02 立项，12-06 拆成四个 PR、一小时内全部合掉：[#147](https://github.com/Qedium/lean-init-ide/pull/147) E2E 拆分、[#148](https://github.com/Qedium/lean-init-ide/pull/148) patch-lsp 拆解、[#149](https://github.com/Qedium/lean-init-ide/pull/149) i18n 分域、[#150](https://github.com/Qedium/lean-init-ide/pull/150) 抽出 InteractiveProofShell；issue 本身还开着。同一天集中清对外开放的杂务：pre-Show-HN QA 阻塞（[#164](https://github.com/Qedium/lean-init-ide/pull/164)）、Browser Agent QA playbook 和对外友好的反篡改门禁（[#162](https://github.com/Qedium/lean-init-ide/pull/162) [lean4-wasm #29](https://github.com/Qedium/lean4-wasm/pull/29)）、双语 PR 模板推到 org 级（[#158](https://github.com/Qedium/lean-init-ide/pull/158) [.github #20](https://github.com/Qedium/.github/pull/20)）。赞助链路同样在动：Ko-fi webhook 走 Cloudflare Worker 中继（[.github #8](https://github.com/Qedium/.github/pull/8)），爱发电渠道另开一条（[.github #3](https://github.com/Qedium/.github/pull/3)）。个人 fork 同步了 8 个 commit，博客侧合了上一期周报（[#42](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/pull/42)）。

本周开了 87 个 PR、合了 82 个，没合的那 5 个（#135、#112、#113、#143、lean4-wasm #15）集中在两个实验和一个课程批次上。接下来先啃 #34 的 chunk 局部性，以及还开着的 [#160](https://github.com/Qedium/lean-init-ide/issues/160)（Goal 翻译器扩到新游戏）和 [#161](https://github.com/Qedium/lean-init-ide/issues/161)（playground 假设 diff）。

---

*基于公开 GitHub 活动自动整理，所有链接均来自公开数据。*
