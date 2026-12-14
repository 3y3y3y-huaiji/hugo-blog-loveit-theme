+++
title = "Fermix 技术报告：无生命周期标注、可形式化验证与零 Rust 自举的系统编程语言"
date = 2026-12-14T14:00:00+08:00
draft = false
math = true
description = "面向人类与 AI 协同设计的系统编程语言 Fermix（v0.2 自举阶段）全景技术报告：剖析局部可变值语义（MVS）、双轨 where 契约与 Lean 4 证明桥接、\"FMX1\" 弹性 ABI、纯文本 ISO C23 零 Rust 自举固定点，以及 16 个工业级轮子与裸机 x86_64 内核的狗粮压测结论。"
tags = ["Fermix", "编译器", "系统编程", "形式化验证", "Lean 4", "ABI", "嵌入式", "自举"]
categories = ["系统工程"]
+++

> **结构化元数据摘要（面向读者速览与机器检索）**
>
> | 字段 | 当前定型基线（2026-12-14） |
> | :--- | :--- |
> | **四仓生态布局** | [`fermix-lang/fermix`](https://github.com/fermix-lang/fermix)（编译器与规范） · [`fermix-lang/fermix-formal`](https://github.com/fermix-lang/fermix-formal)（Lean 4 元理论） · [`fermix-lang/fermix-wheels`](https://github.com/fermix-lang/fermix-wheels)（16 个系统轮子） · [`fermix-lang/fermix-os`](https://github.com/fermix-lang/fermix-os)（裸机 `x86_64` 内核） |
> | **编译器与自举** | Rust Stage-0（11 个零外部依赖 crate）已在 CI 机械冻结；纯 Fermix Stage-1（`fermix1`，约 1.45 万行 `.fmx`）经 14,191 行可读纯文本 ISO C23 种子（`bootstrap/seed/fermix1.c`）达成 SHA-256 逐字节自举固定点 |
> | **ABI 与互操作** | ABI `1.0-rc1`（`1.0.1 RC` 加固）逐字节黄金快照锁定：支持 `frozen` / `"FMX1"` `resilient` 弹性 ABI、LP64/ILP32 探针、C89/C99/C23 独立头文件与调用侧零 `unsafe` Rust 绑定 |
> | **验证与门禁** | Lean `v4.36.0` + `leanchecker` + 独立 Rust 内核 `nanoda` 三重核验 33 条核心定理；CI 强制执行 ASan + UBSan + TSan 三合一消毒器、体积预算（`hello <= 24 KiB`、`fermix1 <= 320 KiB`）与 QEMU 无头内核回归 |
> | **开源协议** | Apache-2.0 OR MulanPSL-2.0 双宽松协议（发射出的 C 固件源码零传染性） |

## 1. 为什么还要造一门系统语言：C、Rust 与 Lean 4 之间的结构性断层

系统编程圈每隔两年就会冒出一门宣称“干掉 C/C++”的新语言，大多数死在同一个坑里：只顾着在语法糖上做加法，却无视存量工程的真实激励结构。

一线嵌入式、驱动和基础设施团队真正面对的，其实是三股彼此扯皮的硬约束：

- **纯 C / C++ 吃的是存量生态红利，交的是 UB 税**。芯片原厂 SDK、Keil/IAR 工程、RTOS 驱动全绑在 C 上，迁移成本几乎封死。但 C 默认指针可能任意别名、有符号溢出属于未定义行为（UB）、数组越界默认静默踩内存；人工写容易漏，AI 写更容易在边界条件上“看起来很对、跑起来炸栈”。事后拿静态分析或人工肉眼死磕 MISRA C，审计成本极高。
- **Rust 解决了内存安全，但切不动存量产线**。借用检查器靠生命周期参数 `'a` 与 `'static` 在类型签名里一路向上传播，换来了强保证，也带来了陡峭的心智负担与 FFI 摩擦；在中小嵌入式方案商或存量 C 固件工程里，把整条构建链换成 Cargo 几乎不可行。
- **纯 Lean 4 能把逻辑证死，但进不了几十 KB RAM 的 MCU**。定理证明器带运行时与引用计数（Perceus RC），吐出来的代码没法零依赖地塞进裸机固件，更接不进芯片原厂 C 工程。

**Fermix**（名字取自费米子 *Fermion* 与泡利不相容原理，直接对应“独占可变引用禁止别名重叠”的核心铁律）不是为了另起炉灶取代芯片原厂 C SDK，而是切进这三者之间的真空地带：**专吃固件和系统里最怕出事故、又最容易抽离的那 10%–20% 高危模块**（协议解析器、状态机、控制律、内存与权限核）。

这套闭环很直白：高危核心用 Fermix 写 → 编译器静态检查所有权、能力与区间契约，必要时通过 `--profile=verify` 导出 Lean 4 证明义务证死不变量 → `fermix1` 直接吐出零运行时、零隐式堆分配、零 UB 的标准 C23/C99/C89（`.c` + `.h`）源码，直接塞回现有的 Keil/IAR/GCC/Clang 或 `#![forbid(unsafe_code)]` Rust 工程里编译链接。

经过连续高强度迭代，Fermix 现已进入 v0.2 自举定型期：Rust Stage-0 编译器在 CI 里被机械冻结，所有演进全面切入纯 Fermix 自举的 Stage-1（`fermix1`），ABI v1.0.1 RC 逐字节锁进黄金快照，外围的 Lean 4 元理论仓、16 个工业轮子和裸机 `x86_64` 内核也全线跑通。这篇报告把整套设计、实现取舍和狗粮压测踩出来的真东西一次摊开。

---

## 2. 核心语义：用局部可变值语义（MVS）干掉 `'a` 生命周期

Fermix 放弃了在结构体字段里存裸引用，也彻底删掉了显式生命周期参数 `'a`。支撑零 UB 内存安全与零数据竞争并发的，是四条互相咬合的语义支柱。

### 2.1 `let` / `inout` / `sink` 与非逃逸 `subscript` / `yield`

借鉴 Hylo 与 Swift 的局部可变值语义（Mutable Value Semantics, MVS），Fermix 把参数传递收敛为三种正交语义：

- **默认只读借用（`let`）**：不可变视图，允许共享读取。
- **独占可变借用（`inout`）**：调用期内独占修改权，编译器强制禁止同一路径或重叠子路径的读写/写写别名（即 $A \cap B = \varnothing$ 的“泡利不相容”约束）。
- **所有权移交（`sink`）**：流敏感移动语义，移交后原绑定立即失效，杜绝二次释放与悬垂使用。

干掉结构体存引用后，一个经典问题是：容器或视图怎么做到零拷贝访问内部元素，又不把 `'a` 传染到全项目？Fermix 的解法（ADR-03）是引入非逃逸借用投影 **`subscript` / `yield`**——容器只在调用方局部作用域内临时“投影”出一个只读或 `inout` 元素，严禁把投影结果存进结构体或返回到外部作用域：

```fmx
module subscript_yield;

frozen struct Quad {
    pub a: i64,
    pub b: i64,
    pub c: i64,
    pub d: i64,
}

subscript elem(q: Quad, idx: i64) -> i64
    where requires idx >= 0, requires idx < 4
{
    if idx == 0 {
        yield q.a;
    } else if idx == 1 {
        yield q.b;
    } else if idx == 2 {
        yield q.c;
    } else {
        yield q.d;
    }
}
```

配合 **确定性自动 `Drop`**（作用域逆序 LIFO 析构，ADR-01）、非类型化资源用的 `defer` 以及防静默忽略的 `@must_use`，日常代码既不需要手写 `*_free`，也不需要和借用检查器拼 `'a: 'b` 生命周期标注。

### 2.2 细粒度能力系统（`using`）与受限逃生舱（`raw`）

传统系统语言的裸 `unsafe {}` 是一口大黑锅：调个 C 数学库、裸写硬件寄存器、手搓内联汇编全塞进同一个关键字里，人类和 AI 审阅者看函数签名根本分不清越权边界在哪。

Fermix 在 ADR-09 与 ADR-11 里彻底移除了 `unsafe` 关键字，拆成**按能力隔离的 `using(...)` + `raw(...)` 双层门禁**：

- 任何底层越界操作必须声明最小逃生舱：`raw(Mem)`（裸指针解引用）、`raw(Asm)`（内联汇编）、`raw(FFI)`（外部 C 调用），裸写无作用域的逃生舱直接报 `E2006`。
- 权限必须沿着调用链显式写入外层函数签名 `using(Mem|Asm|FFI|Alloc|IO|Spawn)`，漏写直接报 `E2007`。
- `Mem`、`Asm` 与 `Spawn` **绝不隐式授予**——哪怕是 `main` 函数也不例外。这意味着只要看一个模块或依赖包的顶层签名没有 `using(IO)` 和 `using(FFI)`，就可以在编译期确认它物理上不可能悄悄发网络请求或调外部符号。

### 2.3 无 `'static` 地狱的零数据竞争并发

多核并发最容易把值语义语言拖回生命周期泥潭。Fermix 通过三道硬防线（ADR-12 & ADR-13）闭合了内存与并发安全：

1. **单线程零 UB 地基**：C 后端强制启用 `-fwrapv` 锁死有符号整数二补码回绕；定长数组与切片 `[T]` 默认插越界 `fermix_trap`（静态证出安全时消除）；Stage-1 实施流敏感 `sink` 追踪与字段级 `inout` 非别名校验。
2. **结构化 `Send` 与 `parallel`**：纯值类型自动 `Send`，含裸指针或底层句柄的类型（哪怕藏在 `enum` 载荷里）自动非 `Send`，试图跨线程传递直接报 `E5001`；跨线程移交强制走 `sink`，创建线程必须显式声明 `using(Spawn)`（`E5002`）；作用域 `parallel { ... }` 保证离开块前确定性汇合。所有 `extern "C"` 与 `raw(FFI)` 全部收进受审计标准库 `std/sync.fmx` 与 `std/collections.fmx`，业务并发代码零 `raw(FFI)`、零手工释放。
3. **三合一消毒器门禁**：CI 的 `scripts/verify-quality.py` 同时把示例、轮子与并发测试放进 **ASan + UBSan + TSan** 跑一遍，空间、时间、并发三条线全由机器盯死。

---

## 3. 双轨 `where` 契约、嵌入式硬约束与 Lean 4 形式化闭环

### 3.1 `requires` vs. `static requires`：不骗人的契约

很多带前置条件语法的语言喜欢打马虎眼：静态证明器推不出来时，要么悄悄退化成运行时检查却不吭声，要么直接丢掉检查。

Fermix（ADR-04）把 `where` 值契约显式切成两轨：

- **`where requires <expr>`**：编译器先用区间抽象解释器尝试静态证明；证出恒成立则零开销消除检查（比如位掩码 `idx & 63` 自动收窄到 `[0, 63]`，环形缓冲区索引直接零分支消除）；若碰到非线性算术或复杂归纳返回 `Unknown`，则自动插入确定性运行时 `fermix_trap` 并记录诊断。
- **`where static requires <expr>`**：硬承诺。编译器**必须**在编译期静态证出成立；只要判定为 `Unknown` 或 `Violated`，一律直接报编译错误（`E3007` / `E3004`），严禁静默降级。

```fmx
module static_contracts;

fn safe_scale(x: i64, factor: i64) -> i64
    where static requires factor > 0
{
    return x * factor;
}

fn runtime_checked_scale(x: i64, factor: i64) -> i64
    where requires factor > 0
{
    return x * factor;
}
```

### 3.2 面向 MCU 与工控的一等约束

为了真正打通国内现役 Keil / IAR / GCC 嵌入式产线，编译器在 Stage-1 里补齐了一整套嵌入式硬特性：

- **多标准裸机发射**：支持 `--profile=freestanding` 与 `--c-std=c23|c99|c89`，剥离 `<stdio.h>` / `<stdlib.h>` / `<string.h>`，直接吐出零依赖、可插拔 `FMX_TRAP` 钩子的纯 C 代码，连老旧的 C89/C99 芯片工具链都能零迁移吃进去。
- **三态显式算术**：移除模糊的算术别名（`E1005`），统一提供 `@checked_*`（溢出返回错误）、`@sat_*`（饱和钳位，控制律刚需）、`@wrap_*`（显式回绕）。
- **静态资源预算与硬件抽象**：内置 `@bitfield(u8/u16/u32)` 位域、`@mmio` 类型化寄存器访问、有界循环 `loop(max = N)` 与 `@no_recursion`（静态杜绝无界栈溢出与死循环）。

仓库里的端到端工业垂直切片 `examples/fmx_motor_ctrl/motor_ctrl.fmx` 把这些拼在了一起——一个 4 字节 UART 帧解析 + 85°C 过温硬切断 / 70°C 迟滞恢复 + 饱和 PWM 斜坡控制的状态机：

```fmx
@bitfield(u8)
pub frozen struct MotorStatusReg {
    @bits(0, 2) pub state_bits: u8,
    @bits(2, 1) pub fault_latched: u8,
    @bits(3, 1) pub pwm_active: u8,
    @bits(4, 1) pub temp_warn: u8,
    @bits(5, 3) pub reserved: u8,
}

@no_recursion
export "C" fn motor_state_to_u8(st: MotorState) -> u8
    where ensures(result <= 2)
{
    var code: u8 = 0;
    match st {
        MotorState.Idle => { code = 0; },
        MotorState.Running => { code = 1; },
        MotorState.FaultOvertemp => { code = 2; },
    }
    return code;
}
```

### 3.3 `fermix-formal`：不是写来装饰门面的 Lean 4 证明

形式化验证最怕做成“论文里的理想玩具模型，和真实编译器两张皮”。[`fermix-lang/fermix-formal`](https://github.com/fermix-lang/fermix-formal) 基于 **Lean v4.36.0**（零外部依赖，仅允许标准三公理 `{propext, Quot.sound, Classical.choice}`），采用严格的 Comparator（`Challenge.lean` 声明面与 `Solution.lean` 证明面分离），在 CI 中叠加 **Lean 4 内核 + 独立 `leanchecker` + 独立 Rust 内核 `nanoda`** 三重核验，已产出 33 条公开定理。

更关键的是，它直接承担了**编译器猎虫雷达**的角色——好几个真实编译器漏洞，就是先在 Lean 4 里把反例证出来，再倒逼编译器修掉的：

| 形式化模块 | 核心定理 / 编译器缺口见证（Gap Witness） | 工程闭环状态 |
| :--- | :--- | :--- |
| `MVS.lean` | `exclusivity_forbids_rw_and_ww_alias`；反例 `stage1_inout_only_misses_rw_alias`（`f(inout x, x)` 读写别名漏检）与 `single_pass_while_unsound_witness`（`while { sink x; }` 单遍流分析漏洞） | 已在 `fermix` PR #42（`d72a325`）彻底闭合 |
| `Types.lean` | `send_no_raw_ptr`；反例 `enum_raw_ptr_not_send`（Stage-1 曾漏检藏在 `enum` 载荷里的裸指针） | 已在 `fermix` PR #42（`d72a325`）彻底闭合 |
| `Interval.lean` | `BitVec 64` 下 `-fwrapv` 区间与位掩码消除健全性；反例 `unbounded_add_unsound_under_fwrapv`（`I64_MAX + 1 < 0`） | Stage-0 已在 PR #37（`4934c72`）闭合，Stage-1 区间域移植中 |
| `EmitLean.lean` | `fermix1 emit-lean`（`fmx-lean-v1`）证明义务导出契约 `emit_lean_discharge_sound` | 已在 `fermix` PR #54 接入 `--profile=verify` |
| `CapKernelBridge.lean` | `fmx-lean-v2` 实现桥接（对应 `fermix-os` 纯能力核）：单调衰减、乘法防溢出与权限无提权定理 | 1:1 源码桥接 + 20,000 组 Lean 4 ↔ C99 差分预言机全绿 |
| `Atomics.lean` & `OsKernel.lean` | Release/Acquire 跨核同步、SMP 撤销防陈旧能力、VMM $W \oplus X$ 与 SPSC 边界不变量 | 全线零 `sorry` 验通 |

当你开启 `--profile=verify`（或调用 `fermix1 emit-lean`）时，编译器会把静态区间域推不出来的残余证明义务直接导出为独立的 `.lean` 文件，交由 Lean 4 离线核验，形成“编译器快速区间证明 + Lean 4 兜底”的实用化双层验证链。

---

## 4. `"FMX1"` 弹性 ABI 与跨语言互操作

C 语言的 ABI 稳定是靠“把结构体内存布局焊死在头文件里”换来的：库作者只要往结构体里加一个字段或换个字段顺序，所有下游调用方就必须全部重新编译，否则直接内存错位。

Fermix 在 `crates/fermix-abi` 与 Stage-1 `abi_ir.fmx` 中实现了双轨 ABI 模型（现已锁定为 **ABI `1.0-rc1` / `1.0.1 RC`**）：

- **`frozen struct`**：编译期固定布局，按字段对齐规则确定性排布，适合高频值传递、硬件寄存器和协议头。
- **`resilient struct`**：面向动态库边界。类型元信息通过魔数为 **`"FMX1"`（`0x464D_5831`）** 的不透明 **Value Witness Table（VWT）** 暴露给调用方，包含运行时尺寸、对齐、字段偏移以及 `HAS_DESTRUCTOR` 标志与 `destroy_symbol` 析构函数指针。

只要把符号统一收拢在 `AbiModule` 单一事实来源下，就能同时用 `fermix1 export-h` 导出 C89/C99/C23 头文件、用 `fermix1 bindgen-rust` 生成**调用侧零 `unsafe`** 的 Rust 绑定，并由 `tests/abi_v1_rc_golden/` 逐字节锁定（含 LP64/ILP32 双架构探针与可失败 `! E` 寄存器错误返回）。

`examples/resilient_abi_upgrade/` 跑通了完整的端到端热升级验证：下游是一个 `#![forbid(unsafe_code)]` 的 Rust 可执行文件，动态链接 Fermix 编译出的 `v1` `.so`；随后把 `.so` 原地替换成重排并新增字段的 `v2` `.so`，**在不重新编译 Rust 调用方的前提下**，直接运行通过且析构零泄漏。这套机制也直接复用到 `fermix-os` 的内核驱动热升级上。

---

## 5. 零 Rust 自举、Stage-0 机械冻结与可审计 C23 引导种子

很多新语言走到自举这一步，习惯往仓库里塞一个预编译的 `.wasm` 或二进制 tarball 当引导种子。从供应链安全和发行版打包角度看，这是个非常糟糕的习惯——你没法用肉眼或静态扫描器审计一坨不透明的二进制种子，经典的 Ken Thompson “信任之信任”后门就藏在这种地方。

Fermix（ADR-10）走的是**纯文本可审计 ISO C23 种子**路线：

```mermaid
flowchart LR
    SEED["bootstrap/seed/fermix1.c<br/>(14,191 行可读纯文本 ISO C23)"] -->|"宿主机 cc -std=c23 -Werror"| S1["stage1_seed (fermix1)"]
    SRC["bootstrap/stage1/<br/>fermix1.fmx + 12 个 src/*.fmx<br/>(约 1.45 万行纯 Fermix)"] --> S1
    S1 -->|"自编译"| C2["stage2.c"]
    C2 -->|"宿主机 cc -std=c23"| S2["stage2 (fermix1)"]
    SRC --> S2
    S2 -->|"再次自编译"| C3["stage3.c"]
    C2 -.->|"SHA-256 逐字节相等<br/>(固定点收敛)"| C3
    SEED -.->|"与 stage2.c 逐字节相等"| C2
```

这套自举架构有四个硬约束：

1. **零 Rust 引导**：构建和安装 `fermix1` 根本不需要装 Rust，宿主机只要有任意支持 C23 的编译器（`gcc`、`clang` 或 `zig cc`）就能一键从 `bootstrap/seed/fermix1.c` 拉起完整编译器。
2. **扁平整数句柄 HIR**：纯 Fermix Stage-1（`fermix1.fmx` 编排入口 + `lexer`、`loader`、`prescan`、`checker`、`lowering`、`abi_ir`、`emit_expr`、`emit_c23`、`emit_lean`、`cache`、`cli`、`runtime` 共 12 个模块）建立在扁平整数句柄节点池之上，不依赖复杂指针图，既契合无 `'a` 的 MVS 心智模型，也把剥离符号后的 `fermix1` 二进制体积压死在 **320 KiB** 以内（`hello` 产物压在 **24 KiB** 以内）。
3. **Stage-0 CI 机械冻结**：早期用 Rust 写的 11 个零外部依赖 crate（`crates/*`，除共享 C23 运行时外）现已由 `.github/workflows/stage0-freeze.yml` 在 CI 中机械锁定为只读参考基线。未加 `stage0-break-glass` 标签碰 Stage-0 会被 CI 直接拦截；加了标签则强制跑完整 Stage-0 → Stage-1 → Stage-1 等价性校验。
4. **全局内容寻址缓存（ADR-08）**：消灭传统语言每个项目目录下动辄膨胀几十 GB 的 `target/` 垃圾堆，改为用户级全局 SHA-256 内容寻址缓存（默认 512 MiB 自动 LRU 淘汰）。

---

## 6. GNU 式四仓分治与狗粮压测：16 个轮子 + 裸机 `x86_64` 内核

拿玩具单测测自己的编译器，永远测不出真问题。Fermix 从早期就确立了 **Wheel-Driven Dogfooding（以造真实基建压测编译器）** 与 **GNU 式四仓分治**：编译器（`fermix`）、用户态轮子（`fermix-wheels`）、操作系统内核（`fermix-os`）、形式化证明（`fermix-formal`）彻底分仓，跨仓只通过 `TOOLCHAIN.toml` 锁死的 40/64 位 Commit SHA 交互，不允许写任何跨仓胶水或内部后门。

### 6.1 `fermix-wheels`：16 个纯 Fermix 工业轮子

[`fermix-lang/fermix-wheels`](https://github.com/fermix-lang/fermix-wheels) 里目前已经跑通了 16 个 100% 纯 Fermix 系统库（业务代码零 `raw(FFI)`、零隐藏堆分配），覆盖校验和、密码学、压缩、无锁队列与对抗性网络/工控协议：

| 类别 | 已落地纯 Fermix 轮子 | 关键验证点 |
| :--- | :--- | :--- |
| **校验与密码学** | `fmx_crc32`（IEEE 802.3 / CRC-32C）、`fmx_sha256`（FIPS 180-4）、`fmx_hmac_sha256`（RFC 4231） | 官方 NIST / RFC 向量、百万字符流式分块、恒定时间标签校验 |
| **内核原语与编码** | `fmx_spsc`（无堆环形队列）、`fmx_elf64`（ELF64 + W^X 校验器）、`fmx_utf8`、`fmx_base64`、`fmx_varint_ring` | 22–38 组对抗用例、`UINT64_MAX` 游标回绕、超长/代理对攻击拦截 |
| **压缩与互联网协议** | `fmx_lz4`（块压缩/解压）、`fmx_resp`（Redis RESP2）、`fmx_http1`（RFC 9110/9112）、`fmx_json`（RFC 8259） | 64 KiB 压测、CL/TE 请求走私防御、64 层严格嵌套栈限制 |
| **嵌入式独立协议栈** | `fmx_mqtt`（3.1.1/5.0）、`fmx_dns`（RFC 1035）、`fmx_modbus`（RTU/TCP）、`fmx_cbor`（RFC 8949） | freestanding C89/C99/C23 `-Werror`、`--profile=audit`、`emit-lean`、DNS 压缩指针死循环防御与 Paho 级 PoC |

在 `fermix@ba2d650` 的早期基准实测中，`fmx_spsc` 的 `push` 编译后仅 14 条指令（430.6 M ops/s，2.32 ns/op），`fmx_elf64` 逐字节校验 12 条指令（62.6 ns），全部零运行时、零堆分配、0 `memcpy` / 0 栈拷贝，并通过 C23 `-Werror` + ASan + UBSan。

### 6.2 `fermix-os`：纯 Fermix 裸机 `x86_64` 内核

如果说 16 个轮子是在测前端语义和代码生成，那 [`fermix-lang/fermix-os`](https://github.com/fermix-lang/fermix-os) 就是终极压力测试：在没有任何 `libc`、没有任何 Rust 运行时的裸机环境下，用 `fermix1 emit --lib --profile=freestanding` 直接编译出 14 个纯 Fermix 内核模块，并接入 QEMU 无头 CI（每次 Push/PR 自动引导 `fermix-os.elf`、校验 COM1 串口自检输出与 ISA 调试退出码 `33`）：

- **M0–M2 基础内核（K1–K6）**：Multiboot1 切入 64 位长模式、GDT/TSS/IDT、物理页框分配器 `pmm.fmx`（256 MiB / 65,536 帧）、4 级 $W \oplus X$ 页表 `vmm.fmx`、零 `libc` Slab-32/64 合并堆 `heap.fmx`、PIT 轮转调度 `sched.fmx`、直接狗粮复用 `fmx_spsc` 的 `virtio.fmx` 块设备驱动。
- **M3–M4 能力安全、热升级与双核 SMP（K8–K12）**：无 `uid`/无 `root` 的纯能力安全核 `cap.fmx`（单调衰减、`sink` 委派、$O(1)$ 代际撤销）、ELF64 加载器 `elf64.fmx`、可插拔 `IsolationDomain`（`BareMetal`/`Hardware`/`Language`）与 `"FMX1"` 驱动在线热升级 `domain_drv.fmx`、独立 `CR3` 多进程 `proc.fmx`、无全局 `/` 的能力文件系统 `vfs.fmx`（`FMXFS001` 持久化在 VirtIO-blk 上）、能力编排串口 Shell `shell.fmx`，以及 `-smp 2` 双核 LAPIC 调度与跨核 $O(1)$ 能力撤销 `smp.fmx`。

---

## 7. 双向审计：还没做完的事与真实代价

写技术报告如果只挑跑绿的指标吹，和发公关通稿没区别。站在 2026 年 12 月这个节点上，Fermix 还有四笔必须明算账的代价与未竟事项：

1. **后端仍借船出海，不是全自研原生代码生成**：`fermix-codegen-x86` 目前只是实验性 Linux 后端，生产级优化（向量化、寄存器分配、ARM/RISC-V 跨平台目标）高度依赖宿主机 C 编译器（GCC / Clang / Zig cc）。这换来了零外部依赖和极低的嵌入式接入成本，代价是调试信息映射与极端底层的指令调度无法脱离 C 后端独立控制。
2. **无 `'a` 生命周期不是免费午餐**：禁止结构体存引用干掉了生命周期地狱，但如果你要写复杂图结构、双向链表或跨对象长期借用，就必须老老实实用代际 `Arena` + 句柄，或者像 Stage-1 编译器自己那样用扁平整数池（`fmx_ast_*`）。这对系统底层和 AI 生成非常友好，但写某些惯用图指针的数据结构确实比 C++ 绕一圈。
3. **形式化证明的真实边界**：`fermix-formal` 已经机检了语言核心元理论（MVS、能力、VWT 演进、弱内存序等）和 `emit-lean` 导出的显式验证子集，但它**不是** CompCert 级别的“全量 C 编译器后端到机器码的端到端等价性证明”。C 编译器本身与极少量底层汇编 HAL 依然落在可信计算基（TCB）内。
4. **Stage-1 仍有明确待补缺口**：`Interval.lean` 暴露的 `-fwrapv` 无界加法区间域修复已在 Stage-0 闭合，但 Stage-1 的完整区间域移植还在推进；裸机 `@interrupt` 与极少量 C HAL 胶水也还在沿着 `fermix#32` 继续削薄。

---

## 8. 协议选择与本地零 Rust 验真

Fermix 全系四个仓库统一采用 **Apache-2.0 OR MulanPSL-2.0** 双宽松协议。道理很简单：基础编译器和它吐出来的 C99/C23 代码如果带任何传染性，芯片厂、车企和嵌入式方案商的法务第一轮就会直接毙掉。宽松协议把装机和接入阻力降到零，真正的壁垒留给后续的合规认证链、垂直行业已证明库与工程兜底。

如果你手头有 Linux / macOS 环境和任意 C23 编译器（不需要装 Rust），三条命令就能从纯文本 C23 种子拉起 `fermix1`，亲手复现逐字节自举固定点与 ABI v1.0 RC 黄金快照校验：

```bash
git clone https://github.com/fermix-lang/fermix.git && cd fermix
python3 scripts/verify-bootstrap.py --from-seed
python3 scripts/verify-abi-v1-rc.py
```

Fermix 已经跨过了“画 PPT 和写玩具解析器”的阶段，接下来的重心很清晰：把 Stage-1 剩下的区间域和裸机特性收口，继续往真实嵌入式芯片和形式化算子场景里扎。
