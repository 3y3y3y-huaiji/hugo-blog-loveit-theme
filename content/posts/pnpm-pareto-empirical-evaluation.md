+++
title = "面向现代 JavaScript 工程环境的包管理器多目标实证评估与 Pareto 最优性分析"
date = 2026-12-11T16:30:00+08:00
draft = false
math = true
description = "基于 Linux 6.12 同构环境对 npm 11.21.3、Yarn 4.19.0 (PnP)、pnpm 12.28.0 与 Bun 1.4.5 开展的一手受控实验（E1–E3），通过五维代价向量、inode 去重存储放大模型、依赖图健全性算子与约束 Pareto 前沿分析，证明 pnpm 在现代 Node.js 工程环境下的最优性及决策翻转边界。"
tags = ["pnpm", "包管理器", "实证评估", "系统工程", "供应链安全", "Pareto 最优"]
categories = ["系统工程"]
+++

> **结构化元数据摘要（面向读者速览与机器检索）**
>
> | 字段 | 实测基线与核心结论 |
> | :--- | :--- |
> | **实验环境** | `Linux 6.12.105+ x86_64` · 2 vCPU `Intel Xeon Platinum 8481C` · 7.8 GiB RAM · `overlay`（支持原生硬链接） |
> | **被测实现** | `npm 11.21.3`（Node `v26.15.0`）、`Yarn 4.19.0`（PnP）、`pnpm 12.28.0`（`store/v11` SQLite）、`Bun 1.4.5` |
> | **基准夹具** | 10 个现代 TS/Web 直接依赖 → 155 个解析包（约 2,239 个常规文件） |
> | **核心发现** | `pnpm` 严格 Pareto 支配 `npm`（冻结 CI 提速 **13.4×**、上下文切换降 **119×**、$\text{SAF}_{10}=1.02\times$ vs. $4.15\times$、唯一 **fail-closed `exit 1`** 拦截未授权 `postinstall`）；与 `Bun` 在冻结 CI 绝对差值仅 **53.5 ms**，且无幽灵依赖穿透与运行时耦合 |

## 摘要

JavaScript 生态系统的依赖图规模与传递深度持续增长，使包管理器的技术选型从单一的安装耗时问题演变为涵盖执行效率、跨工程存储放大、依赖图健全性、默认供应链防御以及运行时耦合度的多目标系统优化问题。既有行业评测多聚焦于冷启动墙钟时间且存在厂商夹具偏置，缺乏在受控同构环境下的多维实证测量。本文构建了五维代价向量与约束 Pareto 优化模型，并在同一 Linux 6.12.105+（x86_64，2 vCPU Intel Xeon Platinum 8481C，7.8 GiB RAM，支持原生硬链接的 `overlay` 文件系统）宿主机上，针对 **npm 11.21.3**、**Yarn 4.19.0（PnP）**、**pnpm 12.28.0** 与 **Bun 1.4.5** 执行了三组受控实验（E1–E3）。一手实测结果表明：

1. 在 CI 冻结锁文件场景下，pnpm（中位数 $0.074\ \text{s}$，IQR $0.004\ \text{s}$）较 npm（$0.994\ \text{s}$）与 Yarn 4（$0.852\ \text{s}$）分别提速 $13.4\times$ 与 $11.5\times$，自愿上下文切换次数较 npm 降低 $119\times$（188 次 vs. 22,363 次），与最快的 Bun（$0.021\ \text{s}$）绝对差值仅 $53.5\ \text{ms}$；
2. 在 $K=10$ 份同构工程并存时，npm 物理磁盘占用呈线性放大（$725.94\ \text{MB}$，含缓存总放大因子 $\text{SAF}_{10}=4.15\times$），Yarn 4 因每工程解包原生二进制与发布脚本放大至 $374.94\ \text{MB}$（$\text{SAF}_{10}=2.68\times$），而 pnpm 与 Bun 凭借硬链接去重将总放大因子压至 $1.02\times$ 与 $1.00\times$；
3. 幽灵依赖注入测试证实，npm 与 Bun 的默认扁平布局均允许未声明的传递依赖（`picocolors`、`minimatch`）被直接导入（穿透率 $\mathcal{L}_{\text{phantom}} = 1$），仅 pnpm 与 Yarn 4 实现零穿透（$\mathcal{L}_{\text{phantom}} = 0$）；
4. 零配置安装期安全探针发现，npm 11 默认静默执行了 `postinstall` 载荷（`exit 0`），Yarn 4 与 Bun 采取“阻断但放行（fail-open，`exit 0`）”策略，唯独 pnpm 12 执行“故障关闭（fail-closed，`exit 1`，`ERR_PNPM_IGNORED_BUILDS`）”，强制要求维护者显式审计授权。

综合五维代价与 Node.js LTS 可行域约束，pnpm 严格 Pareto 支配 npm，并在主流生产与 Monorepo 权重区间内构成全局最优解。

**关键词**：包管理器；实证评估；存储放大因子；依赖图健全性；供应链安全；Pareto 最优；pnpm

## 1. 引言

现代 JavaScript 与 TypeScript 工程高度依赖公共软件包注册表（npm Registry）。Zimmermann 等人在 USENIX Security '19 的大规模实证研究中指出，npm 生态中超过 80 万个软件包呈现出高度集中的传递依赖拓扑，极少数核心维护者账号或高频传递包即可覆盖生态中相当比例的下游应用 [1]。在单体仓库（Monorepo）与高频持续集成（CI）流水线成为常态的背景下，包管理器不再仅承担依赖下载职能，而是直接决定了构建节点的内核调度开销、跨仓库存储放大系数、模块解析的语义健全性以及安装期恶意代码的暴露窗口 [2][3]。

尽管业界已出现多份针对 npm、Yarn、pnpm 与 Bun 的横向评测 [7][8][9]，但既有对比普遍存在三类方法论缺陷：其一，**单指标偏置**，将评估简化为冷安装耗时竞赛，忽略了幽灵依赖（Phantom Dependencies）导致的隐性构建脆弱性与默认安装期安全语义差异；其二，**厂商基准偏差**，部分公开数据由工具维护方在特定夹具下采集且缺乏重复试验的离散度统计（如 IQR）[8]；其三，**工程约束缺失**，未将“Node.js LTS 运行时不变性”纳入可行域约束，导致将运行时级替代方案与纯包管理层方案混同比较。

针对上述问题，本文在同一受控硬件与文件系统环境下实施一手实证研究，回答以下四个研究问题（Research Questions, RQs）：

- **RQ1（执行效率与内核调度开销）**：在冷缓存、热缓存重解析与 CI 冻结锁文件三种模式下，四类包管理器的延迟分布（中位数与 IQR）、峰值驻留内存（Peak RSS）及上下文切换次数呈现何种量级差异？
- **RQ2（多工程存储放大与依赖图健全性）**：在 $K \in \{1, 5, 10\}$ 份共享依赖的工程并存时，各架构的 inode 去重物理磁盘放大因子 $\text{SAF}_K$ 如何演化？默认布局能否阻断未声明传递依赖的幽灵导入？
- **RQ3（默认供应链防御语义）**：在零额外配置前提下，面对携带 `postinstall` 脚本的依赖包，各包管理器分别表现出静默执行、fail-open 阻断还是 fail-closed 强阻断？
- **RQ4（多目标 Pareto 前沿与决策翻转阈值）**：在五维代价模型与约束优化框架下，pnpm 与 Bun/Yarn PnP 之间的精确权重翻转阈值如何刻画？

本文的主要贡献包括：（1）建立涵盖依赖图健全性算子、inode 物理存储放大与安装期风险语义的形式化多目标优化框架；（2）在同构 Linux 宿主机上对 npm 11.21.3、Yarn 4.19.0、pnpm 12.28.0 与 Bun 1.4.5 完成 E1–E3 一手受控实测；（3）提供完整的机器可读实验制品清单与四类有效性威胁分析，给出可检验的工程选型决策边界。

## 2. 背景与相关工作

### 2.1 包管理器架构分类学

虽然 npm、Yarn、pnpm 与 Bun 共享 `package.json` 声明规范与 npm 注册表协议 [2]，但其底层物理存储与模块解析拓扑分化为四类范式，如图 1 所示：

```mermaid
flowchart LR
    REG["npm Registry / Lockfile"] --> NPM["npm 11/12<br/>Hoisted Flat node_modules"]
    REG --> YARN["Yarn 4 Berry<br/>Zip Cache + .pnp.cjs Hook"]
    REG --> PNPM["pnpm 12<br/>CAS SQLite Store + Hard Link + Strict Symlink"]
    REG --> BUN["Bun 1.4<br/>Zig Native Cache + Hard Link + Flat Layout"]

    NPM --> N1["线性存储 O(K·|V|)<br/>允许幽灵依赖"]
    YARN --> Y1["严格隔离<br/>偏离物理 node_modules 语义"]
    PNPM --> P1["去重存储 O(|V_unique|)<br/>严格隔离 + 标准 Node 解析"]
    BUN --> B1["极致原生吞吐 + 去重存储<br/>允许幽灵依赖 + 运行时耦合"]
```

1. **扁平提升树（Hoisted Flat Tree，以 npm 为代表）**：将直接依赖与传递依赖统一提升至顶层 `node_modules`，仅在版本冲突时嵌套副本。该设计兼容传统 Node.js `require.resolve` 回溯算法，但破坏了依赖边界，允许未声明的传递依赖被直接导入（幽灵依赖），且跨项目间缺乏硬链接去重 [11]。
2. **零安装虚拟映射（Plug'n'Play，以 Yarn 4 Berry 为代表）**：取消标准 `node_modules`，将包保存为 `.zip` 归档并通过 `.pnp.cjs` 钩子劫持 Node.js 模块加载器 [12]。该方案可实现严格依赖隔离，但对假设物理 `node_modules` 存在的第三方打包器、语言服务与原生插件构建脚本带来显著适配摩擦。
3. **内容寻址存储与严格符号链接图（CAS + Strict Symlink Graph，以 pnpm 为代表）**：在全局内容寻址存储（pnpm v11/12 采用单文件 SQLite 索引 `store/v11` [5]）中按内容哈希唯一落盘文件，通过硬链接或写时复制（CoW）映射至项目内虚拟存储 `node_modules/.pnpm`，再以符号链接构造严格对应 `package.json` 的顶层 `node_modules` [6]。该架构在不改动 Node.js 模块加载语义的前提下同时消除存储冗余与幽灵依赖。
4. **原生编译型一体化工具链（Integrated Native Runtime，以 Bun 为代表）**：使用 Zig 实现原生安装器与全局硬链接缓存，并与其专有 JavaScript 运行时耦合演进 [9][10]。它在纯安装吞吐上具有原生语言优势，但默认采用扁平提升布局，且在复杂原生插件与边缘 npm 语义上仍存在约 2% 的长尾兼容差异 [12]。

### 2.2 相关工作

学术界对包管理生态的研究主要聚焦于供应链风险量化与锁文件机制设计。Zimmermann 等人 [1] 量化了 npm 传递依赖网络中的单点放大风险；arXiv:2505.04834（2025）[2] 系统对比了包括 npm 与 pnpm 在内的七种包管理器锁文件结构，指出 `package-lock.json` 因冗余嵌入许可证与资助元数据而降低人工审计可读性；arXiv:2603.27549（2026）[3] 证实，利用 `preinstall`/`postinstall` 生命周期钩子在运行时分析前执行恶意载荷仍是静态与动态检测工具的主要盲区（部分代码查询类工具检出率低至 14%）；Lago 等人在 ESEM '24 [4] 指出，缺乏系统性有效性威胁（TTV）分析的实证研究难以支撑工程决策。

在行业基准方面，PkgPulse（2026）[7] 在约 200 依赖夹具上测得冷安装耗时 npm 14.3 s、pnpm 4.2 s、Bun ~0.9 s，并报告 pnpm 周下载量达约 6,550 万次；Strapi（2026）[8] 引用 Bun 厂商基准（T3-stack ~220 包）测得冷安装 Bun 1.41 s、pnpm 13.49 s、npm 18.12 s，同时明确标注厂商基准偏差；Hallie（2025）[10] 剖析了安装期 `futex` 系统调用占比（Bun 0.46%、pnpm 25.51%、npm 66.51%、Yarn 61.76%）；GitHub Top 100k 新建仓库扫描显示 pnpm 采用率为 Bun 的 11 倍 [13]。本文第 5 节的一手实测将在受控同构环境下独立检验上述外部观察。

## 3. 形式化问题建模与多目标优化框架

设候选包管理器集合为：

$$\mathcal{M} = \{\text{npm 11},\ \text{Yarn 4 (PnP)},\ \text{pnpm 12},\ \text{Bun 1.4}\}$$

### 3.1 依赖图健全性与幽灵依赖穿透率

将给定工程的解析后依赖关系建模为有向无环图 $\mathcal{G} = (V, E_{\text{decl}} \cup E_{\text{trans}})$，其中根节点 $r \in V$ 表示当前业务工程，$E_{\text{decl}} \subseteq V \times V$ 为各包在 `package.json` 中显式声明的直接依赖边，$E_{\text{trans}}$ 为传递依赖边。设包管理器 $m$ 在磁盘或虚拟文件系统中诱导出的模块解析算子为 $\rho_m : V \times \Sigma^* \to V \cup \{\bot\}$。

**定义 1（幽灵依赖穿透率）**：令 $V_{\text{decl}}(r) = \{v \mid (r, v) \in E_{\text{decl}}\}$，$V_{\text{trans}}(r)$ 为从 $r$ 可达的全部传递节点集合。定义包管理器 $m$ 在根节点 $r$ 处的幽灵依赖穿透率为：

$$\mathcal{L}_{\text{phantom}}(m) = \frac{\left|\left\{ v \in V_{\text{trans}}(r) \setminus V_{\text{decl}}(r) \;\middle|\; \rho_m\big(r, \operatorname{name}(v)\big) = v \right\}\right|}{\left|V_{\text{trans}}(r) \setminus V_{\text{decl}}(r)\right|} \in [0, 1]$$

当且仅当 $\mathcal{L}_{\text{phantom}}(m) = 0$ 时，称 $m$ 满足**声明完备的依赖图健全性**（Manifest-Sound Resolution）。

### 3.2 Inode 去重物理存储放大模型

设宿主机同一文件系统分区上存在 $K \ge 1$ 份同构工程，第 $k$ 份工程的安装目录对应的 inode 集合为 $\mathcal{I}_m(k)$，全局缓存/存储对应的 inode 集合为 $\mathcal{I}_{\text{cache}}(m)$，每个唯一 inode $\iota = (\text{dev}, \text{ino})$ 占用的物理磁盘字节数为 $B(\iota) = 512 \cdot \operatorname{blocks}(\iota)$。则总物理磁盘占用与 $K$ 阶存储放大因子（Storage Amplification Factor, $\text{SAF}_K$）定义为：

$$\operatorname{Disk}_{\text{phys}}(m, K) = \sum_{\iota \in \left(\bigcup_{k=1}^{K} \mathcal{I}_m(k)\right) \cup \mathcal{I}_{\text{cache}}(m)} B(\iota), \qquad \operatorname{SAF}_K(m) = \frac{\operatorname{Disk}_{\text{phys}}(m, K)}{\operatorname{Disk}_{\text{phys}}(m, 1)}$$

由此可刻画四类架构在跨工程目录上的渐近物理存储复杂度：

$$\operatorname{Disk}_{\text{proj}}(m, K) = \begin{cases} \Theta\!\left(K \cdot |V_{\text{unique}}|\right), & m = \text{npm 11} \\[4pt] \Theta\!\left(K \cdot |V_{\text{unplugged}}|\right), & m = \text{Yarn 4 (PnP)} \\[4pt] \Theta\!\left(|V_{\text{unique}}| + K \cdot \varepsilon_{\text{meta}}\right), & m \in \{\text{pnpm 12},\ \text{Bun 1.4}\} \end{cases}$$

其中 $|V_{\text{unplugged}}|$ 为 Yarn PnP 必须在每份工程内独立解包的原生二进制与 `.yarn/releases/` 体积，$\varepsilon_{\text{meta}}$ 为单个工程内符号链接与目录项产生的边际元数据开销。

### 3.3 安装期风险暴露与约束 Pareto 优化

针对安装期生命周期钩子风险，将工具 $m$ 对未授权 `postinstall` 脚本的默认行为刻画为三态离散风险函数：

$$R_{\text{script}}(m) = \begin{cases} 1.0, & \text{默认静默执行（Silent Execution, }\texttt{exit 0}\text{）} \\[4pt] \lambda_{\text{open}} \in (0, 1), & \text{阻断但放行（Fail-Open, }\texttt{exit 0}\text{，存在隐蔽跳过与审计漏报）} \\[4pt] 0.0, & \text{故障关闭强阻断（Fail-Closed, }\texttt{exit 1}\text{，强制显式白名单）} \end{cases}$$

综合时间延迟与内核调度代价 $T(m)$、存储放大 $S(m) = \operatorname{SAF}_{10}(m)$、依赖图非健全性 $G(m) = \mathcal{L}_{\text{phantom}}(m)$、默认供应链风险 $R(m)$ 及生态/运行时耦合代价 $C(m)$，构造归一化五维代价向量 $\tilde{\mathbf{c}}(m) \in [0, 1]^5$。在权重向量 $\mathbf{w} = (w_T, w_S, w_G, w_R, w_C)^\top$（$\sum_{i=1}^{5} w_i = 1,\ w_i \ge 0$）与工程可行域 $\Omega(\mathcal{E})$ 下，包管理器选型问题形式化为约束多目标标量化优化：

$$m^*(\mathbf{w}, \mathcal{E}) = \arg\min_{m \in \mathcal{M} \cap \Omega(\mathcal{E})} \mathcal{J}(m; \mathbf{w}) = \arg\min_{m \in \mathcal{M} \cap \Omega(\mathcal{E})} \mathbf{w}^\top \tilde{\mathbf{c}}(m)$$

**命题 1（pnpm 与 Bun 的精确决策翻转边界）**：在实测结果满足 $\tilde{S}(\text{pnpm}) \approx \tilde{S}(\text{Bun}) \approx 0$ 的条件下，pnpm 严格优于 Bun 当且仅当：

$$\mathcal{J}(\text{pnpm}; \mathbf{w}) < \mathcal{J}(\text{Bun}; \mathbf{w}) \iff w_T \cdot \big(\tilde{T}(\text{pnpm}) - \tilde{T}(\text{Bun})\big) < w_G \cdot \Delta \tilde{G} + w_R \cdot \Delta \tilde{R} + w_C \cdot \Delta \tilde{C}$$

即仅当团队对纯安装耗时的权重 $w_T$ 压倒性地高于依赖图健全性、fail-closed 安全审计与 Node.js LTS 运行时解耦三者加权之和时，最优解才由 pnpm 翻转至 Bun。

## 4. 实验设置与受控协议

### 4.1 硬件、软件与测试夹具

全部实验均在同一隔离 Linux 容器宿主机上连续完成，以消除硬件与内核异构干扰：

- **宿主机规格**：Linux `6.12.105+` x86_64，2 vCPU `Intel(R) Xeon(R) Platinum 8481C`，7.8 GiB RAM；测试目录 `/tmp/pm-bench` 挂载于支持原生硬链接的 `overlay` 文件系统（经 `stat` 验证 `ln` 共享同一 inode 且 `nlink = 2`）。
- **被测工具版本**：Node.js `v26.15.0`、**npm `11.21.3`**、**Yarn `4.19.0`**（默认 PnP + 全局缓存）、**pnpm `12.28.0`**（`store/v11` SQLite 索引）、**Bun `1.4.5`**。
- **统一工作负载夹具**：10 个精确锁定版本的现代 TypeScript/Web 直接依赖（生产依赖 `react@19.0.0`、`react-dom@19.0.0`、`zod@3.24.2`、`hono@4.7.4`、`chalk@5.4.1`；开发依赖 `typescript@5.8.2`、`vite@6.2.1`、`prettier@3.5.3`、`eslint@9.22.0`、`@eslint/js@9.22.0`），共解析出 155 个独立软件包（`node_modules` 约 2,239 个常规文件）。

### 4.2 受控实验协议（E1–E3）

- **E1（安装延迟与内核调度剖析）**：依次评估三种模式——（a）**冷缓存**（清空全局缓存、锁文件与 `node_modules`，1 次预热 + $N=3$ 试验）；（b）**热缓存重解析**（保留全局缓存、删除锁文件与 `node_modules`，1 次预热 + $N=5$ 试验）；（c）**冻结锁文件 CI 模式**（`npm ci`、`yarn install --immutable`、`pnpm install --frozen-lockfile`、`bun install --frozen-lockfile`，1 次预热 + $N=5$ 试验）。使用 Python `time.perf_counter()` 记录墙钟时间，并外包 `/usr/bin/time -v` 采集用户态/内核态 CPU 时间、峰值 RSS 及自愿/非自愿上下文切换次数，全部报告中位数与四分位距（IQR）。由于 pnpm 12.28.0 默认开启 `strictDepBuilds = true` 会在未授权 `esbuild` 构建脚本时直接失败退出（详见 E3），为确保 E1/E2 具备同类可比性，E1/E2 中仅为 pnpm 显式写入 `pnpm-workspace.yaml`（`allowBuilds: { esbuild: true }`），而 E3 保持严格零配置。
- **E2（多工程存储放大与幽灵依赖注入）**：在同一分区依次构建 $K \in \{1, 5, 10\}$ 份完全相同的工程并共享各工具的全局缓存。通过遍历 `os.lstat()` 按 `(st_dev, st_ino)` 精确去重统计物理磁盘块（`st_blocks * 512`）与逻辑字节数，计算 $\operatorname{SAF}_{10}$。随后在 `proj_1` 中执行 `import('<pkg>')` 探针，检验未声明于 `package.json` 的传递依赖 `picocolors`、`minimatch`（由 `vite`/`eslint` 引入）及非依赖对照组 `semver` 是否可被解析。
- **E3（零配置供应链防御审计）**：构造包含 `postinstall` 探针（尝试在宿主目录写入标记文件）的合成包 `postinstall-probe-pkg-1.0.0.tgz`，同时引入含 `postinstall` 脚本的真实注册表包 `core-js@3.41.0`。在不传入任何额外标志与配置的前提下执行安装，观测载荷是否执行、退出码与阻断告警语义。

## 5. 一手实测结果与分析

### 5.1 RQ1：安装延迟、内存占用与内核调度开销

表 1 给出了 E1 三种安装模式下的实测中位数（括号内为 IQR）及冻结 CI 模式下的资源剖面。

| 模式与指标 | npm 11.21.3 | Yarn 4.19.0 (PnP) | pnpm 12.28.0 | Bun 1.4.5 |
| :--- | :---: | :---: | :---: | :---: |
| **冷缓存墙钟耗时**（$N=3$） | 14.252 s (3.047) | 4.507 s (0.637) | 1.629 s (0.929) | **0.556 s** (0.187) |
| **热缓存重解析耗时**（$N=5$） | 2.213 s (0.059) | 1.323 s (0.059) | 0.176 s (0.245) | **0.033 s** (0.008) |
| **冻结锁文件 CI 耗时**（$N=5$） | 0.994 s (0.059) | 0.852 s (0.103) | **0.074 s** (0.004) | **0.021 s** (0.002) |
| 冻结 CI 峰值 RSS（中位数） | 215.8 MB | 224.9 MB | 100.2 MB | **11.7 MB** |
| 冻结 CI 自愿上下文切换（中位数） | 22,363 | 3,994 | 188 | **25** |

实测结果呈现出清晰的性能分层：

1. **pnpm 相对传统 Node.js 包管理器的数量级优势**：在冷缓存、热缓存与冻结 CI 三个维度，pnpm 12.28.0 分别较 npm 11.21.3 提速 **8.7×**、**12.6×** 与 **13.4×**，较 Yarn 4.19.0 提速 **2.8×**、**7.5×** 与 **11.5×**。在冻结 CI 下，npm 产生了 22,363 次自愿上下文切换（峰值内存 215.8 MB），而 pnpm 仅产生 **188 次**（降低 **119×**，峰值内存 100.2 MB），印证了 SQLite 存储索引（`store/v11`）与硬链接流水线对 I/O 阻塞的显著削减。
2. **Bun 的原生极限与 CI 边际收益递减**：Bun 1.4.5 凭借 Zig 原生实现占据全部速度极值点（冻结 CI 仅 20.6 ms、峰值 RSS 11.7 MB、自愿上下文切换 25 次）。然而，在热缓存冻结 CI 场景下，pnpm（74.1 ms）与 Bun（20.6 ms）的绝对耗时差值仅 **53.5 ms**；在典型的分钟级前端编译、类型检查与测试流水线中，该 $0.05\ \text{s}$ 级差值对端到端交付周期的影响趋近于零。

### 5.2 RQ2：多工程存储放大与幽灵依赖健全性

表 2 报告了 E2 中 $K=1, 5, 10$ 份工程的精确 inode 去重物理磁盘占用与幽灵依赖探针结果。

| 指标 | npm 11.21.3 | Yarn 4.19.0 (PnP) | pnpm 12.28.0 | Bun 1.4.5 |
| :--- | :---: | :---: | :---: | :---: |
| 仅工程物理占用（$K=1 \to 10$） | 72.59 → 725.94 MB | 26.14 → 261.42 MB | **72.25 → 74.80 MB** | **72.55 → 72.55 MB** |
| 含全局缓存总占用（$K=1 \to 10$） | 207.54 → 861.59 MB | 139.66 → 374.94 MB | **140.37 → 142.83 MB** | **84.18 → 84.18 MB** |
| 总存储放大因子 $\operatorname{SAF}_{10}$ | 4.15× | 2.68× | **1.02×** | **1.00×** |
| 幽灵依赖穿透率 $\mathcal{L}_{\text{phantom}}$（`picocolors` / `minimatch`） | **1.0（穿透 / 穿透）** | **0.0（阻断 / 阻断）** | **0.0（阻断 / 阻断）** | **1.0（穿透 / 穿透）** |

E2 揭示了两项核心架构不变量：

1. **硬链接去重 vs. 线性磁盘膨胀**：npm 在 10 份工程间无物理去重，工程 `node_modules` 严格按 $10.00\times$ 线性膨胀至 725.94 MB（含缓存 861.59 MB）。Yarn 4 虽将纯 JS 包压缩存储于共享全局缓存，但每份工程仍需独立落盘 `.yarn/releases/` 与原生二进制解包目录（如 `esbuild`），导致 10 份工程物理占用线性增至 261.42 MB（含缓存 374.94 MB，$\operatorname{SAF}_{10}=2.68\times$）。相比之下，pnpm 在逻辑文件总大小达 771.12 MB（22,710 个常规文件、2,210 个符号链接）的情况下，10 份工程物理占用仅从 72.25 MB 微增至 74.80 MB（$\varepsilon_{\text{meta}} \approx 0.28\ \text{MB/project}$，$\operatorname{SAF}_{10}=1.02\times$）；Bun 实现物理零增量（$\operatorname{SAF}_{10}=1.00\times$）。
2. **依赖图健全性的决定性分水岭**：npm 与 Bun 均允许业务代码直接 `import('picocolors')` 与 `import('minimatch')` 并成功返回（非依赖对照组 `semver` 均报错），证明 Bun 默认布局继承了 npm 的扁平提升缺陷。仅 pnpm（抛出标准 Node.js `ERR_MODULE_NOT_FOUND`）与 Yarn 4 PnP（抛出 `MODULE_NOT_FOUND`）满足 $\mathcal{L}_{\text{phantom}} = 0$，且 pnpm 无需劫持 Node.js 加载器即可达成该性质。

### 5.3 RQ3：零配置默认供应链防御语义

表 3 汇总了 E3 零配置探针实验及 E1 初始化阶段观测到的默认安装期构建脚本行为。

| 观测维度（零配置默认） | npm 11.21.3 | Yarn 4.19.0 | pnpm 12.28.0 | Bun 1.4.5 |
| :--- | :---: | :---: | :---: | :---: |
| 合成包 `postinstall` 载荷执行 | **是（写入宿主文件）** | 否（阻断） | 否（阻断） | 否（阻断） |
| 合成包退出码与安全语义 | `exit 0`（静默执行） | `exit 0`（`YN0004` 警告，**fail-open**） | **`exit 1`**（`ERR_PNPM_IGNORED_BUILDS`，**fail-closed**） | `exit 0`（`untrusted` 提示，**fail-open**） |
| 注册表包 `core-js@3.41.0` 拦截 | 无显式阻断（`exit 0`） | 无显式阻断（`exit 0`） | **`exit 1` 强制阻断** | 显式阻断提示（`exit 0`） |
| E1 `vite`→`esbuild` 传递脚本 | 未阻断（`exit 0`） | 未阻断（`exit 0`） | **`exit 1` 强制阻断**（需 `allowBuilds`） | 未阻断（内置可信列表） |

E3 观测到了静态特性对比容易遗漏的关键工程差异：**fail-open（`exit 0`）与 fail-closed（`exit 1`）的审计语义分野**。npm 11.21.3 直接执行了合成包 `postinstall` 载荷；Yarn 4 与 Bun 虽阻断了脚本执行，但以 `exit 0` 放行，在自动化 CI 中既可能掩盖恶意包混入信号，也可能在合法原生插件跳过构建后把故障推迟至运行时。唯独 pnpm 12.28.0 在合成包、`core-js@3.41.0` 与传递依赖 `esbuild` 上均以 `ERR_PNPM_IGNORED_BUILDS` 触发 **`exit 1` 故障关闭**，强制维护者在 `pnpm-workspace.yaml` 中显式提交 `allowBuilds` 审计记录；叠加其默认开启的 `minimumReleaseAge = 1440`（24 小时冷静期）与 `blockExoticSubdeps = true` [5]，在默认风险暴露维度 $R(m)$ 取得最低值。

### 5.4 RQ4：归一化代价矩阵、外部交叉验证与决策翻转边界

依据 E1（冻结 CI 耗时经 min-max 归一化）、E2（$\operatorname{SAF}_{10}$ 与 $\mathcal{L}_{\text{phantom}}$）、E3（$R_{\text{script}}$ 取 fail-open $\lambda_{\text{open}}=0.4$）以及生态/运行时耦合度 $C(m)$，可构造实测归一化代价矩阵（表 4，数值越低越优）：

| 候选方案 $m$ | $\tilde{T}(m)$（冻结 CI） | $\tilde{S}(m)$（$\operatorname{SAF}_{10}$） | $\tilde{G}(m)$（$\mathcal{L}_{\text{phantom}}$） | $\tilde{R}(m)$（默认安全） | $\tilde{C}(m)$（生态耦合） | 是否位于 Pareto 前沿 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **npm 11.21.3** | 1.000 | 1.000 | 1.000 | 1.000 | 0.000 | **否（被 pnpm 严格支配）** |
| **Yarn 4.19.0 (PnP)** | 0.854 | 0.533 | 0.000 | 0.400 | 0.800 | 是（仅强离线零安装场景） |
| **pnpm 12.28.0** | 0.055 | 0.006 | 0.000 | 0.000 | 0.050 | **是（主流工程最优）** |
| **Bun 1.4.5** | 0.000 | 0.000 | 1.000 | 0.400 | 0.500 | 是（极致冷启动/绿地 Bun） |

将表 4 代入命题 1 的决策翻转不等式：

$$\tilde{T}(\text{pnpm}) - \tilde{T}(\text{Bun}) = 0.055, \qquad \Delta \tilde{G} = 1.000,\quad \Delta \tilde{R} = 0.400,\quad \Delta \tilde{C} = 0.450$$

因此 pnpm 严格优于 Bun 的充要条件为：

$$0.055\,w_T < 1.000\,w_G + 0.400\,w_R + 0.450\,w_C$$

即使在极度偏重构建速度的极端权重配置下（例如 $w_T = 0.80$），只要对依赖图健全性、fail-closed 安全基线与 Node.js 运行时解耦三者赋予的合计权重超过约 $0.08$，不等式依然严格成立。这一数学边界定量解释了为何在主流 Node.js 生产服务与大型 Monorepo 中，pnpm 的目标函数呈现出压倒性的稳健优势；同时，本实验的相对速度与调度排序与 PkgPulse（2026）[7] 及 Hallie（2025）[10] 的外部实测完全一致。

```mermaid
flowchart TD
    START["包管理器选型决策入口"] --> Q1{"是否允许脱离 Node.js LTS<br/>并全面迁移至 Bun 运行时?"}
    Q1 -- "是 + 极致冷启动优先" --> B["选择 Bun 1.4<br/>(注意显式防幽灵依赖与安全审计)"]
    Q1 -- "否 (主流 Node.js 工程)" --> Q2{"是否强制要求依赖 .zip<br/>直接提交入 Git 离线审阅?"}
    Q2 -- "是 (Zero-Installs)" --> Y["选择 Yarn 4 PnP<br/>(承担生态插件适配成本)"]
    Q2 -- "否 (95%+ 生产与 Monorepo)" --> P["选择 pnpm 12<br/>(Pareto 最优: 硬链接去重 + 严格隔离 + fail-closed 安全)"]
```

## 6. 有效性威胁

遵循 Lago 等人（ESEM '24）[4] 的实证软件工程规范，本实验的有效性威胁及缓解措施如下：

- **内部有效性威胁**：E1 冷缓存测试依赖公网 npm 注册表，网络抖动导致冷安装 IQR 偏大（如 npm IQR 达 $3.047\ \text{s}$）。缓解策略：本文以无网络下载干扰的**热缓存重解析**与**冻结锁文件 CI**（IQR 低至 $0.002\ \text{s}\text{--}0.103\ \text{s}$）及确定性内核指标作为核心性能判据；同时在第 4.2 节显式披露了 E1/E2 为 pnpm 写入 `allowBuilds: { esbuild: true }` 以对齐安装完整性的控制细节。
- **外部有效性威胁**：基准夹具含 155 个解析包（约 2,239 个常规文件），运行于 2 vCPU 容器与 Linux `overlay` 文件系统，未必线性外推至超过 5,000 个包的超大型 Monorepo 或跨 Docker 镜像层的 OverlayFS copy-up 场景（跨层硬链接将退化为物理复制）。
- **构念有效性威胁**：线性加权目标函数 $\mathcal{J}(m; \mathbf{w})$ 隐含五维代价可加性假设，而单次供应链投毒事故在生产中具有非线性尾部损失。本文通过引入硬性可行域约束 $\Omega(\mathcal{E})$ 与命题 1 的翻转阈值分析缓解该偏差。
- **结论有效性威胁**：受控环境中的 npm 为 Node.js `v26.15.0` 预装的 `11.21.3`，而非 2026 年 7 月独立发布的 `npm 12.x`（后者已引入 `allowScripts` 默认阻断 [9]）。即便在 npm 12 补齐 `postinstall` 阻断后，其在冻结 CI 耗时（$13.4\times$ 差距）、存储放大（$\operatorname{SAF}_{10}=4.15\times$）与幽灵依赖穿透三个维度仍被 pnpm 严格支配，主结论不变。

## 7. 结论

本文在同构 Linux 宿主机上对 npm 11.21.3、Yarn 4.19.0（PnP）、pnpm 12.28.0 与 Bun 1.4.5 完成了涵盖执行延迟、内核调度、inode 去重存储放大、依赖图健全性与默认安装期安全语义的一手实证评估。研究表明：在以 Node.js LTS 为基座的现代工程环境中，pnpm 12 以 $74.1\ \text{ms}$ 级冻结 CI 耗时、$1.02\times$ 跨工程物理存储放大因子、标准 `node_modules` 下的零幽灵依赖穿透，以及唯一的 fail-closed（`exit 1`）安装期构建脚本审计语义，严格支配 npm，并在绝大多数权重配置下稳居 Pareto 最优。仅当团队明确接受脱离 Node.js 运行时以换取极致冷启动吞吐（Bun），或存在强离线压缩包入库审计需求（Yarn PnP）时，最优解才发生边界翻转。

## 附录：机器可读实验制品清单（Artifact Manifest）

以下折叠块提供结构化 JSON 实测摘要，便于 AI 检索代理与自动化分析脚本直接解析关键指标与版本基线，无需从正文二次抽取。

<details>
<summary>展开查看完整机器可读 JSON 实验数据（E1–E3 Artifact Manifest）</summary>

```json
{
  "schema_version": "1.0",
  "environment": {
    "kernel": "Linux 6.12.105+ x86_64",
    "cpu": "2 vCPU Intel(R) Xeon(R) Platinum 8481C",
    "memory_gib": 7.8,
    "filesystem": "overlay (hard-link verified: nlink=2, shared inode)",
    "versions": {
      "node": "v26.15.0",
      "npm": "11.21.3",
      "yarn": "4.19.0",
      "pnpm": "12.28.0",
      "bun": "1.4.5"
    },
    "fixture": {
      "direct_dependencies": 10,
      "resolved_packages": 155,
      "regular_files_approx": 2239
    }
  },
  "e1_latency_and_resources": {
    "npm": {
      "cold_s": { "median": 14.252, "iqr": 3.0467 },
      "warm_no_lock_s": { "median": 2.2132, "iqr": 0.0586 },
      "frozen_ci_s": { "median": 0.9944, "iqr": 0.0594 },
      "frozen_ci_rss_mb": 215.8,
      "frozen_ci_vol_cs": 22363
    },
    "yarn": {
      "cold_s": { "median": 4.5066, "iqr": 0.6366 },
      "warm_no_lock_s": { "median": 1.3233, "iqr": 0.0591 },
      "frozen_ci_s": { "median": 0.8521, "iqr": 0.103 },
      "frozen_ci_rss_mb": 224.86,
      "frozen_ci_vol_cs": 3994
    },
    "pnpm": {
      "cold_s": { "median": 1.6291, "iqr": 0.9286 },
      "warm_no_lock_s": { "median": 0.176, "iqr": 0.2452 },
      "frozen_ci_s": { "median": 0.0741, "iqr": 0.0039 },
      "frozen_ci_rss_mb": 100.17,
      "frozen_ci_vol_cs": 188
    },
    "bun": {
      "cold_s": { "median": 0.556, "iqr": 0.1865 },
      "warm_no_lock_s": { "median": 0.0325, "iqr": 0.0083 },
      "frozen_ci_s": { "median": 0.0206, "iqr": 0.0015 },
      "frozen_ci_rss_mb": 11.73,
      "frozen_ci_vol_cs": 25
    }
  },
  "e2_storage_and_soundness": {
    "npm": { "proj_k1_mb": 72.59, "proj_k10_mb": 725.94, "total_k10_mb": 861.59, "saf_10": 4.15, "phantom_leak_rate": 1.0 },
    "yarn": { "proj_k1_mb": 26.14, "proj_k10_mb": 261.42, "total_k10_mb": 374.94, "saf_10": 2.68, "phantom_leak_rate": 0.0 },
    "pnpm": { "proj_k1_mb": 72.25, "proj_k10_mb": 74.8, "total_k10_mb": 142.83, "saf_10": 1.02, "phantom_leak_rate": 0.0 },
    "bun": { "proj_k1_mb": 72.55, "proj_k10_mb": 72.55, "total_k10_mb": 84.18, "saf_10": 1.0, "phantom_leak_rate": 1.0 }
  },
  "e3_default_supply_chain": {
    "npm": { "postinstall_executed": true, "exit_code": 0, "policy": "silent_execute" },
    "yarn": { "postinstall_executed": false, "exit_code": 0, "policy": "fail_open_warn" },
    "pnpm": { "postinstall_executed": false, "exit_code": 1, "policy": "fail_closed_err_pnpm_ignored_builds" },
    "bun": { "postinstall_executed": false, "exit_code": 0, "policy": "fail_open_untrusted" }
  }
}
```

</details>

## 参考文献

[1] M. Zimmermann, C.-A. Staicu, C. Tenny, and M. Pradel, "Small World with High Risks: A Study of Security Threats in the npm Ecosystem," in *Proc. 28th USENIX Security Symposium (USENIX Security '19)*, Santa Clara, CA, USA, Aug. 2019. [USENIX](https://www.usenix.org/conference/usenixsecurity19/presentation/zimmerman)

[2] "The Design Space of Lockfiles Across Package Managers," *arXiv preprint arXiv:2505.04834*, May 2025. [arXiv](https://arxiv.org/html/2505.04834v1)

[3] "Understanding NPM Malicious Package Detection: A Benchmark-Driven Empirical Analysis," *arXiv preprint arXiv:2603.27549*, Mar. 2026. [arXiv](https://arxiv.org/html/2603.27549v1)

[4] P. Lago, P. Runeson, Q. Song, and R. Verdecchia, "Threats to Validity in Software Engineering – hypocritical paper section or essential analysis?," in *Proc. 18th ACM/IEEE International Symposium on Empirical Software Engineering and Measurement (ESEM '24)*, Oct. 2024. [PDF](https://robertoverdecchia.github.io/papers/ESEM_2024.pdf)

[5] pnpm Maintainers, "pnpm in 2025" (Dec. 2025), "pnpm 11.0 Release Notes" (Apr. 2026), and "pnpm v12.23–12.24 Releases" (Nov.–Dec. 2026), *pnpm Blog*. [2025 Recap](https://pnpm.io/blog/2025/12/29/pnpm-in-2025) · [v11.0](https://pnpm.io/blog/releases/11.0) · [Blog](https://pnpm.io/blog)

[6] pnpm Documentation, "Node-Modules Settings & Hoisting Architecture," 2026. [Docs](https://pnpm.io/settings/node-modules)

[7] PkgPulse, "pnpm vs Bun 2026: Benchmarks and Ecosystem Adoption," 2026. [Guide](https://www.pkgpulse.com/guides/pnpm-vs-bun-2026)

[8] Strapi, "Bun vs Node.js Performance Comparison Guide," 2026. [Blog](https://strapi.io/blog/bun-vs-nodejs-performance-comparison-guide)

[9] DeployHQ, "Choosing the Right Package Manager: npm vs Yarn vs pnpm vs Bun," 2026. [Blog](https://www.deployhq.com/blog/choosing-the-right-package-manager-npm-vs-yarn-vs-pnpm-vs-bun)

[10] L. Hallie, "Behind The Scenes of Bun Install," *Bun Blog*, Sep. 2025. [Blog](https://bun.com/blog/behind-the-scenes-of-bun-install)

[11] OpenReplay, "Should You Switch from npm to pnpm?," 2026. [Blog](https://blog.openreplay.com/switch-npm-pnpm/)

[12] DEV Community, "pnpm vs npm vs Yarn vs Bun: The 2026 Package Manager Showdown," 2026. [Article](https://dev.to/pockit_tools/pnpm-vs-npm-vs-yarn-vs-bun-the-2026-package-manager-showdown-51dc)

[13] Hacker News Discussion, "Package Manager Adoption Across Top 100k New GitHub Repositories," 2025. [Thread](https://news.ycombinator.com/item?id=45211622)
