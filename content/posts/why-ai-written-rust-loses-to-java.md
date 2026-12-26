+++
title = "Rust 的性能余量是怎么花光的：50 万行日志聚合的成本拆解"
date = 2026-12-25T17:30:00+08:00
draft = false
author = "安卓人"
authors = ["安卓人"]
images = ["images/posts/ai-vs-rust-borrow-checker.jpg"]
description = "基于 50 万行无插桩日志聚合实测：即便把字段全写成 String，Rust（38.68 ms）仍比 Java 17（62.25 ms）快约 38%；真正抹平差距的是 collect::<Vec<&str>>()，而真正反超的是单线程 Mutex 与 clone()。"
summary = "把 50 万行日志聚合拆成 7 个阶梯变体，逐层记账：零拷贝切片、String 分配、Vec 扩容、单线程锁与 clone() 各自花了多少毫秒，以及为什么 HotSpot 17 能吸收等价的 Java 写法。"
tags = ["Rust", "Java", "AI", "性能", "编译器"]
categories = ["工程思考"]
+++

如果把一段日志聚合代码的字段全换成独立所有权的 `String`，Rust 还能跑过 Java 17 吗？

答案是能，而且快不少。在 50 万行日志解析实测里，只把借用切片改成 `String` 字段、但保留惰性 `split('|').next()` 的 Rust 版本，最快耗时 `38.68 ms`；同机器上带 5 轮 JIT 预热的 Java 17 普通写法是 `62.25 ms`。即便多了 200 万次堆分配，朴素 `String` 版 Rust 依然领先约 38%。

这篇笔记不讨论“AI 会不会写 Rust”。它只记录一件更具体的问题：**Rust 的性能余量到底在哪里，又是哪几行常见的写法，一层一层把这段余量花光的。**

## 实验台与一次测速返工

测试环境：`Intel(R) Xeon(R) 6985P-C`（2 vCPU），`rustc 1.101.0 (4fe83d837 2026-12-22)`（`-C opt-level=3`），`OpenJDK 17.0.21.1`。

任务是解析 50 万行 `ts|route|region|status|latency` 日志，按 `route` 对 `latency` 求和。所有变体均使用默认哈希表（`HashMap::new()` / `new HashMap<>()`），输出校验和全部一致：`125748400`。Java 侧先做 5 轮 JIT 预热，再取 5 轮实测的最快值与中位数。

记录数据时先踩了一个测量坑。第一轮为了同步统计分配次数，我挂了 `#[global_allocator]` 的 `CountingAlloc`，在每次分配里做 `AtomicUsize::fetch_add`。跑完核对基线时发现，x86 上仅原子自增就注入了 `8.1–15.5 ms` 的噪声。那批数据全部作废。最终结果拆成两套构建：耗时全部来自完全无插桩的二进制，分配次数和分配字节数单独由 `bench_alloc_only` 构建统计。

![AI 绕过 Rust 借用检查器的经典写法](/images/posts/ai-vs-rust-borrow-checker.webp)

## 七组数据总览

| 实现变体 | 最快耗时 | 中位耗时 | 分配次数 | 分配字节 |
| --- | ---: | ---: | ---: | ---: |
| 惯用 `&str` Rust：惰性 `split('\|').next()` 零拷贝 | 19.80 ms | 20.03 ms | 3 | 748 B |
| AI Rust 1：仅 `String` 字段，仍惰性 `split('\|').next()` | 38.68 ms | 39.35 ms | 2,000,003 | 25.2 MB |
| Java 17：`static final Object SHARED_LOCK` 共享 `synchronized` | 61.61 ms | 64.69 ms | TLAB 未计 | TLAB 未计 |
| Java 17：普通 AI 写法 `split("\\|")` + `new ParsedEvent` | 62.25 ms | 64.80 ms | TLAB 未计 | TLAB 未计 |
| AI Rust 2：`String` + `split('\|').collect::<Vec<&str>>()` | 63.33 ms | 64.52 ms | 3,000,003 | 121.2 MB |
| AI Rust 3：AI Rust 2 + `Mutex`，无 `route.clone()` | 75.10 ms | 76.53 ms | 3,000,004 | 121.2 MB |
| AI Rust 4：AI Rust 3 + `ev.route.clone()` + `Arc<Mutex>` | 81.47 ms | 83.91 ms | 3,500,004 | 131.4 MB |

顺着 Rust 这一列往下看，成本阶梯非常清楚：**`19.80 ms -> 38.68 ms -> 63.33 ms -> 75.10 ms -> 81.47 ms`**。所有 Rust 变体都背着同样的默认哈希函数 SipHash 1-3，但 `19.80 ms` 的零拷贝基线也包含这一项成本。因此，从 `19.80 ms` 到 `81.47 ms` 的 4.1 倍落差，不是哈希函数造成的[^1]。

## 成本账本：优势是在哪一步归零的

### 1. 零拷贝基线：`19.80 ms`（`3` 次分配，`748 B`）

惯用 Rust 借用原输入切片，全程只做惰性分割，不创建中间容器或独立所有权的字符串：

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

这是 Rust 相对 Java 17 最原始的性能余量：比 `62.25 ms` 快超过三倍，分配几乎为零。

### 2. 第一笔支出：`String` 字段（`+18.88 ms`，`+2,000,000` 次分配，`+25.2 MB`）

`AI Rust 1` 保留惰性 `split('|').next()`，只是把四个字段从 `&str` 改成 `String`。这一步很常见——写结构体或跨函数传值时，模型和初学者都倾向于让结构体直接持有数据所有权，省掉生命周期参数。

代价是分配次数从 `3` 跳到 `2,000,003`，分配总量升至 `25.2 MB`，最快耗时从 `19.80 ms` 翻倍到 `38.68 ms`（中位 `39.35 ms`）。尽管如此，此时 Rust 仍领先 Java 17（`62.25 ms`）约 38%。

### 3. 拐点：`split('|').collect::<Vec<&str>>()`（`+24.65 ms`，`+1,000,000` 次分配，`+96.0 MB`）

真正的分水岭不在 `String`，而在随手写出的 `.collect::<Vec<&str>>()`。

`AI Rust 2` 相比 `AI Rust 1` 只改了取列方式，结果最快耗时从 `38.68 ms` 跳到 `63.33 ms`（中位 `64.52 ms`），直接与 Java 17（最快 `62.25 ms`、中位 `64.80 ms`）持平。

账目很清楚：`Vec<&str>` 默认容量为 `0`，装入 5 个切片时发生 `0 -> 4 -> 8` 两次扩容。单行额外分配 `64 + 128 = 192 B`，50 万行合计多出 `1,000,000` 次分配和 `96.0 MB` 分配量。只凭这一行便利写法，Rust 的领先余量就基本归零了。

### 4. 反超：`Mutex` 与 `Arc<Mutex>` + `ev.route.clone()`

只有在所有权或共享状态摩擦升级、引入锁和额外克隆时，Rust 才明确输给 Java 17。完整形态的 `AI Rust 4` 长这样：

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
    let mut guard = map.lock().unwrap();
    *guard.entry(ev.route.clone()).or_insert(0) += ev.latency;
}
```

逐项剥离这两笔支出：

- **`AI Rust 3`（加入单线程 `Mutex`，去掉 `ev.route.clone()`）**：最快耗时从 `63.33 ms` 升至 `75.10 ms`（中位 `76.53 ms`），分配次数为 `3,000,004`，字节数仍为 `121.2 MB`。单线程循环里的无竞争锁操作多花了 `11.77 ms`，折合每轮约 `23.5 ns`。
- **`AI Rust 4`（再加入 `ev.route.clone()` 和 `Arc<Mutex>`）**：最快耗时升至 `81.47 ms`（中位 `83.91 ms`），多出 `6.37 ms`、`500,000` 次分配和 `10.2 MB` 字节（总计 `3,500,004` 次分配、`131.4 MB`）。相比惯用 Rust 慢 `4.1` 倍，比 Java 17 慢 `31%–32%`。

当然，如果你让现代 LLM 从零写一个单线程日志统计脚本，它通常不会无缘无故塞进 `Arc<Mutex>`。真实项目里，`AI Rust 3/4` 这类写法往往出现在跨边界演进的时候：上下文里原本就有异步任务、回调或闭包，AI 为了让 `cargo check` 快速通过，会把局部状态包进 `Arc<Mutex<...>>`；下游又同时需要字段值和 `HashMap` 的键，于是顺手补上 `.clone()`。等代码从原型一路重构成服务，只要功能测试通过、编译器不报错，这些防御性包装就很容易留在热路径上。

## 为什么等价的 Java 写法没有塌

对照来看 Java 17 的 `SHARED_LOCK` 变体（去掉 `synchronized` 即为 `62.25 ms` 的普通写法）：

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

直觉上，`split("\\|")`、`new ParsedEvent` 和共享 `synchronized` 叠加在一起，开销应该不小。但实测最快耗时为 `61.61 ms`（中位 `64.69 ms`），与无锁版 `62.25 ms`（中位 `64.80 ms`）几乎没有差别。

原因在于运行时机制的差异：

- **分配成本**：Linux 下 Rust 默认走系统 `glibc malloc/free`，每一次 `String`、`Vec` 扩容和 `clone()` 都会实际进入分配器路径；HotSpot 17 使用 TLAB（线程本地分配缓冲）做 bump-pointer 分配，配合 C2 逃逸分析的标量替换，短命的 `ParsedEvent` 甚至未必落到堆上[^2]。
- **字符串分割**：JDK 17 对 `split("\\|")` 这类单字符转义走了非正则快路径，没有触发完整的正则引擎开销。
- **无竞争锁**：Rust `std::sync::Mutex` 在无竞争时仍执行用户态原子 CAS 操作，50 万次循环累计 `11.77 ms`；HotSpot 17 对无竞争的 `synchronized` 应用轻量级锁和锁粗化，把这块成本压得很低[^3]。

## 边界与结论

换用 `mimalloc` / `jemalloc` 分配器，或换成 `FxHash` / `ahash`，确实能显著改善分配与哈希耗时，但它们不会消除 `3,500,004` 次分配请求和多余的原子操作指令本身。

同时，这个基准测试本身也有明确的适用边界：它测的是单线程、5 轮预热完成、内存充裕的 C2 甜点区吞吐。脱离这个区间——例如 CLI 或 Serverless 冷启动、严格的常驻内存上限、GC 敏感的尾延迟，以及编译期错误处理约束——Rust 的结构性优势并不受上述写法影响[^4]。

把整张表合起来看，结论其实很朴素：

1. `String` 本身不会让 Rust 输给 Java 17（`38.68 ms` vs `62.25 ms`）。
2. 每行一次未预分配的 `split('|').collect::<Vec<&str>>()` 就足以把领先优势全部吃掉（`63.33 ms`）。
3. 只有在叠加 `Mutex`、`Arc<Mutex>` 和多余 `.clone()` 后，Rust 才会落到 Java 17 后面（`75.10–81.47 ms`）。

Rust 的性能不是选了这门语言就自动到手的，它更像一段需要靠零拷贝和惰性迭代器保住的余量，顺手加上几次堆分配和无意义同步，很快就会花光。

[^1]: Java 的 `String.hashCode()` 不是密码学哈希，但仅在复用同一 `String` 实例时才会命中缓存；本任务每行都会切出新字符串，因此拉开 4.1 倍差距的主因不是哈希函数。
[^2]: Linux 下 Rust 默认委托系统 `glibc malloc/free`；JVM 则采用 TLAB bump-pointer 分配与 C2 标量替换。此外，`Box::leak()` 在 Rust 中同样是 Safe API，能够通过借用检查器，也属于编译通过但运行期永久泄漏内存的常见绕过手法。
[^3]: Rust `std::sync::Mutex` 在无竞争路径上仍执行原子操作；本实验 Java 变体刻意使用 `static final Object SHARED_LOCK`，用于防止 C2 因锁对象未逃逸而直接做锁消除。
[^4]: 除冷启动、RSS 内存上限与无 GC 尾延迟外，编译期通过 `Option`/`Result`/`match` 强制处理错误分支，也是这类纯吞吐微基准无法体现的 Rust 结构性优势。
