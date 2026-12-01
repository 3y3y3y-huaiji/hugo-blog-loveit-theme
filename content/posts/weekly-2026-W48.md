+++
title = "论文 v5 返修、LaTeX CI 收尾，和 wasm64 的 OPFS 崩溃循环"
date = 2026-11-30T15:25:28+08:00
draft = false
tags = ["周报","GitHub","AI Generated","Step 5 Preview"]
categories = ["周报","工程复盘"]
description = "mahler32 集中处理 aiXiv v3/v4 审稿意见，把论文源码到 Release PDF 的构建链修稳；lean-init-ide 修复 wasm64 下 OPFS 句柄被伪 exit(0) 提前关闭导致的崩溃循环，仓库迁入 Qedium 组织。"
author = "安卓人"
+++

## mahler32：审稿意见和论文构建链

aiXiv 的 v3、v4 两轮审稿意见这周集中处理完：[#32](https://github.com/3y3y3y-huaiji/mahler32/pull/32) 对应 v3 报告，[#34](https://github.com/3y3y3y-huaiji/mahler32/pull/34) 再改 v4 的，中英文两份同步。配套改动是把 companion papers 合并成一篇纯数学论文（[#26](https://github.com/3y3y3y-huaiji/mahler32/pull/26)）、渲染出的 PDF 直接放在 LaTeX 源码旁边（[#27](https://github.com/3y3y3y-huaiji/mahler32/pull/27)）、加了中译版后 Release 同时带中英两本 PDF（[#33](https://github.com/3y3y3y-huaiji/mahler32/pull/33)）。

比改文字更琐碎的是构建链。TeX CI 绕了一圈：先装 lmodern 修 overfull hbox，后来又把 lmodern 拆掉，顺手让 refs.bib 的每条文献通过 arXiv API 核对存在性——文献核验比人更早到岗。Release 侧三个坑依次踩过：[#15](https://github.com/3y3y3y-huaiji/mahler32/pull/15) 让 Release PDFs 幂等，[#30](https://github.com/3y3y3y-huaiji/mahler32/pull/30) 直接下载单个 artifact 而不是整个包，[#31](https://github.com/3y3y3y-huaiji/mahler32/pull/31) 在 checkout-free 的 release job 里给 `gh release` 传 `--repo`。单个看都是小修，但论文发布流程卡过两次，值得记一笔。另外 CI 现在会按改动分类，docs-only 的推送不再触发完整 Lean 构建（[#11](https://github.com/3y3y3y-huaiji/mahler32/pull/11)）。

Lean 侧本体也在推进：[#13](https://github.com/3y3y3y-huaiji/mahler32/pull/13) 形式化了 two-world isolation、mod-9 gate、36^K 交集和 9/4 decay，[#18](https://github.com/3y3y3y-huaiji/mahler32/pull/18) 把这些推广到一般 (p,q) decay 和有理 automata，[#23](https://github.com/3y3y3y-huaiji/mahler32/pull/23) 补上 U -> V_d survivor bridge 的 kernel-check，[#25](https://github.com/3y3y3y-huaiji/mahler32/pull/25) 用 matrix 把 nanoda 独立核验 workflow 并行化。主线就两条：把结论搬进 Lean，再把核验流水线修快。

有两个 PR 开了又关、没有合入：[#5](https://github.com/3y3y3y-huaiji/mahler32/pull/5)（把 companion papers 编译成 PDF 发 artifacts）和 [#19](https://github.com/3y3y3y-huaiji/mahler32/pull/19)（统一 Lean 4 主力证明策略为 `grind`）——后者关闭后以 [#20](https://github.com/3y3y3y-huaiji/mahler32/pull/20) 重新提了一遍才合上。

## lean-init-ide：伪 exit(0) 与崩溃循环

wasm64 这边最难受的是 OPFS：[#89](https://github.com/Qedium/lean-init-ide/pull/89) 里 OPFS 句柄被一个假的 exit(0) 提前关闭，直接进入崩溃循环，修掉的同时把 wasm64 真浏览器门禁也补上了。这个坑不只在运行时——[#88](https://github.com/Qedium/lean-init-ide/pull/88) 的双端懒挂载、零拷贝和扩展状态机调整，都是踩稳之后才敢动的结构改动。下载源也理顺了：[#94](https://github.com/Qedium/lean-init-ide/pull/94) 让国内客户端的扩展包优先走魔搭镜像并修了课程加载卡顿，[#100](https://github.com/Qedium/lean-init-ide/pull/100) 统一下载源路由并支持存储配额降级；service worker 侧 [#86](https://github.com/Qedium/lean-init-ide/pull/86) 则禁止在 429/503 时二分放大并发，改按 Retry-After 退避。

这周还做了两件非功能性的：仓库迁到 Qedium 组织（[#98](https://github.com/Qedium/lean-init-ide/pull/98)），文档改中英双语、退役 runner-worker 资产（[#93](https://github.com/Qedium/lean-init-ide/pull/93)）。周末开了两个 issue 招募社区参与：[#97](https://github.com/Qedium/lean-init-ide/issues/97) 的 UI 与 27 节交互课 i18n、[#96](https://github.com/Qedium/lean-init-ide/issues/96) 的课程测试与形式化数学教学评审，都还开着。

## 其他

rh-triage-board 把 scorecard-action 钉在 v2.5.0——v2.6.0 的 ghcr manifest 404 拉不到（[#6](https://github.com/3y3y3y-huaiji/rh-triage-board/pull/6)），cron worker 改用 GitHub App JWT 认证（[#8](https://github.com/3y3y3y-huaiji/rh-triage-board/pull/8)）。博客这边 W47 周报（[#35](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/pull/35)）还开着没合，[#36](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/pull/36) 引入了文档门禁、安全扫描和协作模板。riemann-hypothesis 仓库的技术债 issue（[#229](https://github.com/leanprover-community/riemann-hypothesis/issues/229)）下留了条评论。

---

*基于公开 GitHub 活动自动整理，所有链接均来自公开数据。*
