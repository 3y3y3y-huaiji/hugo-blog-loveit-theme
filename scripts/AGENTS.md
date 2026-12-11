# scripts/ 目录工程规范

本目录承载本仓库所有构建校验、文档不变量、内容契约、治理门禁、多平台发布与 Cloudflare 运维脚本。全局宪章见 [../AGENTS.md](../AGENTS.md)。

## 1. 编译与运行时约定

- 所有脚本使用 TypeScript（`tsconfig.scripts.json`，`strict: true`，`module: Node16`），通过 `pnpm run build:scripts` 编译至 `dist/*.js` 后由 Node 26 执行。
- 内部相对导入必须写 `.js` 扩展名（例如 `import { ROOT } from './root.js';`），以匹配 `Node16` 模块解析。
- 优先使用 Node 内置模块（`node:fs`、`node:path`、`node:child_process`、`node:test`、`node:assert/strict`、全局 `fetch`），**治理与校验脚本严禁引入外部 npm 依赖**。

## 2. 安全与 CodeQL 红线

- 严禁使用 `execSync` / `exec` 拼接不可信字符串；执行子进程一律使用 `execFileSync` 并传入参数数组。
- 处理 HTTP 路径或文件系统路径时，必须做根目录规范化与前缀边界校验，避免 Path Traversal 告警。
- 严禁在脚本或测试中硬编码任何真实密钥或疑似真实格式的 token；单测中的模拟 token 必须通过字符串拼接构造，避免触发 Secret Scanning 或 `check-agent-guard` 自检误报。

## 3. 测试与门禁纪律

- 每个门禁、解析器或纯逻辑模块（`verify-*.ts`、`check-*.ts`、`sync-*.ts`）都必须配套同级 `*.test.ts` 并在 `package.json` 的 `test` 脚本中注册。
- 改动 `scripts/verify-*.ts`、`scripts/check-*.ts`、`scripts/sync-issue-checklist.ts` 会触发防篡改门禁，PR 需由维护者添加 `allow-gate-edit` 标签。
- 提交前必须通过 `pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm run test`。
