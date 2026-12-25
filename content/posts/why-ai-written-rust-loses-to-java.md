+++
title = "为什么 AI 写的 Rust，经常跑不过 AI 写的 Java"
date = 2026-12-25T17:30:00+08:00
draft = false
author = "安卓人"
description = "当无状态局部函数撞上跨时间全局状态机：用 50 万行无插桩基准测试，看清 AI 写 Rust 时的局部最小改动如何一步步把性能送过 Java 17。"
summary = "借用检查器逼出的不是零成本抽象，而是 .clone()、collect() 和 Arc<Mutex>。测了一遍 50 万行日志聚合，记录真正的拐点和背后的物理机制。"
tags = ["Rust", "Java", "AI", "性能", "编译器"]
categories = ["工程思考"]
+++

如果把人脑和 LLM 放在一起比，最本质的差别不在参数量，而在计算模型：AI 是函数，人类是状态机。

人在写代码时，脑子里维护着一整张跨模块、跨生命周期的隐式状态图——这块内存谁拥有、借用活到哪个栈帧、哪条路径只读不写。LLM 在推理时没有这种持久状态机，它只是一个无状态的局部函数（`Context -> Distribution`），看着当前报错上下文，去采样距离绿灯最近的局部最小改动（minimal-diff）。

当这个局部函数碰上 Rust 的借用检查器，摩擦就来了。Rust 的借用检查器是一套跨时间、跨调用链的全局状态机。改顺一个 `E0382` 或生命周期冲突，正确解法往往得回头动函数签名、改结构体字段、重构所有权拓扑——这对局部最小改动来说代价太大了。于是 AI 本能地绕开全局重构，伸手抓那些“只改这一行就能编过”的逃生舱：把 `&str` 换成 `String` 到处 `.clone()`，跨作用域直接套一层 `Arc<Mutex<T>>`；至于在极少数卡死 `'static` 的场景（普通 CRUD 里倒不常见），甚至会搬出 `Box::leak()`——毕竟在 Rust 的类型系统里，内存泄漏明确是 Safe 的，只要 `cargo check` 能绿就行。

![AI 绕过 Rust 借用检查器的经典写法](/images/posts/ai-vs-rust-borrow-checker.jpg)

换成 Java，这套“局部近视”的写代码方式反而没怎么撞墙。JVM 从诞生那天起就是一块巨大的运行时缓冲垫，专门替局部随意分配的短命对象兜底。

话说到这儿还是纸上谈兵。我干脆写了个很朴素的日志聚合任务，把两种风格的 AI 代码拉到同一台机器上跑了一遍。任务很简单：解析 50 万条管道分隔的请求日志（`ts|route|region|status|latency`），按 `route` 累加 `latency`，全部使用各自语言默认的 `HashMap::new()` / `new HashMap<>()`。

顺带交代个插曲：最早我给 Rust 挂了 `#[global_allocator]` 和 `CountingAlloc`（每次分配做一次 `AtomicUsize::fetch_add`）想同时测耗时和分配次数，结果那层原子计数自己在 x86 上平白多加了 8.1 ms 到 15.5 ms 的噪声。数据直接作废。最后这版表格里的耗时全部是**完全无插桩**的二进制测出来的，分配次数单独开了一个逻辑相同的 `bench_alloc_only` 跑出来。

| 变体 | 最快 (ms) | 中位 (ms) | 分配次数 | 分配字节 |
| --- | ---: | ---: | ---: | ---: |
| 惯用 `&str` Rust（惰性 `split('\|').next()`，零拷贝） | 19.80 | 20.03 | 3 | 748 B |
| AI Rust 1（仅 `String` 字段，仍用惰性 `split('\|').next()`） | 38.68 | 39.35 | 2,000,003 | 25.2 MB |
| Java 17（`static final` 共享 `synchronized` HashMap） | 61.61 | 64.69 | TLAB (未计) | TLAB (未计) |
| Java 17（普通 AI 风格 `split("\\|")` + `new ParsedEvent`） | 62.25 | 64.80 | TLAB (未计) | TLAB (未计) |
| AI Rust 2（`String` + `split('\|').collect::<Vec<&str>>()`） | 63.33 | 64.52 | 3,000,003 | 121.2 MB |
| AI Rust 3（`String` + `split.collect` + `Mutex`，无 `route.clone()`） | 75.10 | 76.53 | 3,000,004 | 121.2 MB |
| AI Rust 4（`String` + `split.collect` + `ev.route.clone()` + `Arc<Mutex>`） | 81.47 | 83.91 | 3,500,004 | 131.4 MB |

> 测试环境：Intel(R) Xeon(R) 6985P-C (2 vCPU)，`rustc 1.101.0 (4fe83d837 2026-12-22)` `-C opt-level=3`，`OpenJDK 17.0.21.1`（5 轮 JIT 预热后取 5 轮最快/中位）；`N = 500,000`，所有变体校验和均为 `125748400`。Java 锁测试使用 `static final Object SHARED_LOCK = new Object()`（非局部变量，防止 C2 用局部逃逸分析直接消除锁）。Java 堆字节未插桩，故标记为 `TLAB (未计)`。

跑出来的结果和预期有点不一样。

我原本以为光把 `&str` 换成 `String` 就该输给 Java 了。实际没有。AI Rust 1 干了 200 万次小对象分配、花了 25.2 MB，耗时从 19.80 ms 翻倍到 38.68 ms，但依然比 Java 17 快出二十多毫秒。

真正的转折点出现在下一层。AI 特别喜欢顺手把一行切分成下标数组：

```rust
// 惯用写法：零分配，按需推进迭代器
let mut parts = line.split('|');
let _ts = parts.next();
let route = parts.next().unwrap();
```

```rust
// AI 常见写法：收集成 Vec 再套克隆和锁
let parts: Vec<&str> = line.split('|').collect();
let mut map = shared.lock().unwrap();
*map.entry(ev.route.clone()).or_insert(0) += ev.latency;
```

就是这一句 `line.split('|').collect::<Vec<&str>>()`，让 Rust 原本的零拷贝切分变成每行多出两次堆分配（`Vec<&str>` 容量从 `0 -> 4 -> 8` 翻倍，胖指针占 `64 + 128 = 192 B/line`）。总量不多不少，正好多了 1,000,000 次分配和 96.0 MB（`121.2 - 25.2 MB`）。到这一步（AI Rust 2，63.33 ms 最快 / 64.52 ms 中位），它和 Java 17（61.61–62.25 ms 最快 / 64.69–64.80 ms 中位）其实打了个统计上的平手——看中位数，Rust 甚至还领先 0.17–0.28 ms。

真正毫无悬念地反超，发生在套上锁和额外克隆之后。加上 `Mutex`（AI Rust 3），直接跳到 75.10 ms（中位 76.53 ms）；再叠上 `ev.route.clone()` 和 `Arc<Mutex>`（AI Rust 4），来到 81.47 ms（中位 83.91 ms）。比惯用 Rust 慢了 4.1 倍，比 Java 17 慢了 31%–32%。

把这 60 多毫秒的退化拆开，底下其实是三件很具体的物理账。

首先是分配器。Rust 在 Linux 上默认走 `glibc malloc/free`，300 万到 350 万次进出通用分配器，每一趟都在走空闲链表、对齐和元数据簿记。Java 17 这边，虽然 `String.split("\\|")`（JDK 17 对单字符转义分隔符走了非正则快路径）同样在造大量短命字符串和数组，但 TLAB 的 bump-pointer 分配基本就是移动一下线程本地指针；而外层那层 `new ParsedEvent`，C2 逃逸分析直接做了标量替换（scalar replacement），根本没往堆上落。

其次是哈希。Rust 标准库的 `HashMap::new()` 为了防 HashDoS，默认用的是密码学哈希 SipHash 1-3。不过这里要分清主次：SipHash 是一笔**恒定的背景税**，惯用 Rust 的 19.80 ms 里也包含它，它并不是 19.80 ms 飙升到 81.47 ms 的罪魁祸首。对比之下，Java 的 `String.hashCode()` 是非密码学的快速计算（而且只在复用实例上命中缓存，对每次新 `split` 出来的 token 同样要现算），所以在同等粗放写法下，Java 的哈希路径本身就轻一些。

最后是锁和原子操作。`std::sync::Mutex` 在 Linux 无竞争时并不是每行切一次系统调用，而是走用户态 futex CAS；但在 50 万次循环里，AI Rust 3 相比 AI Rust 2 多出来的 `+11.77 ms` 折合每轮约 23.5 ns，这就是实打实的原子指令开销。至于 AI Rust 4 再多出来的 `+6.37 ms`（75.10 ms 到 81.47 ms），是 `Arc` 原子引用计数和 `ev.route.clone()`（额外 50 万次分配、10.2 MB）打包在一起的账。反观 HotSpot 17 这边，无竞争的 `synchronized` 走的是轻量级锁（lightweight locking）加锁粗化（lock coarsening），所以共享锁测试 61.61 ms 和无锁版本 62.25 ms 几乎没差。

当然，有人会问：给 Rust 换个 `mimalloc`/`jemalloc`，再把 `HashMap` 换成 `FxHash`/`ahash` 行不行？有用，确实能压低 63–81 ms 这几个档位的分配开销，也能去掉 SipHash 那笔背景税。但它们既不能把 350 万次堆分配变成 3 次，也抹不掉 `Arc`/`Mutex` 上的原子指令。

这组数字本身也卡在一个很窄的甜点区里：单线程、5 轮预热完成、没有内存压力的峰值吞吐——这恰恰是 HotSpot C2 最擅长的工况。真放到生产里，CLI 或 Serverless 的冷启动、常驻内存占用、没有 GC 抖动的 P99/P999 尾延迟，Rust 的结构性优势一点没丢；哪怕代码是 AI 写的，Rust 的 `Option`、`Result` 和穷尽 `match` 依然能在编译期拦掉大量 Java 里顺手就漏出去的 `NullPointerException`。

所以问题从来不是“Rust 慢”或者“Java 快”。Rust 的零成本抽象需要你提前把所有权账算清楚；AI 在局部最小改动下为了过编译塞进去的每一层 `.clone()`、`collect()` 和 `Arc<Mutex>`，其实都是在把原本该由编译期解决的复杂度，连本带利地挪回运行时去还。
