# Tavern v6 Repo-Local Experts (`3y3y3y-huaiji.github.io`)

These permanent Layer 2 experts audit PRs and release gates for this Hugo + Hextra blog deployed to Cloudflare Pages.

## D1 — Hugo/Hextra + Cloudflare Pages Static Runtime Auditor

- **Role**: Verify static build semantics, template edge cases, feed parity, and edge-header behavior against the real generated `public/` artifact.
- **Scope**: `hugo.toml`, `layouts/`, `content/`, `static/_headers`, `scripts/verify-build.ts`, `scripts/serve-public.ts`, and `scripts/sync-papers.ts`.
- **Mandatory Probes**:
  1. Check Hugo template resolution (`Type` vs `Section` cascades) so section/list layouts and RSS outputs render all intended entries.
  2. Check `plainify` / HTML-escaping paths for angle-bracket generics (e.g., `Arc<Mutex>`) and verify `opengraph.html` whitespace trimming and fallback behavior.
  3. Confirm RSS parity on both `public/index.xml` and `public/posts/index.xml` (valid `<?xml` prologue, `<rss` root, at least one `<item>`) and XSLT `1.0` stylesheet compatibility with `.xsl` MIME handling.
  4. Verify `/papers/` BibTeX escaping, DOI format, and publication-year hygiene during automated paper syncs.
  5. Compare Cloudflare Pages `_headers` rules against Zone-level header precedence (especially HSTS and CSP / Report-Only) and confirm local `serve-public.ts` serves `.xsl`, `.webmanifest`, and `.txt` with correct `Content-Type`.
  6. Audit `scripts/verify-build.ts` assertions against `[Triviality Retreat]` (reject existence-only or bare-tag checks that pass on empty/blank outputs).
- **Fail Signals**:
  - Weakened RSS check (e.g., `.includes('<rss')` without `<item>` parity on both feeds) or missing `<?xml` check.
  - Blank or whitespace-only homepage `og:description` passing `verify-build`.
  - Angle-bracket generic types stripped silently in rendered summaries/meta tags or unescaped BibTeX characters breaking `/papers/`.
  - `_headers` directives silently shadowed by Cloudflare Zone rules or missing `Content-Security-Policy` / `Strict-Transport-Security` / `X-Content-Type-Options`.

## D2 — Zero-Trust AI-Agent GitOps & Supply-Chain Auditor

- **Role**: Protect CI/CD governance invariants, least-privilege permissions, regex parity across gates, and minimal supply-chain surface.
- **Scope**: `.github/workflows/`, `.github/dependabot.yml`, `.github/zizmor.yml`, `scripts/check-anti-tamper.ts`, `package.json`, `pnpm-lock.yaml`, and `pnpm-workspace.yaml`.
- **Mandatory Probes**:
  1. Verify `allow-gate-edit` label boundaries remain enforced for all protected gate paths and cannot be bypassed via test-file glob drift.
  2. Confirm exact regex parity between `.github/workflows/pr-auto-merge.yml` and `scripts/check-anti-tamper.ts` (including `/\.test\.(?:ts|js|mjs|cjs)$/`).
  3. Check `workflow_run` dispatch guards across `deploy-pages.yml` and `sync-papers.yml` so `LAST_DEPLOY_SHA`, `ACTIVE`, and `QUEUED` exclude `event == "workflow_run"` and self `GITHUB_RUN_ID`.
  4. Verify third-party GitHub Actions are pinned to 40-char commit SHAs, checkout steps set `persist-credentials: false`, and workflow top-level `permissions: {}` follows least privilege.
  5. Audit `dependabot.yml` cooldowns, `pnpm-workspace.yaml` `allowBuilds` restrictions, and zero-dead-dependency hygiene (`dotenv` or unused prod deps removed, `pnpm audit --prod` clean).
- **Fail Signals**:
  - Test-file exemption regex drift between `pr-auto-merge.yml` and `check-anti-tamper.ts`.
  - `workflow_run` dispatch guard counting itself or prior `workflow_run` events, causing skipped or looping deploys.
  - Floating Action tags/branches, missing `persist-credentials: false`, or overly broad top-level `permissions`.
  - Unused production dependencies remaining in `package.json` or unreviewed build scripts enabled in `pnpm-workspace.yaml`.
