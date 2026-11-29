# Android's Tech Weekly

[![CI](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/actions/workflows/ci.yml/badge.svg)](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/actions/workflows/ci.yml)
[![CodeQL](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/actions/workflows/codeql.yml/badge.svg)](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/badge)](https://scorecard.dev/viewer/?uri=github.com/3y3y3y-huaiji/hugo-blog-loveit-theme)
[![Hugo Version](https://badgen.net/badge/Hugo/v0.169.0/blue)](https://gohugo.io/)
[![Theme LoveIt](https://badgen.net/badge/Theme/LoveIt/orange)](https://github.com/dillonzq/LoveIt)
[![Model Step 5 Preview](https://badgen.net/badge/Model/Step%205%20Preview/blueviolet)](https://build.nvidia.com/stepfun-ai/step-5-preview)
[![Hosting](https://badgen.net/badge/Hosting/Cloudflare%20Pages/F38020)](https://pages.cloudflare.com/)
[![License MIT](https://badgen.net/badge/License/MIT/green)](LICENSE)

> A personal tech weekly. Every Monday at 08:00 Beijing time, GitHub Actions collects my **public GitHub activity** with `gh`, asks **OpenCode CLI + Step 5 Preview** to write a casual retro-style report, verifies it, opens a pull request, and lets Cloudflare Pages build and publish after manual merge.

Live site: <https://hugo-blog-loveit-theme.pages.dev/>

## Documentation map

| Document | What it answers |
| --- | --- |
| [CONTRIBUTING (English)](CONTRIBUTING.en.md) | How to participate, open PRs, run gates and respect red lines |
| [SECURITY.md](SECURITY.md) | Vulnerability reporting, SLA and supported scope |
| [docs/README.md](docs/README.md) | Index of all technical docs |
| [docs/CI.md](docs/CI.md) | GitHub Actions workflows, triggers, secrets and required checks |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Architecture decision records (what must not be reverted) |
| [docs/development-guide.md](docs/development-guide.md) | Local development, weekly pipeline, CI and troubleshooting |
| [docs/cloudflare-deployment.md](docs/cloudflare-deployment.md) | Cloudflare Pages build, domain and troubleshooting |
| [docs/weekly-report-setup.md](docs/weekly-report-setup.md) | Weekly report model, collection scope and secrets |
| [.agents/AGENTS.md](.agents/AGENTS.md) | Agent hard constraints, single sources of truth and known traps |

## Environment baseline

| Component | Actual value / usage |
| --- | --- |
| Local Node.js | v26.13.1 at `C:\Program Files\nodejs\node.exe` (preferred on PATH) |
| Local pnpm | 11.22.0 at `C:\Users\安卓人\AppData\Local\pnpm\bin\pnpm` (preferred on PATH) |
| CI Node.js | 26.13.1 (`.ci-node-version`; Pages reads `.node-version` and uses Node 24) |
| CI Hugo | Extended 0.169.0 (`.hugo-version`); Pages defaults to 0.147.7, templates support 0.140+ |
| OpenCode CLI | CI uses 2.2.7; the native Windows binary is incompatible on this machine — use CI/WSL |
| npm registry | Huawei Cloud mirror locally; `pnpm audit` overrides it with npmjs |
| Main deps | Babel 8.1 / TypeScript 6.0.3 / ESLint 10.14 / Prettier 3.10 / typescript-eslint 8.72 / dotenv 18 |

Run `pnpm run env:check` to reproduce the local environment.

## What it does

- **Personal, not a news feed**: tracks commits, PRs, issues, and releases instead of generating generic AI news from RSS.
- **Public data only**: reads `/users/{user}/events/public` and GitHub search APIs; no private repos, code diffs, tokens, or emails.
- **OpenCode + Step 5 Preview**: calls `nvidia/stepfun-ai/step-5-preview` through OpenCode's built-in `nvidia` provider. The model only writes; collection, validation, and publishing are deterministic scripts.
- **Casual style**: voice, structure, and output markers live in [`prompts/weekly-report.md`](prompts/weekly-report.md).
- **Explicit failure semantics**: model errors, malformed output, or a too-short body fail the job. An empty week is skipped instead of hallucinated.
- **Quality gates**: Prettier, ESLint, theme typecheck, content contract, docs invariants, `node:test` tests, Hugo build artifact checks, production dependency audit, Lychee link check, Playwright E2E, CodeQL and OpenSSF Scorecard.
- **Archive**: early `ai-generated-*` posts live in `content/archive/` and are no longer generated.

## Pipeline

```text
Monday 00:00 UTC (Beijing 08:00)
  -> gh public events
  -> enrich PushEvent commits by head ref
  -> search PRs / issues
  -> activity.json
  -> OpenCode CLI with nvidia/stepfun-ai/step-5-preview
  -> TITLE / DESCRIPTION / BODY parsing
  -> canonical front matter + content contract
  -> content/posts/weekly-YYYY-Www.md
  -> open weekly PR
  -> Cloudflare Pages build
```

## Project structure

```text
hugo-blog-loveit-theme/
├── .agents/AGENTS.md               # agent rules, single sources of truth, branch policy, quality gates
├── .github/
│   ├── ISSUE_TEMPLATE/             # site bug / content correction / feature request forms
│   ├── PULL_REQUEST_TEMPLATE.md    # summary, verification, red-line self-check
│   ├── dependabot.yml              # weekly npm and GitHub Actions updates
│   └── workflows/
│       ├── ci.yml                  # format / content / docs / build / audit / link check / e2e
│       ├── weekly-report.yml       # weekly generation -> verify -> PR
│       ├── smoke.yml               # daily/manual online smoke
│       ├── codeql.yml              # JavaScript/TypeScript static security analysis
│       └── scorecard.yml           # OpenSSF Scorecard supply-chain scoring
├── config/weekly-report.json       # GitHub user, model, event cap, excluded repos
├── prompts/weekly-report.md        # writing style and output contract
├── content/
│   ├── posts/                      # weekly reports and personal posts
│   └── archive/                    # archived early AI posts
├── docs/
│   ├── README.md                   # docs index
│   ├── CI.md                       # CI / CD workflow map
│   ├── DECISIONS.md                # architecture decision records
│   ├── development-guide.md        # development and operations manual
│   ├── cloudflare-deployment.md    # Pages deployment
│   └── weekly-report-setup.md      # weekly report configuration
├── scripts/
│   ├── collect-github-activity.ts
│   ├── generate-weekly-report.ts
│   ├── verify-content.ts
│   ├── verify-build.ts
│   ├── verify-docs.ts              # docs invariants gate
│   ├── smoke.ts
│   ├── check-env.ts
│   ├── serve-public.ts
│   └── *.test.ts
├── e2e/                            # Playwright browser E2E tests
├── playwright.config.ts
├── dist/                           # tsc output (gitignored)
├── tsconfig.scripts.json
├── themes/LoveIt/
├── CONTRIBUTING.en.md              # contribution guide (English)
├── SECURITY.md                     # security policy
├── hugo.toml
├── package.json
└── .node-version / .ci-node-version / .hugo-version
```

## Cloudflare Pages settings

Pages uses Git integration; no `wrangler deploy` and no Cloudflare API token are needed.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `hugo --gc --minify` |
| Output directory | `public` |
| Node version | `24` from `.node-version` (no `NODE_VERSION` needed) |
| Hugo version | defaults to `0.147.7`; templates support 0.140+, set `HUGO_VERSION=0.169.0` to match CI |

Theme JS is committed at `themes/LoveIt/assets/js/theme.js`, so Pages only needs Hugo; `pnpm run build` is used locally/CI to verify the theme build too.

## GitHub Secrets

| Secret | Purpose |
| --- | --- |
| `NVIDIA_API_KEY` | NVIDIA NIM key (`nvapi-...`) for Step 5 Preview (primary) |
| `NVIDIA_API_KEY_2` | Optional second key; used automatically when the primary probe fails |
| `NVIDIA_API_KEY_3` | Optional third key |
| `GH_PAT` | Public-repo read-only PAT for cross-repository activity; do not grant private repo access |
| `WEEKLY_PR_TOKEN` | Fine-grained PAT for this repository only (`Pull requests: Read and write` + `Contents: Read`); used to open the weekly PR |

> `WEEKLY_PR_TOKEN` exists because the repository does not enable “Allow GitHub Actions to create and approve pull requests”; a dedicated PAT keeps that global permission off.

> Key rotation only switches keys for the same `step-5-preview` model. If the model backend is down, all keys fail; the workflow reports each key's HTTP status.

Optional repository variable: `SITE_ORIGIN` (default `https://hugo-blog-loveit-theme.pages.dev`) for post-deploy smoke.

## CI jobs

| Job | Content |
| --- | --- |
| `static` | Prettier → ESLint → theme + scripts + e2e typecheck → docs invariants `verify:docs` |
| `content` | content contract → all `node:test` tests |
| `build` | Babel theme build → Hugo 0.169.0 build → artifact contract |
| `audit` | production dependency audit |
| `link-check` | Lychee link check (archive and external sites excluded) |
| `e2e` | Playwright Chromium browser E2E (navigation, search, theme, mobile, 404) |

PRs and pushes run these checks; Cloudflare Pages handles deployment. `weekly-report.yml` opens a weekly PR with `WEEKLY_PR_TOKEN`, and `ci.yml` also declares `workflow_run` to run checks after the report workflow completes.

Three more workflows run independently: `smoke.yml` for daily online smoke, plus `codeql.yml` and `scorecard.yml` for security scanning. Dependabot checks npm and GitHub Actions dependencies weekly. See [docs/CI.md](docs/CI.md) for the full trigger matrix.

## Local development

Requirements: global Node v26.13.1, global pnpm 11.22.0, Hugo Extended 0.169.0 (not installed globally here), GitHub CLI, and OpenCode CLI 2.2.7 (use CI/WSL on Windows).

```bash
pnpm install
pnpm run collect:activity -- --now 2026-11-12T12:00:00+08:00
pnpm run report:weekly   # needs NVIDIA_API_KEY and GH_TOKEN
pnpm run check
pnpm run check:full      # needs Hugo 0.169.0
pnpm run verify:docs
pnpm run e2e:install     # install Chromium once
pnpm run build
pnpm run e2e
pnpm run build:theme
hugo server -D
```

`.env`:

```env
NVIDIA_API_KEY=nvapi-your-real-key
NVIDIA_API_KEY_2=nvapi-your-backup-key
GH_TOKEN=github_pat_public_read_only
```

## Branch policy

- Human and agent changes go through feature branches and pull requests; `main` is protected.
- Exception: `weekly-report.yml` opens a `weekly-report/*` pull request with `WEEKLY_PR_TOKEN`; it still requires manual merge and does not push `main` directly.
- See [`.agents/AGENTS.md`](.agents/AGENTS.md) for details.

## License

MIT — see [LICENSE](LICENSE).
