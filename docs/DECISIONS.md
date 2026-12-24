**何时读我**：准备替换部署方式、主题来源、写作链路、版本策略或文档门禁前，先确认哪些决定不可回退。
**单一事实来源**：架构约束总览见 [AGENTS.md](../AGENTS.md)；具体配置以 `hugo.toml`、`.github/workflows/` 与 `package.json` 为准。
**维护边界**：每条 ADR 只用三句话写清「决定 / 原因 / 禁止回退的方案」；新增重大决策追加编号，不删除旧 ADR。

# 架构决策记录（ADR）

## ADR-01：部署固定走 Cloudflare Pages Git 集成（已由 ADR-08 演进替代） {#adr-01}

- **决定**：`main` 合并后由 Cloudflare Pages 的 Git 集成执行 `hugo --gc --minify` 并发布 `public/`；仓库不保存 Cloudflare API Token，CI 不执行 `wrangler deploy`。
- **原因**：零 Token 降低泄漏面，PR 自动获得 Preview URL，部署与代码评审天然绑定；博客是纯静态站点，不需要 Workers 或 Functions。
- **禁止回退的方案**：禁止在 GitHub Actions 中重新引入不受控的双写部署目标；本条已由 ADR-08 的受限 GitHub Actions 单一发布链路替代。

## ADR-02：主题源码内置（已从 LoveIt 迁移至 Hextra） {#adr-02}

- **决定**：主题以 vendored 方式放在 `themes/hextra/`，主题直接以 vendored 静态模板/资源形式提交在 `themes/hextra/`，不再维护额外的 Babel 主题编译链路。
- **原因**：构建只需要 Hugo，不依赖 Node 依赖安装完成；同时保留本地改造主题的能力，避免依赖上游主题模块的版本漂移。
- **禁止回退的方案**：禁止在构建期联网拉取未锁版本的主题模块；更新 Hextra 需通过 PR 审校并验证构建与 E2E。

## ADR-03：采集与写作分离，模型只负责写（已由 ADR-10 下线替代） {#adr-03}

- **决定**：`collect-github-activity.ts` 用确定性逻辑采集公开活动并生成 `activity.json`；OpenCode + Step 5 Preview 只读取临时目录中的素材写作，输出经解析、重建 front matter、内容契约校验后才落盘。
- **原因**：把事实来源与生成过程分离，模型即使输出异常也不会污染采集结果或直接发布；失败语义明确，宁可本周跳过也不编造活动。
- **禁止回退的方案**：禁止让模型自行调用网络采集、写文件或改 `TITLE/DESCRIPTION/BODY/END_OF_REPORT` 标记；禁止绕过 `verify-content.ts` 直接写 `content/posts/`。

## ADR-04：周报用独立 PAT 创建 PR，不直推 main（已由 ADR-10 下线替代） {#adr-04}

- **决定**：`weekly-report.yml` 用 `WEEKLY_PR_TOKEN` 推送 `weekly-report/YYYY-Www` 分支并创建 PR，仍需人工合并；仓库不打开「Allow GitHub Actions to create and approve pull requests」。
- **原因**：保留人工把关，同时避免为一条自动化链路开放全局 Actions 建 PR 权限；PR 还能触发完整 CI。
- **禁止回退的方案**：禁止改成 `GITHUB_TOKEN` 直推 `main` 或使用管理员 token 绕过分支保护。

## ADR-05：CI 与 Pages 使用两份 Node 版本文件 {#adr-05}

- **决定**：CI 读取 `.ci-node-version`（26.13.1），Cloudflare Pages 读取 `.node-version`（24），两者独立维护。
- **原因**：Pages 构建镜像只支持特定 Node 版本，而 CI 需要较新的 Node 测试能力；合并成一份会让其中一端无法启动。
- **禁止回退的方案**：禁止把 `.node-version` 改成 Pages 不支持的版本，或删除任一文件后让版本回落到平台默认值。

## ADR-06：历史归档清理与严格内容契约 {#adr-06}

- **决定**：早期历史归档已在 PR #53 中整体清理；`verify-content.ts` 对新增文章维持严格 Front Matter 与正文长度契约。
- **原因**：博客重建阶段聚焦高质量原创与数学/工程文章，保留严格校验可避免低质水文进入 `content/posts/`。
- **禁止回退的方案**：禁止为了“全绿”放宽 `REQUIRED_KEYS` / `MIN_BODY_LENGTH` 或绕过内容契约。

## ADR-07：文档漂移由 verify:docs 硬门禁拦截 {#adr-07}

- **决定**：`scripts/verify-docs.ts` 校验相对链接、`pnpm run` 幽灵命令、`.github/workflows/` 与 `docs/CI.md` 的工作流登记、版本文件同步、`docs/README.md` 索引覆盖与 `AGENTS.md` / `scripts/AGENTS.md` 行数上限，并接入 `pnpm run check` 与 CI。
- **原因**：文档分散在 README、`docs/` 与 AGENTS 后，靠人工同步必然漂移；把索引、版本和工作流清单变成可执行约束，才能长期保持一致。
- **禁止回退的方案**：禁止通过删检查、扩大忽略名单或降低上限来让门禁变绿；新增文档或工作流时补文档，而不是绕开校验。

## ADR-08：由 GitHub Actions 统一锁定 Hugo 0.172.0 并部署至 Cloudflare Pages {#adr-08}

- **决定**：`.github/workflows/deploy-pages.yml` 读取 `.hugo-version`（`0.172.0`）执行构建与产物契约校验后，使用最小权限 `CLOUDFLARE_API_TOKEN` 经 Wrangler 发布到 Cloudflare Pages。
- **原因**：Cloudflare Pages 平台内置 Hugo 版本滞后且依赖后台环境变量手工同步，改由 GitHub Actions 统一构建可实现 `.hugo-version` 单一事实来源与构建期 KaTeX 一致性。
- **禁止回退的方案**：禁止同时开启 Cloudflare Pages Git 自动构建与 Actions 部署造成双写，或放弃 `.hugo-version` 单一版本源。

## ADR-09：AI 原生仓库零信任治理与 QED 清单自动同步 {#adr-09}

- **决定**：在 `ci.yml` 中启用 `governance` 门禁（`check-anti-tamper.ts`、`check-pr-body.ts`、`check-agent-guard.ts`），并配套 `agent-mention-guard.yml`、`sync-issue-checklist.yml` 与 `pr-cleanup.yml`，以根目录 `AGENTS.md` 作为统一宪章。
- **原因**：将防篡改、凭证防泄漏、外部提及分级、Commit→Issue 待办自动勾选与分支清理固化为确定性 CI 机制，降低 AI 协作与批量内容生产时的漂移与安全风险。
- **禁止回退的方案**：禁止对 `external-request` 放开受保护门禁路径，禁止移除 `allow-gate-edit` 防篡改审核机制或把治理脚本替换为依赖外部服务的脆弱实现。

## ADR-10：下线 NVIDIA NIM / OpenCode 自动周报流水线，回归直接对话协同写作 {#adr-10}

- **决定**：移除 `weekly-report.yml`、NVIDIA Key 轮换脚本、GitHub 活动采集器与 OpenCode 周报生成链路，改为直接对话协同写作或手工撰写（参考 `prompts/blog-voice.md`）后经 PR 发布。
- **原因**：定时自动周报依赖外部免费 Key 池与 OpenCode CLI，维护噪音大且产出容易带有模板化人机味；直接对话写作配合 PR 门禁更贴合站长真实表达与不限主题的更新节奏。
- **禁止回退的方案**：禁止重新引入定时无人值守的外部 LLM 批量自动发文工作流，或绕过 `verify:content` 与 PR 审校直接向 `main` 写入文章。

## ADR-11：Cloudflare Pages 主站 + GitHub Pages 灾备双部署设计 {#adr-11}

- **决定**：保持 `hugo.toml` 的主站 `baseURL` 指向 Cloudflare Pages（`deploy-pages.yml`），同时新增独立的 `deploy-github-pages.yml`，在构建期通过 `actions/configure-pages` 传入的 `base_url` 覆盖部署 GitHub Pages 灾备站点；`smoke.yml` 保留主站默认巡检并在手动触发时支持 `dr_origin` 可选探测。
- **原因**：主站仍享受 Cloudflare Pages 的自定义域与 CDN 优势，而独立 GitHub Pages 灾备站可在主站故障或令牌失效时提供零额外 Secret 的静态镜像回退，且不会污染主站 `baseURL` 或破坏现有发布链路。
- **禁止回退的方案**：禁止为了适配 GitHub Pages 子路径而修改 `hugo.toml` 的主站 `baseURL`，或让灾备部署与 Cloudflare Pages 主站共享失败域与 `cancel-in-progress` 并发组。
