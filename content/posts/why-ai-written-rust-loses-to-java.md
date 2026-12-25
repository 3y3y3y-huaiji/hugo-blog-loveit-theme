+++
title = "为什么 AI 写出来的 Rust，往往还不如它写的 Java？"
date = 2026-12-25T17:30:00+08:00
draft = false
author = "安卓人"
description = "当大模型拿「过编」当唯一奖励函数，借用检查器逼出的 .clone()、split().collect() 与 Arc<Mutex<T>> 会把 Rust 写成一个没有逃逸分析、也没有分代 GC 的慢速运行时。"
summary = "用同机无探针实测拆解一个越来越常见的工程悖论：为什么 AI 写出来的 Rust，在热路径吞吐上经常跑输同一套逻辑的 Java。"
tags = ["Rust", "Java", "JVM", "AI编程", "性能分析"]
categories = ["系统工程"]
+++

让 AI 写 Rust 业务服务，压测完吞吐没打过隔壁 Java、内存毛刺倒是先上去了——这事最近越来越常见，代码里还糊满了一层层看着就头皮发麻的尖括号。也不用搬什么玄学，大模型每天跟借用检查器博弈，走到最后基本就那三板斧：

![AI 对抗 Rust 借用检查器的三板斧：.clone()、Arc<Mutex<T>> 与 Box::leak()](/images/posts/ai-vs-rust-borrow-checker.jpg)

遇到 `E0382` 先甩 `.clone()`，要跨闭包或异步共享可变状态就套 `Arc<Mutex<T>>`，真被 `'static` 生命周期逼到墙角，极端情况下甚至能摸出 `Box::leak()`——借用检查器只管不悬垂、不越界，不管漏不漏，照样盖一个 `SAFE & COMPILES ✓`。

先别急着讲道理，直接看同机实测。

## 50 万条日志同机实测

在同台机器（Intel Xeon 6985P-C，`rustc 1.101.0 -C opt-level=3` vs `OpenJDK 17.0.21.1`）上跑一个很普通的后端任务：解析 50 万条管道符分隔的请求日志，按路由聚合延迟总和，所有实现校验和严格一致（`125748400`），全部使用默认 `HashMap::new()` / `new HashMap<>()`。Java 侧先做 5 轮 JIT 预热再取 5 轮最佳耗时；Rust 侧计时二进制完全不挂分配器探针，避免 `AtomicUsize` 污染热循环，堆分配次数由独立计数二进制另行统计。

为了不立稻草人，下面这组对照代码是按真实常见写法逐级加码的：Java 侧就是最朴素的 `String.split("\\|")` + `new ParsedEvent(...)` + `HashMap`，另加一个套了 `static final` 共享锁对象的 `synchronized` 版本（防止 C2 把局部锁直接逃逸消除）；Rust 侧从地道零拷贝开始，一步步叠上 AI 最爱用的过编妥协：

| 实现方式 | 50 万条最佳耗时 | 堆分配与同步机制 |
| :--- | :--- | :--- |
| 地道借用 Rust（`&str` 切片 + 惰性 `split`） | **19.80 ms** | 3 次（748 B，仅 Map 扩容） |
| AI 妥协 Rust 1（仅字段改 `String`，仍用惰性 `split`） | 38.68 ms | 2,000,003 次（25.2 MB） |
| 共享 `synchronized` 锁 Java 17（`static final` 锁） | 61.61 ms | 无竞争轻量级锁 / 锁粗化 |
| 朴素 AI 风格 Java 17（`split` + `new` + `HashMap`） | **62.25 ms** | TLAB 碰撞指针 + C2 逃逸分析 |
| AI 妥协 Rust 2（`String` + `split().collect::<Vec<_>>()`） | 63.33 ms | 3,000,003 次（121.2 MB） |
| AI 妥协 Rust 3（再加 `Mutex` 锁，不额外 clone key） | 75.10 ms | 3,000,004 次（121.2 MB） |
| 典型过编 Rust（`String` + `collect` + `route.clone()` + `Arc<Mutex>`） | **81.47 ms** | 3,500,004 次（131.4 MB） |

这几行数字把界线画得很清楚。光把结构体字段从 `&'a str` 改成 `String`，Rust 还没输给 Java（`38.68 ms`），但已经比地道借用慢了一倍。真正让它开始反输的，是 AI 顺手写出来的那套「像写 Python/Java 一样写 Rust」的组合拳：

```rust
// 地道借用：直接切 &str，零临时容器
let mut parts = line.split('|');
let route = parts.next().unwrap();

// AI 常见过编写法：先 collect 成 Vec 方便按索引取值，字段全转 String 避开 'a
let parts: Vec<&str> = line.split('|').collect();
let route = parts[1].to_string();
```

只要多了一个 `split('|').collect::<Vec<&str>>()`（5 个字段触发 `Vec` 从 `0 -> 4 -> 8` 两次堆扩容，每行平白多出两次分配），Rust 就已经落到 `63.33 ms`，跟最朴素的 Java 17（`62.25 ms`）打平甚至微输。再往共享状态上套一层 `Mutex`，耗时立刻跳到 `75.10 ms`；如果为了躲借用冲突再在进 Map 前顺手写一句 `ev.route.clone()` 并随手 `Arc::clone`，直接掉到 `81.47 ms`——比地道 Rust 慢了 **4.1 倍**，比同样加了共享锁的 Java 17 慢了 **32%**。

## AI 的目标函数是过编，不是零开销

人类老手写 Rust 撞上借用冲突，会停下来改数据结构：理顺生命周期、拆结构体、用切片或索引替代所有权。这属于架构级调整，前期脑力贵，换来的是编译期把内存安全和零拷贝一次落定。

大模型在「编译—报错—修复」的闭环里，目标函数要单纯得多：用最少的行数把 `cargo check` 抹绿。如果改所有权边界要动 6 个函数签名、给 3 个结构体补 `'a` 参数，而把字段改成 `String`、加个 `.clone()` 或包一层 `Arc<Mutex<T>>` 只需要改 1 行，模型几乎必然选后者。从局部梯度看，这完全理性——它拿到了 `exit code 0`，测试全绿，任务交付。

问题在于，Rust 的零开销抽象得顺着所有权模型改设计才能拿到。一旦模型靠堆拷贝和互斥锁绕开借用检查器，它实际上是在用 Rust 语法写 Java 风格的堆对象代码，却丢掉了 JVM 在后台替这种写法兜底的那整套运行时优化。

## 手写了一个更慢的垃圾回收器

很多人直觉里觉得 Java 有 GC 所以慢、Rust 没 GC 所以快。在热路径高频分配短命小对象的场景下，这个账正好是反着算的。

问题先出在分配器。Java 17 里 `new ParsedEvent(...)` 不会去敲操作系统的 `malloc`。HotSpot 给每个线程发了一块私有缓冲区叫 **TLAB（Thread-Local Allocation Buffer）**，分配短命对象大多数时候只是把一个指针往前推几字节，几条指令收工；HotSpot C2 的逃逸分析一旦确认 `ParsedEvent` 没逃出当前循环，还可以把它标量替换成局部变量塞进寄存器，连对象头都省了（`String.split("\\|")` 产生的短命子串和数组仍在 TLAB 里分配，但在 JDK 17 里单字符分隔符早就不走正则引擎）。此外，Java 的 `String.hashCode()` 既快又带缓存，而 Rust 标准库 `HashMap` 默认用的是防碰撞的加密级哈希 **SipHash 1-3**，热循环里反复对新拷贝出来的 `String` 做哈希，本身又叠了一层静默税。

反观妥协出来的 Rust：没有分代年轻代，没有 TLAB，也没有 JIT 逃逸分析。每写一个 `.to_string()`、`collect::<Vec<_>>()` 或 `.clone()`，都老老实实砸在通用系统分配器（Linux 默认 `glibc malloc/free`）上。50 万行日志砸出 300 万到 350 万次堆分配与释放、超过 120 MB 的内存吞吐。

再看同步和引用计数。表格里 Java 给共享 `static final` 锁对象加上 `synchronized`，耗时几乎纹丝不动（`62.25 ms` 到 `61.61 ms`，在噪声区间内），因为 HotSpot 在运行时看得出这把锁没有线程竞争，可以直接走轻量级锁和锁粗化路径。而 Rust 的 `Arc<Mutex<T>>` 是编译期写死的契约：`Arc::clone` 和 `Drop` 要打原子指令维护引用计数，每次进出临界区还要走互斥锁的原子 CAS 快路径，再叠上 `ev.route.clone()` 多出来的 50 万次字符串分配，生生比同款不加锁版本多吃掉 `18 ms`。

AI 写出来的这种 Rust，相当于拿通用分配器加原子引用计数，手工拼了一个既没有年轻代碰撞指针、又没有逃逸分析的低配版 GC。编译期的心智税和等待税全交了，运行期吞吐反而输给 JVM。至于图里第三格的 `Box::leak()`，日常业务代码里大模型倒不至于动辄祭出这招，但它确实是 `'static` 生命周期绝境下的真实极端解——只要真被塞进长生命周期服务的请求路径里，编译器照样盖章通过，进程在生产环境里一路涨到 OOM。

## 别把话说死：Rust 依然占便宜的地方

这组数据当然推不出「Rust 不行」或「Java 稳赢」。把 Linux 默认的 `glibc malloc` 换成 `mimalloc` 或 `jemalloc`，63 ms 和 81 ms 那几档会好看不少，但和零拷贝借用的 19.80 ms 依然隔着数量级，多余的 `Arc` 原子计数与锁也省不掉。这里测的也是单线程、5 轮预热后、无内存压力的峰值吞吐——恰恰是 HotSpot C2 最舒服的区间。

就算 AI 写得糙，Rust 在另一些地方还是占便宜：几 MB 的边缘 CLI 或 Serverless 小工具，JVM 的冷启动和常驻内存开销是硬伤；对 P99/P999 长尾延迟敏感的服务也不想吃 GC 停顿。更实在的是，`Option`、`Result` 和穷举 `match` 至少能在编译期把 AI 最爱写的空指针和吞异常挡在门外——Java 这边吞吐不难看，半夜甩你一个 `NullPointerException` 也不是新鲜事。

真正容易踩坑的，是没人打算 review 所有权边界、却指望靠 Vibe Coding 白领系统语言性能红利的团队。如果业务主体本来就是 CRUD 和数据胶水，直接选 Java 或 Go 往往更诚实——那两套运行时花了几十年，就是专门用来兜住写得不算精致的对象分配代码的。真要让 AI 写 Rust，PR review 时盯着热路径搜三样东西就够了：`.clone()`、无意义的 `.collect::<Vec<_>>()`，以及不该出现在循环里的 `Arc<Mutex>`。

Rust 像台上限极高的手动挡赛车，懂离合能把 50 万条日志压到 19.80 ms、全程只分 748 字节。把方向盘交给只管「别熄火」的自动驾驶，全程挂一挡猛踩，跑输隔壁自动挡买菜车一点不冤。
