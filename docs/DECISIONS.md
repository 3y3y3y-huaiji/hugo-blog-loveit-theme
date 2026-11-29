**何时读我**：准备替换部署方式、主题来源、周报链路、版本策略或文档门禁前，先确认哪些决定不可回退。
**单一事实来源**：架构约束总览见 [.agents/AGENTS.md](../.agents/AGENTS.md)；具体配置以 `hugo.toml`、`config/`、`.github/workflows/` 与 `package.json` 为准。
**维护边界**：每条 ADR 只用三句话写清「决定 / 原因 / 禁止回退的方案」；新增重大决策追加编号，不删除旧 ADR。

# 架构决策记录（ADR）

## ADR-01：部署固定走 Cloudflare Pages Git 集成 {#adr-01}

- **决定**：`main` 合并后由 Cloudflare Pages 的 Git 集成执行 `hugo --gc --minify` 并发布 `public/`；仓库不保存 Cloudflare API Token，CI 不执行 `wrangler deploy`。
- **原因**：零 Token 降低泄漏面，PR 自动获得 Preview URL，部署与代码评审天然绑定；博客是纯静态站点，不需要 Workers 或 Functions。
- **禁止回退的方案**：禁止在 GitHub Actions 中重新引入 `wrangler deploy`、`CLOUDFLARE_API_TOKEN` 或第二套部署目标；否则会出现双写与缓存不一致。

## ADR-02：LoveIt 主题源码内置并提交编译产物 {#adr-02}

- **决定**：主题以 vendored 方式放在 `themes/LoveIt/`，交互逻辑的 TypeScript 源码在 `themes/LoveIt/src/js/`，编译产物 `themes/LoveIt/assets/js/theme.js` 一并提交。
- **原因**：Pages 构建只需要 Hugo，不依赖 Node 依赖安装完成；同时保留本地改造主题的能力，避免依赖上游主题模块的版本漂移。
- **禁止回退的方案**：禁止删除已提交的 `theme.js` 或改成构建时临时编译；改主题源码后必须重新执行 `pnpm run build:theme` 并提交产物。

## ADR-03：采集与写作分离，模型只负责写 {#adr-03}

- **决定**：`collect-github-activity.ts` 用确定性逻辑采集公开活动并生成 `activity.json`；OpenCode + Step 5 Preview 只读取临时目录中的素材写作，输出经解析、重建 front matter、内容契约校验后才落盘。
- **原因**：把事实来源与生成过程分离，模型即使输出异常也不会污染采集结果或直接发布；失败语义明确，宁可本周跳过也不编造活动。
- **禁止回退的方案**：禁止让模型自行调用网络采集、写文件或改 `TITLE/DESCRIPTION/BODY/END_OF_REPORT` 标记；禁止绕过 `verify-content.ts` 直接写 `content/posts/`。

## ADR-04：周报用独立 PAT 创建 PR，不直推 main {#adr-04}

- **决定**：`weekly-report.yml` 用 `WEEKLY_PR_TOKEN` 推送 `weekly-report/YYYY-Www` 分支并创建 PR，仍需人工合并；仓库不打开「Allow GitHub Actions to create and approve pull requests」。
- **原因**：保留人工把关，同时避免为一条自动化链路开放全局 Actions 建 PR 权限；PR 还能触发完整 CI 与 Pages Preview。
- **禁止回退的方案**：禁止改成 `GITHUB_TOKEN` 直推 `main` 或使用管理员 token 绕过分支保护。

## ADR-05：CI 与 Pages 使用两份 Node 版本文件 {#adr-05}

- **决定**：CI 读取 `.ci-node-version`（26.13.1），Cloudflare Pages 读取 `.node-version`（24），两者独立维护。
- **原因**：Pages 构建镜像只支持特定 Node 版本，而 CI 需要较新的 Node 测试能力；合并成一份会让其中一端无法启动。
- **禁止回退的方案**：禁止把 `.node-version` 改成 Pages 不支持的版本，或删除任一文件后让版本回落到平台默认值。

## ADR-06：归档文章冻结，不为新契约批量改写 {#adr-06}

- **决定**：`content/archive/ai-generated-*` 保留原文件名与正文；`verify-content.ts` 对历史内容只告警，严格校验从 `STRICT_FROM` 起生效。
- **原因**：历史文章是外链与时间线的一部分，批量改写会破坏永久链接和归档语义；降低新契约强度同样不可取。
- **禁止回退的方案**：禁止为了“全绿”批量改写归档、放宽 `REQUIRED_KEYS` / `MIN_BODY_LENGTH` 或跳过历史告警。

## ADR-07：文档漂移由 verify:docs 硬门禁拦截 {#adr-07}

- **决定**：`scripts/verify-docs.ts` 校验相对链接、`pnpm run` 幽灵命令、`.github/workflows/` 与 `docs/CI.md` 的工作流登记、版本文件同步、`docs/README.md` 索引覆盖与 `AGENTS.md` 行数上限，并接入 `pnpm run check` 与 CI。
- **原因**：文档分散在 README、`docs/` 与 AGENTS 后，靠人工同步必然漂移；把索引、版本和工作流清单变成可执行约束，才能长期保持一致。
- **禁止回退的方案**：禁止通过删检查、扩大忽略名单或降低上限来让门禁变绿；新增文档或工作流时补文档，而不是绕开校验。
