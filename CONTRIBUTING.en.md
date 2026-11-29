# Contributing

> This page covers **how to participate**. Hard constraints and known traps live in
> [.agents/AGENTS.md](.agents/AGENTS.md); local commands and architecture live in the
> [development guide](docs/development-guide.md); workflows and secrets live in the
> [CI / CD workflow map](docs/CI.md).

[简体中文](CONTRIBUTING.md) | English

## Choose a path

| I want to… | Go to |
| --- | --- |
| Report a site bug (search, theme, mobile layout) | [Issues](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/issues) with the “Site bug” template |
| Report a typo, factual error, broken code or link in a post | [Issues](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/issues) with the “Content correction” template |
| Suggest a feature or UX improvement | [Issues](https://github.com/3y3y3y-huaiji/hugo-blog-loveit-theme/issues) with the “Feature request” template |
| Change code, theme or docs | Open a pull request from the latest `main` |
| Report a security vulnerability | Do **not** open a public issue; follow [SECURITY.md](SECURITY.md) |

## Local development

Node **24+** is required. Use `pnpm` only (`pnpm-lock.yaml` is the single lockfile; `npm` / `yarn` will pollute it).
Local preview also needs Hugo Extended 0.169.0.

```bash
pnpm install
pnpm run build:theme   # theme TS -> themes/LoveIt/assets/js/theme.js
hugo server -D         # http://localhost:1313
```

## Gates

Do not force the full suite locally; push a branch and let CI verify. For quick checks, run what your change touches:

| Command | What it confirms |
| --- | --- |
| `pnpm run format:check` | Prettier formatting (Markdown is excluded by `.prettierignore`) |
| `pnpm run lint` | ESLint for the theme and automation scripts |
| `pnpm run typecheck` | Three TypeScript configs: theme, scripts, e2e |
| `pnpm run test` | Compile scripts and run all `node:test` unit tests |
| `pnpm run verify:content` | Front matter, tags and body contract for weekly reports and archive posts |
| `pnpm run verify:docs` | Broken links, ghost commands, workflow registry, version and index sync |
| `pnpm run check` | Format, lint, types, tests, content contract and docs gate |

If you touch navigation, search, theme switching, the mobile menu or 404, also run browser E2E:

```bash
pnpm run e2e:install
pnpm run build
pnpm run e2e
```

If you touch the theme, layouts or `hugo.toml`, run the full build gate (needs Hugo 0.169.0):

```bash
pnpm run check:full
```

## Pull requests

1. **Branch from the latest `main`**, one change per PR. Prefer `fix/…`, `feat/…`, `docs/…`.
2. **Commit message**: `<type>(<scope>): one-line conclusion`, e.g. `fix(search): 中文关键词不再漏召回`.
3. **Never push to `main` directly**, and do not merge PRs unless you are authorized.
4. **Fill in the PR template**: summary, related issue, verification, red-line self-check.
5. **Wait for CI to pass** before requesting review; docs-only changes still run `verify:docs`.

## Content rules

- Weekly reports are generated into `content/posts/weekly-YYYY-Www.md`; do not create them by hand.
- Required front matter: `title`, `date`, `draft = false`, `description`, `author`; tags include `周报`, `AI Generated`, `Step 5 Preview`; category includes `周报`.
- Body ≥ 500 characters, facts only from `activity.json`, with real public commit / PR links.
- To change voice or structure, edit `prompts/weekly-report.md`; never rename `TITLE/DESCRIPTION/BODY/END_OF_REPORT`.
- Personal posts use `content/posts/<kebab-case-title>.md` with TOML front matter (`+++`).
- `content/archive/ai-generated-*` is frozen: no renames, rewrites or mass cleanup.

## Platform red lines

Explain the impact and rollback in the PR when touching any of these (full list in [.agents/AGENTS.md](.agents/AGENTS.md)):

- The site origin comes only from `baseURL` in `hugo.toml`.
- CI Node version lives only in `.ci-node-version`; Pages Node version lives only in `.node-version`. Never merge them.
- Weekly report output markers are parsed by `generate-weekly-report.ts`; do not change them.
- Do not mass-rewrite archive posts or weaken validators to make CI green.
- Never commit `NVIDIA_API_KEY`, `GH_PAT` or `WEEKLY_PR_TOKEN`.
- After editing theme sources, re-run `pnpm run build:theme` and commit `theme.js`.

## Security and conduct

Report vulnerabilities privately per [SECURITY.md](SECURITY.md). Critique ideas, not people; spam and ads will be muted.
