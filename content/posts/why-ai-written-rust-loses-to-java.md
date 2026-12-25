+++
title = "为什么 AI 写的 Rust，经常跑不过 AI 写的 Java"
date = 2026-12-25T17:30:00+08:00
draft = false
author = "安卓人"
authors = ["安卓人"]
images = ["images/posts/ai-vs-rust-borrow-checker.jpg"]
description = "用 50 万行无插桩日志聚合实测：AI 为了让 cargo check 变绿顺手塞进的 String、collect() 和 Arc<Mutex>，是怎么一步步把 Rust 写得比 Java 17 还慢 31%–32% 的。"
summary = "借用检查器逼出的不是零成本抽象，而是 .clone()、collect() 和 Arc<Mutex>。测了一遍 50 万行日志聚合——顺便记下我自己先挂原子计数器翻的那次车。"
tags = ["Rust", "Java", "AI", "性能", "编译器"]
categories = ["工程思考"]
+++

现在随便点开一个 LLM 刚“重写”完的 Rust 小工具，README 往往写得像发布会 PPT——仿佛只要喊一句“Rewrite It in Rust”，性能就能原地起飞。

我原本打算写一篇抓现行的吐槽文，证明 AI 写出来的 Rust 根本不像人类高手写的 Rust。结果在实验台上刚开跑，我先自己翻了车。

最早为了数清楚内存分配，我偷懒在程序里挂了个 `#[global_allocator]`，套了一层 `CountingAlloc`，每次分配顺手做一次 `AtomicUsize::fetch_add`。跑完一看数字不对劲：这哪是在测速，分明是把电子秤焊在了百米运动员的脚踝上，光原子计数的开销就在 x86 上平白多灌了 8.1 到 15.5 ms 的噪声。数据当场作废。最后乖乖拆成两套构建：耗时全部用完全无插桩的二进制裸跑，分配次数和字节数则交给独立的 `bench_alloc_only` 去数。

![AI 绕过 Rust 借用检查器的经典写法](/images/posts/ai-vs-rust-borrow-checker.webp)

台子重新搭好，规则极简：在 `Intel(R) Xeon(R) 6985P-C` 双核 vCPU 机器上，用 `rustc 1.101.0 (4fe83d837 2026-12-22)` 开启 `-C opt-level=3`，对比 `OpenJDK 17.0.21.1`。任务是解析 50 万行 `ts|route|region|status|latency` 日志，按 `route` 累加 `latency`。所有变体都只用最朴素的默认 `HashMap::new()` 或 `new HashMap<>()`，全部校验和均为 `125748400`；Java 侧按常规做法先做 5 轮 JIT 预热，再取 5 轮最快与中位成绩。

跑出来的 7 组数据，排成一排相当有喜剧效果：

| 实现变体 | 最快耗时 | 中位耗时 | 分配次数 | 分配字节 |
| --- | ---: | ---: | ---: | ---: |
| 惯用 `&str` Rust：惰性 `split('\|').next()` 零拷贝 | 19.80 ms | 20.03 ms | 3 | 748 B |
| AI Rust 1：仅 `String` 字段，仍惰性 `split('\|').next()` | 38.68 ms | 39.35 ms | 2,000,003 | 25.2 MB |
| Java 17：`static final Object SHARED_LOCK` 共享 `synchronized` | 61.61 ms | 64.69 ms | TLAB 未计 | TLAB 未计 |
| Java 17：普通 AI 写法 `split("\\|")` + `new ParsedEvent` | 62.25 ms | 64.80 ms | TLAB 未计 | TLAB 未计 |
| AI Rust 2：`String` + `split('\|').collect::<Vec<&str>>()` | 63.33 ms | 64.52 ms | 3,000,003 | 121.2 MB |
| AI Rust 3：AI Rust 2 + `Mutex`，无 `route.clone()` | 75.10 ms | 76.53 ms | 3,000,004 | 121.2 MB |
| AI Rust 4：AI Rust 3 + `ev.route.clone()` + `Arc<Mutex>` | 81.47 ms | 83.91 ms | 3,500,004 | 131.4 MB |

最底下那一行就是我最喜欢的节目效果。拿它去生成一份标准的 AI 开源项目 README 卡片，大概会长这样：

> - **Blazingly Fast** —— 实际耗时 81.47 ms，比同机器的 Java 17 慢了 31%–32%
> - **Zero-Cost Abstractions** —— 50 万行数据触发 3,500,004 次 `malloc/free`
> - **Fearless Concurrency** —— 单线程循环里，老老实实上锁 50 万次
> - **Memory Safe** —— 全靠把生命周期涂满 `String` 和 `clone()` 蒙混过关

这四倍多的差距，不是 `rustc` 退化了，也不是 SipHash 背大锅。Rust 默认哈希确实是带一点防碰撞成本的 SipHash 1-3，但那 19.80 ms 的冠军组同样背着它跑完全程——它是恒定的背景税，不是把耗时一路顶到 81.47 ms 的元凶[^1]。真正的事故现场，全在代码里一行一行攒出来的。

## 为什么 `cargo check` 一绿，账单就开始爆炸

先看两种写法的骨架。惯用 Rust 长这样，借用检查器看得眉清目秀：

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

而大模型为了绕开烦人的生命周期报错，本能反应是“别借用了，全给我转成拥有所有权的 `String`；切片别算了，直接 `.collect::<Vec<&str>>()`；共享状态报错？上 `Arc<Mutex<...>>` 再补一个 `.clone()`”。毕竟对它来说，`cargo check` 变绿那一刻，奖励函数就已经提前开香槟了。于是我们收获了 AI Rust 4：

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

第一刀是 `String` 字段。AI Rust 1 仅仅把借用切片换成了四个 `String`，即便还留着惰性 `split('|').next()`，分配次数也从 3 次瞬间飙到 2,000,003 次，耗时直接翻倍到 38.68 ms。

第二刀是最冤枉的 `collect::<Vec<&str>>()`。光看语法人畜无害，但 `Vec<&str>` 默认从容量 `0` 起步，塞进 5 列要经历 `0 -> 4 -> 8` 两次扩容。每读一行日志，它都要把 4 格的纸箱倒腾进 8 格的新箱子里。单行白占 `64 + 128 = 192 B`，50 万行就是多出来的 1,000,000 次分配和 96.0 MB 搬运费，直接把耗时推到 63.33 ms，中位 64.52 ms，跟同台竞技的 Java 17 打了个平手。

## Java 17 为什么没塌，而 Rust 自己锁死了自己

再看 Java 17 这边，下面这段对应表格里的 `SHARED_LOCK` 共享锁变体（去掉 `synchronized` 就是那行 62.25 ms 的普通 AI 写法，中位数差 0.11 ms，基本在测量波动内）：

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

按直觉，又是 `split("\\|")` 又是 `new ParsedEvent` 又是 `synchronized`，Java 怎么也得慢成幻灯片吧？结果它稳稳停在 61.61–62.25 ms。原因很现实：在 HotSpot 17 眼里，TLAB 分配就像在自己工位抽屉里扯一张便利贴，C2 逃逸分析标量替换完更是连抽屉都懒得开，那个 `ParsedEvent` 压根没落到堆上；就连看似吓人的 `split("\\|")`，JDK 17 对单字符转义也早就走了非正则快路径[^2]。

反观 AI Rust 4，在 Linux 默认的 `glibc malloc/free` 上硬生生跑出了 350 万次堆分配与释放，体感上就像每写一个字都要穿外套下楼，去大厅窗口排队领号、盖章、再排队注销。更别提最后两刀：

- 加了一把单线程 `Mutex` 后，AI Rust 3 耗时从 63.33 ms 跳到 75.10 ms，多出 11.77 ms，折合每轮约 23.5 ns。整层楼就你一个人上班，每次倒水都要反锁防盗门。一趟看似免费，跑 50 万趟，光拧锁舌就把 11.77 ms 花没了。与此同时，HotSpot 17 的无竞争 `synchronized` 靠轻量级锁和锁粗化几乎没怎么疼[^3]。
- 最后补上一手 `ev.route.clone()` 和 `Arc<Mutex>`，AI Rust 4 再添 6.37 ms、50 万次分配和 10.2 MB 内存，最终定格在 81.47 ms。比惯用 Rust 慢 4.1 倍，比带锁的 Java 17 慢 31%–32%。

先别急着帮 Java 开香槟。换上 `mimalloc` 或 `jemalloc`、配上 `FxHash` 或 `ahash`，确实能把分数救回来不少——但它们治标不治本，消不掉那 350 万次分配和无意义的原子指令。而且这一轮刚好卡在单线程、5 轮预热、无内存压力的 C2 甜点区；真到冷启动敏感、内存卡死或盯尾延迟的线上环境，Rust 依然稳赢[^4]。

所以，下次再有人把一份 LLM 刚“重写”完的 Rust 仓库甩进群里，顺手贴上四枚发光的火箭徽章时，你大可以直接问一句：行，先让我看一眼 `cargo check` 是靠什么变绿的——你到底是在写 Rust，还是在拿 `rustc` 给 `glibc` 跑压力测试？

[^1]: Java 的 `String.hashCode()` 非密码学算法，但仅在复用同一 `String` 实例时才会命中缓存；本任务每行都是新切出的字符串，真正拉开 4 倍差距的不是哈希函数。
[^2]: Linux 下 Rust 默认委托系统 `glibc malloc/free`；JVM 则采用 TLAB bump-pointer 线程本地指针递增分配，配合 C2 标量替换把短命对象拆成寄存器变量。另外 `Box::leak()` 在 Rust 里同样属于 Safe API，在借用检查器看来完全合法，也是 AI 绕过生命周期时常见的“编译通过但运行埋雷”手法。
[^3]: Rust `std::sync::Mutex` 无竞争时仍执行用户态 futex CAS 原子操作；本实验 Java 变体刻意用 `static final Object SHARED_LOCK`，正是为了防止 C2 判定锁对象未逃逸而直接消锁。
[^4]: 除了 CLI/Serverless 冷启动、常驻内存占用与无 GC 尾延迟外，编译期靠 `Option`/`Result`/`match` 强制兜底错误处理，也是这类纯吞吐微基准测不出来的 Rust 结构性优势。
