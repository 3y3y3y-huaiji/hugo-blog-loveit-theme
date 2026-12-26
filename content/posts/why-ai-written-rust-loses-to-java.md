+++
title = "Rust 的性能余量是怎么花光的：50 万行日志聚合的成本拆解"
date = 2026-12-25T17:30:00+08:00
draft = false
author = "安卓人"
authors = ["安卓人"]
images = ["images/posts/ai-vs-rust-borrow-checker.jpg"]
description = "基于 50 万行无插桩日志聚合实测：只把字段写成 String 的 Rust（38.68 ms）仍比 Java 17（62.25 ms）快约 38%；真正抹平差距的是 collect::<Vec<&str>>()，真正落到后面的则是单线程 Mutex 与 clone()。"
summary = "本来想测测 AI 风格 Rust 到底比 Java 17 慢多少，结果先在自己的 CountingAlloc 上翻了车。返工拆成 7 组阶梯数据后，看到的账本比想象中具体得多。"
tags = ["Rust", "Java", "AI", "性能", "编译器"]
categories = ["工程思考"]
+++

本来我只是想把一个常被争论的问题钉死在数据上：如果用 AI 最顺手、最省心的方式写一段 Rust，和同逻辑的 Java 17 放在同一台机器上跑，到底会输多少？

结果刚把实验台搭起来，我就先在自己的测量工具上绊了一跤。

第一轮跑的时候，我图省事，在全局挂了一个 `#[global_allocator]` 的 `CountingAlloc`，想顺便用 `AtomicUsize::fetch_add` 把分配次数一起数出来；核对基线才发现，x86 上光这个原子自增就硬生生塞进了 `8.1–15.5 ms` 的噪声。整批数据直接作废，返工拆成两套构建：耗时全部来自完全无插桩的二进制，分配次数和字节数单独交给 `bench_alloc_only` 去数。

测试跑在 `Intel(R) Xeon(R) 6985P-C`（2 vCPU）上，对比 `rustc 1.101.0 (4fe83d837 2026-12-22)`（`-C opt-level=3`）与 `OpenJDK 17.0.21.1`（5 轮 JIT 预热后取 5 轮最快值与中位数）：解析 50 万行 `ts|route|region|status|latency` 日志，用默认 `HashMap::new()` / `new HashMap<>()` 按 `route` 累加 `latency`，所有变体校验和严格对齐 `125748400`。

![AI 绕过 Rust 借用检查器的经典写法](/images/posts/ai-vs-rust-borrow-checker.webp)

数据干净以后，排成一张 7 行的阶梯表，反倒比我原本预设的剧情更有意思：

| 实现变体 | 最快耗时 | 中位耗时 | 分配次数 | 分配字节 |
| --- | ---: | ---: | ---: | ---: |
| 惯用 `&str` Rust：惰性 <code>split('&#124;').next()</code> 零拷贝 | 19.80 ms | 20.03 ms | 3 | 748 B |
| AI Rust 1：仅 `String` 字段，仍惰性 <code>split('&#124;').next()</code> | 38.68 ms | 39.35 ms | 2,000,003 | 25.2 MB |
| Java 17：`static final Object SHARED_LOCK` 共享 `synchronized` | 61.61 ms | 64.69 ms | TLAB 未计 | TLAB 未计 |
| Java 17：普通 AI 写法 <code>split("\\&#124;")</code> + `new ParsedEvent` | 62.25 ms | 64.80 ms | TLAB 未计 | TLAB 未计 |
| AI Rust 2：`String` + <code>split('&#124;').collect::&lt;Vec&lt;&amp;str&gt;&gt;()</code> | 63.33 ms | 64.52 ms | 3,000,003 | 121.2 MB |
| AI Rust 3：AI Rust 2 + `Mutex`，无 `route.clone()` | 75.10 ms | 76.53 ms | 3,000,004 | 121.2 MB |
| AI Rust 4：AI Rust 3 + `ev.route.clone()` + `Arc<Mutex>` | 81.47 ms | 83.91 ms | 3,500,004 | 131.4 MB |

顺着 Rust 这一列往下扫：`19.80 ms -> 38.68 ms -> 63.33 ms -> 75.10 ms -> 81.47 ms`。

所有 Rust 变体都背着同样的默认哈希函数 SipHash 1-3，连最快的 `19.80 ms` 零拷贝基线也不例外。所以从头到尾拉开 `4.1` 倍的落差，账算不到哈希头上[^1]。它更像一份消费清单——记录了 Rust 原本非常宽裕的性能余量，是被哪几行平平无奇的代码一口一口花光的。

## 从 `19.80 ms` 到 `38.68 ms`：没输，但先交了一半学费

起点是惯用写法：全程借用原输入切片，拿惰性迭代器一列列往下切，不造中间容器，也不把字符串拷进堆里。

```rust
let mut map: HashMap<&str, u64> = HashMap::new();
for line in input.lines() {
    let mut parts = line.split('|');
    let _ts = parts.next().unwrap();
    let route = parts.next().unwrap();
    let _region = parts.next().unwrap();
    let _status = parts.next().unwrap();
    let latency: u64 = parts.next().unwrap().parse().unwrap();
    *map.entry(route).or_insert(0) += latency;
}
```

50 万行跑完，最快 `19.80 ms`，总共只发生了 `3` 次分配，`748 B`。这就是 Rust 刚上场时手里攥着的底牌：比 Java 17 的 `62.25 ms` 快出三倍有余。

接下来把结构体里的四个字段从 `&str` 换成独立所有权的 `String`，但依然保留惰性 `split('|').next()`——这就是表里的 `AI Rust 1`。这一步实在太常见了，不管是初学者还是模型，只要不想在函数签名和结构体上跟生命周期参数较劲，第一反应都是让数据自己拥有内存。

代价立刻体现在分配器上：分配次数从 `3` 跳到 `2,000,003`，总量变成 `25.2 MB`，最快耗时直接翻倍，从 `19.80 ms` 来到 `38.68 ms`（中位 `39.35 ms`），多花了 `18.88 ms`。

不过话说回来，**`38.68 ms` 依然赢了 Java 17（`62.25 ms`）大约 38%。** 如果问题只停在“把字段全写成 `String`，Rust 会不会输给 Java”，那答案其实是不会。

## 真正的拐点：随手一行 `.collect::<Vec<&str>>()`

余量真正归零，是在 `AI Rust 2`。

这一版和 `AI Rust 1` 相比，结构体没动，锁也没加，唯一的变化就是把惰性取列改成了 `split('|').collect::<Vec<&str>>()`。很多人写惯了 Python 或 JS，习惯先切成数组再按 `cols[0]`、`cols[1]` 下标取值，可读性看着挺顺眼。

结果耗时从 `38.68 ms` 一下窜到 `63.33 ms`（中位 `64.52 ms`），刚好撞上 Java 17 的 `62.25 ms`（中位 `64.80 ms`）——单看中位数，两边其实是统计意义上的平手，Rust 甚至还快了 `0.28 ms`。这一行便利写法就吃掉了 `24.65 ms`。

账其实很好算：未指定容量的 `Vec<&str>` 从 `0` 起步，每行要装 5 个切片，必然触发 `0 -> 4 -> 8` 两次扩容。单行额外申请 `64 + 128 = 192 B`，乘上 50 万行，就是多出来的 `1,000,000` 次堆分配和 `96.0 MB` 分配量。加上前面 `String` 的开销，总账来到 `3,000,003` 次分配、`121.2 MB`。

## 真正反超的那两步：锁和克隆是怎么溜进热路径的

再往下，才是 Rust 明确落到 Java 17 后面的地方。把最重的一档 `AI Rust 4` 完整摆出来看：

```rust
struct ParsedEvent {
    ts: String,
    route: String,
    region: String,
    status: String,
    latency: u64,
}

let map = Arc::new(Mutex::new(HashMap::<String, u64>::new()));
for line in input.lines() {
    let cols: Vec<&str> = line.split('|').collect();
    let ev = ParsedEvent {
        ts: cols[0].to_string(),
        route: cols[1].to_string(),
        region: cols[2].to_string(),
        status: cols[3].to_string(),
        latency: cols[4].parse().unwrap(),
    };
    // 实测中配合 black_box(&ev) 保留活跃度，防止死代码消除
    let mut guard = map.lock().unwrap();
    *guard.entry(ev.route.clone()).or_insert(0) += ev.latency;
}
```

把这两项分开记账，各自的价格清清楚楚：

先只包上单线程 `Mutex`、但不做 `ev.route.clone()`（`AI Rust 3`），分配次数几乎不变（`3,000,004`，多出的 1 次就是锁包装本身，总字节仍在 `121.2 MB`），但最快耗时从 `63.33 ms` 跳到 `75.10 ms`（中位 `76.53 ms`）。单线程循环里没有任何竞争，光这一把锁就烧掉了 `11.77 ms`，折合每轮约 `23.5 ns`。

然后再把 `ev.route.clone()` 和 `Arc<Mutex>` 加上（`AI Rust 4`），分配次数又往上垫了 `500,000` 次，字节数升到 `131.4 MB`（`+10.2 MB`），最快耗时停在 `81.47 ms`（中位 `83.91 ms`），再多花 `6.37 ms`。到这里，它比惯用 Rust 慢了 `4.1` 倍，按最快耗时比 Java 17 慢了 `31%–32%`（对无锁版 `62.25 ms` 慢约 31%，对 `SHARED_LOCK` `61.61 ms` 慢约 32%；按中位数对无锁版 `64.80 ms` 慢约 29.5%）。

说实话，如果你让现在的 LLM 从零写一个 15 行的单线程日志统计脚本，它通常不会无缘无故塞个 `Arc<Mutex>` 进来。真实项目里，这类写法大多是在代码**跨边界演进**时慢慢长出来的：原本上下文里挂着异步任务、回调或闭包，为了让借用检查器和 `Send + Sync` 顺利放行，最省事的修复就是把局部状态套进 `Arc<Mutex<...>>`；下游代码又同时需要 `ev.route` 和 `HashMap` 的键，顺手补一个 `.clone()` 就能编译通过。等原型一路演进成服务，只要测试全绿、编译器安静，这些防御性包装就很难再被注意到。

## 等价的 Java 写法为什么没有跟着塌

再回头看 Java 17 那边。下面这段刻意加了共享锁 `SHARED_LOCK`（去掉 `synchronized` 就是 `62.25 ms` 的普通写法）：

```java
class Bench {
    record ParsedEvent(String ts, String route, String region, String status, long latency) {}

    static final Object SHARED_LOCK = new Object();

    static Map<String, Long> run(List<String> lines) {
        Map<String, Long> map = new HashMap<>();
        for (String line : lines) {
            String[] cols = line.split("\\|");
            ParsedEvent ev = new ParsedEvent(cols[0], cols[1], cols[2], cols[3], Long.parseLong(cols[4]));
            synchronized (SHARED_LOCK) {
                map.merge(ev.route(), ev.latency(), Long::sum);
            }
        }
        return map;
    }
}
```

纸面上看，`split("\\|")`、`new ParsedEvent`、再来一个跨方法的 `synchronized`，怎么想都不便宜。但实测最快 `61.61 ms`（中位 `64.69 ms`），甚至比没有锁的 `62.25 ms`（中位 `64.80 ms`）还快出 `0.64 ms`——这点倒挂正落在 5 轮实测的抖动噪声里，但也足够说明 HotSpot 17 几乎把这把锁的开销吃干抹净了。

分配这头，Linux 下 Rust 默认委托系统 `glibc malloc/free`；每次新建 `String`、`Vec` 扩容、`clone()`，都得实打实走一趟分配器路径——就像每拿一个小纸箱都要填单子去仓库窗口领，用完再逐个退回去。HotSpot 17 的 TLAB（线程本地分配缓冲）则是提前领好一整叠纸箱搁在手边，bump-pointer 分配只是把指针往后推一格；加上 C2 逃逸分析的标量替换，编译器发现短命的 `ParsedEvent` 不会跑出循环，很多 `ParsedEvent` 实例干脆连堆都不落[^2]。

分割这头，JDK 17 对 `split("\\|")` 这种单字符转义走了非正则快路径，并没有真的把整套正则引擎抬出来跑一遍。

至于那把锁，差异更直接：单线程里的 `std::sync::Mutex` 哪怕屋里根本没有别人，用户态原子 CAS 还是得老老实实走完——反锁、确认、解锁循环 50 万遍，就是 `11.77 ms`；HotSpot 17 对无竞争的 `synchronized` 用了轻量级锁和锁粗化，把这层空转压得很薄[^3]。

## 能买回多少，买不回多少

把分配器换成 `mimalloc` / `jemalloc`，或者把哈希换成 `FxHash` / `ahash`，确实能把总耗时压下去不少。但它们改变的是单次操作的单价，不会消除那 `3,500,004` 次分配请求和多余的原子指令。

同样也得把这份测试的边界说清楚：它测的是单线程、5 轮预热完成、内存宽裕条件下的 C2 甜点区吞吐。一旦离开这个区间——比如 CLI 或 Serverless 冷启动、卡得很死的常驻内存上限、不能容忍 GC 抖动的尾延迟，或者编译期就想靠 `Option` / `Result` / `match` 把错误分支焊死——Rust 本来的底牌并不会因为这组单线程吞吐测试而打折[^4]。

看完这 7 行数字，我反而不太关心“AI 写 Rust 会不会输给 Java”这种大命题了。Rust 给的不是保底速度，而是一段足够宽裕的余量——真正值得留心的，只是别在热路径上随手把这段余量花成编译器刚好安静的模样。

[^1]: SipHash 1-3 为所有 Rust 变体共担（对比 Java 的非密码学 `String.hashCode()` 可能带来一小段固定底噪），因此它无法解释 Rust 内部 `4.1` 倍的差距；Java 的 `String.hashCode()` 也仅在复用同一 `String` 实例时才会命中缓存，本任务每行都会切出新字符串，因此拉开 `4.1` 倍落差的主因不是哈希函数。
[^2]: Linux 下 Rust 默认委托系统 `glibc malloc/free`；JVM 则采用 TLAB bump-pointer 分配与 C2 标量替换。此外，`Box::leak()` 在 Rust 中同样是 Safe API，能够通过借用检查器，也属于编译通过但运行期永久泄漏内存的常见绕过手法。
[^3]: Rust `std::sync::Mutex` 在无竞争路径上仍执行原子操作；本实验 Java 变体刻意使用 `static final Object SHARED_LOCK`，用于防止 C2 因锁对象未逃逸而直接做锁消除。
[^4]: 除冷启动、RSS 内存上限与无 GC 尾延迟外，编译期通过 `Option`/`Result`/`match` 强制处理错误分支，也是这类纯吞吐微基准无法体现的 Rust 结构性优势。
