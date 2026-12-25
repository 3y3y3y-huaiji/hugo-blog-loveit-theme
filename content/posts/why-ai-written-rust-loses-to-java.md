+++
title = "为什么 AI 写出来的 Rust，往往还不如它写的 Java？"
date = 2026-12-25T17:30:00+08:00
draft = false
author = "安卓人"
description = "拿 50 万条日志在同台机器上把 Rust 和 Java 跑了一遍，顺手排掉了分配器探针和局部锁逃逸两个测试坑，看清大模型绕开借用检查器的真实性能拐点。"
summary = "同机无探针实测 50 万条日志解析：拆解 AI 为了让 cargo check 过编而写出的 Rust，究竟是在哪一步反过来跑输 Java 的。"
tags = ["Rust", "Java", "JVM", "AI编程", "性能分析"]
categories = ["系统工程"]
+++

让 AI 用 Rust 写业务服务或数据处理脚本，最后压测跑不过隔壁 Java、内存毛刺先飙上去，这事自己踩过几次就明白原因了。大模型每天在终端里跟 Rust 借用检查器拉扯，最后基本都会收敛到下面这张图里的三招：

![AI 对抗 Rust 借用检查器的三板斧：.clone()、Arc<Mutex<T>> 与 Box::leak()](/images/posts/ai-vs-rust-borrow-checker.jpg)

`E0382` 报错了就顺手 `.clone()`；闭包或异步任务要共享可变状态就包一层 `Arc<Mutex<T>>`；真被 `'static` 生命周期逼到墙角，极端情况下甚至能摸出 `Box::leak()`——借用检查器只管有没有悬垂指针和越界，不管内存漏不漏，照样盖一个 `SAFE & COMPILES ✓`。

为了搞清楚这几招到底在机器上吃掉了多少时间，我在同一台 Intel Xeon 6985P-C 上拿 `rustc 1.101.0 -C opt-level=3` 和 `OpenJDK 17.0.21.1` 跑了一个很普通的对照：解析 50 万条管道符分隔的请求日志，按路由汇总延迟，所有版本校验和严格一致（`125748400`），全部用默认 `HashMap::new()` / `new HashMap<>()`。

## 先交代两个自己踩过的测试坑

第一版跑出来的时候，AI 写法 Rust 掉到了 97 ms，看着特别解气。但回头翻代码核账，发现测试本身藏着两个坑：

1. Rust 那边为了顺手打印堆分配次数，在计时二进制里挂了自定义 `#[global_allocator]`，每次分配往两个全局 `AtomicUsize` 里 `fetch_add`。在 x86 上这会编译成 `lock xadd`，350 万次分配硬生生给 Rust 多加了 **15.5 ms** 的原子指令测量税。
2. Java 那边一开始把 `synchronized` 的锁对象写成了方法内的局部变量 `Object lock = new Object()`，HotSpot C2 逃逸分析直接把这把锁消掉了，根本没真进锁路径。

把这两个坑平掉——Rust 改用完全无探针的独立二进制计时（堆分配次数另跑一个计数二进制统计），Java 改用 `static final Object SHARED_LOCK` 防止局部锁逃逸，预热 5 轮 JIT 后取 5 轮最佳——出来的账本比第一版有意思得多：

| 实现方式 | 50 万条最佳耗时 | 堆分配与同步机制 |
| :--- | :--- | :--- |
| 地道借用 Rust（`&str` + 惰性 `split`） | **19.80 ms** | 3 次（748 B，仅 Map 扩容） |
| AI Rust 1（仅字段改 `String`，仍用惰性 `split`） | 38.68 ms | 2,000,003 次（25.2 MB） |
| 共享 `synchronized` 锁 Java 17 | 61.61 ms | 无竞争轻量级锁 / 锁粗化 |
| 朴素 AI 风格 Java 17（`split` + `new`） | **62.25 ms** | TLAB 碰撞指针 + C2 逃逸分析 |
| AI Rust 2（`String` + `split().collect()`） | 63.33 ms | 3,000,003 次（121.2 MB） |
| AI Rust 3（再加 `Mutex`，不额外 clone key） | 75.10 ms | 3,000,004 次（121.2 MB） |
| 典型过编 Rust（`+ route.clone() + Arc<Mutex>`） | **81.47 ms** | 3,500,004 次（131.4 MB） |

## 真正的拐点不在 `String`，在顺手写出来的组合拳

重跑完最反直觉的一行是 **38.68 ms**：如果 AI 只是为了躲 `'a` 生命周期把结构体字段改成 `String`，但解析时依然用惰性迭代器 `line.split('|').next()`，Rust 虽然比地道零拷贝（`19.80 ms`）慢了一倍，但还是稳赢 Java 17（`62.25 ms`）。

真正把它拖下水的，是大模型顺手写出来的一行「Python/Java 习惯代码」：

```rust
// 地道借用：直接切 &str，零临时容器
let mut parts = line.split('|');
let route = parts.next().unwrap();

// AI 常见写法：先 collect 成 Vec 方便按索引取值，字段全转 String 避开 'a
let parts: Vec<&str> = line.split('|').collect();
let route = parts[1].to_string();
```

每条日志 5 个字段，`split('|').collect::<Vec<&str>>()` 会触发 `Vec` 从 `0 -> 4 -> 8` 两次堆扩容，50 万行直接多砸出 100 万次堆分配、总吞吐飙到 121.2 MB，耗时跳到 `63.33 ms`，当场和朴素 Java 17（`62.25 ms`）打平甚至微输。再往共享状态上套一层 `Mutex`，耗时掉到 `75.10 ms`；为了躲借用冲突再在进 Map 前顺手补一句 `ev.route.clone()` 和 `Arc::clone`，直接落到 `81.47 ms`——比地道 Rust 慢了 **4.1 倍**，比同样套了共享锁的 Java 17 慢了 **32%**。

## 为什么会这样？局部梯度碰上了两套完全不同的运行时

从激励上看，大模型在「编译—报错—修代码」的循环里只盯着一件事：用最少改动把 `cargo check` 抹绿。改所有权边界往往要动五六个函数签名、给结构体补生命周期参数；把字段改成 `String`、加 `.clone()` 或者套 `Arc<Mutex<T>>` 只需要改一两行。局部梯度下，模型拿到 `exit code 0` 就算交差。

但机器执行的时候，两边的物理动作完全不一样。

Java 17 里 `new ParsedEvent(...)` 不会去敲操作系统的 `malloc`。HotSpot 给每个线程发了私有缓冲区 **TLAB**，分配短命小对象多数时候只是把指针往前推几字节；C2 逃逸分析确认 `ParsedEvent` 没逃出循环，还可以直接标量替换进寄存器（`String.split("\\|")` 产生的短命数组和子串仍在 TLAB 里分配，但 JDK 17 对单字符分隔符早就不走正则引擎）。再加上 Java 的 `String.hashCode()` 既快又带缓存，面对共享 `static final` 锁在无竞争状态下还能走轻量级锁和锁粗化，所以 `62.25 ms` 和 `61.61 ms` 基本重合在噪声区间内。

AI 妥协出来的 Rust 刚好把这套账反着算。Linux 下默认 `glibc malloc/free` 没有分代年轻代也没有 TLAB，300 万到 350 万次短命堆分配全得老老实实走通用分配器；标准库 `HashMap` 默认用的是防碰撞加密哈希 **SipHash 1-3**，热循环里反复对新拷贝出来的 `String` 算哈希又叠了一层静默税；`Arc` 的原子引用计数和 `Mutex` 的原子 CAS 快路径在编译期就已经写死，再叠加 `ev.route.clone()` 多出来的 50 万次分配，生生比同款不加锁版本多吃掉 18 ms。相当于拿通用分配器加原子计数，手工拼了一个没有碰撞指针、也没有逃逸分析的低配版 GC。至于图里第三格的 `Box::leak()`，日常 CRUD 里模型倒不至于随手乱用，但只要真在 `'static` 绝境下被塞进长生命周期服务的请求路径里，编译照样过，线上内存一路涨到 OOM。

## 把边界也放进同一张账本

这里测的是单线程、5 轮 JIT 预热后、无内存压力的峰值吞吐，恰恰落在 HotSpot C2 最舒服的区间里。如果把 Rust 默认分配器换成 `mimalloc` 或 `jemalloc`，63 ms 和 81 ms 那几档能往下压一截，但和零拷贝借用的 `19.80 ms` 依然隔着数量级，多余的 `Arc` 原子计数和锁也消不掉。

反过来，就算 AI 写得糙，Rust 在另一些地方账本依然占便宜：几 MB 的边缘 CLI 或 Serverless 小工具扛不住 JVM 的冷启动和常驻内存；对 P99/P999 长尾延迟敏感的服务要躲 GC 停顿；而且 `Option`、`Result` 和穷举 `match` 至少能在编译期把 AI 最爱犯的空指针和吞异常拦下来——Java 吞吐好看，半夜甩个 `NullPointerException` 也是常事。

如果团队平时主要是 CRUD 和数据胶水、也没打算花精力 review 所有权边界，直接让 AI 写 Java 或 Go 往往更省心，那两套运行时本来就是为了兜住写得不算精致的对象分配代码而打磨出来的。真要用 AI 写 Rust，review PR 时盯紧热路径搜三样东西最管用：`.clone()`、无意义的 `.collect::<Vec<_>>()`，以及不该出现在循环里的 `Arc<Mutex>`。
