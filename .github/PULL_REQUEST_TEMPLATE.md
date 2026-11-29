<!-- 标题请用 <type>(<scope>): 一句话结论，例如 fix(search): 中文关键词不再漏召回 -->

## 变更摘要

<!-- 一段话说清楚：改了什么、为什么改、用户能感知到什么变化 -->

## 关联

<!-- Closes #123 / 关联 Issue 或文章链接 -->

## 变更类型

- [ ] 修复（行为不符合预期）
- [ ] 新功能或交互改进
- [ ] 主题 / 布局 / 样式
- [ ] 文章内容
- [ ] 文档与协作规范
- [ ] CI / 工程化 / 依赖
- [ ] 周报生成链路（采集、提示词、校验或发布）

## 验证方式

<!-- 本地跑过的勾上，其余交给 CI 自动跑；纯文档改动至少跑 verify:docs -->

- [ ] `pnpm run verify:docs`
- [ ] `pnpm run format:check`
- [ ] `pnpm run lint`
- [ ] `pnpm run typecheck`
- [ ] `pnpm run test`
- [ ] `pnpm run verify:content`
- [ ] `pnpm run e2e`（导航 / 搜索 / 主题 / 移动端 / 404）
- [ ] `pnpm run check:full`（主题 / 布局 / Hugo 配置）
- [ ] 只改了文档，交给 CI 验证

## 红线自查（详见 .agents/AGENTS.md）

- [ ] 未新增硬编码域名，站点地址仍只来自 `hugo.toml` 的 `baseURL`
- [ ] 未合并 `.ci-node-version` 与 `.node-version` 的职责
- [ ] 未改周报输出标记 `TITLE/DESCRIPTION/BODY/END_OF_REPORT`
- [ ] 未批量改写 `content/archive/` 归档文章
- [ ] 未提交任何真实密钥
- [ ] 改了主题源码时已重新执行 `pnpm run build:theme` 并提交 `theme.js`
- [ ] 新增或修正了对应文档，`pnpm run verify:docs` 通过

## 截图 / 录屏（可选）

<!-- 交互或视觉改动请附上，移动端与桌面端差异也一并说明 -->
