# CI/CD Pipeline & Documentation Reference

## 1. GitHub Actions CI/CD DAG (`.github/workflows/ci.yml`)

```text
push / pull_request
  ├── static (drift check, build, html-validate, lychee --offline)
  └── unit   (vitest --coverage, pytest unit tests)
        │
        ▼
      build (eleventy → upload _site artifact, retention-days: 1)
        ├── integration (vitest Node-side)
        ├── e2e         (playwright matrix: chromium, firefox, webkit, phone)
        ├── theme-tests (pytest against SHEET_DIR=_site)
        └── performance (lhci + playwright --project=perf)
              │ (main/master push only)
              ▼
            deploy (outputs: page_url)
              │
              ▼
            smoke (curl live page_url endpoints)
```

### Key CI Guardrails
- **Node version:** Use LTS (`22` or `24`) in CI and `engines.node` in `package.json`.
- **Concurrency:** `cancel-in-progress: ${{ github.event_name == 'pull_request' }}` prevents cancelling an active main-branch deployment.
- **Artifact scope:** Pass `SHEET_DIR="_site"` to Python browser tests after downloading the `site` artifact so they validate the built site, not raw source files.
- **Deploy outputs:** Declare `outputs: { page_url: ${{ steps.deployment.outputs.page_url }} }` on `deploy` so `smoke` can verify live URLs.
- **Nightly checks (`.github/workflows/nightly.yml`):** Run external `lychee` checks with a `lychee.toml` (retries + exclusions for rate-limited/bot-blocking domains), live-site E2E, and live Lighthouse tracking.

## 2. Documentation Checklist

- [ ] `README.md` accurately describes the build command, output folder, and deployment workflow.
- [ ] `docs/TESTING-AND-CI.md` documents all test layers, scripts, budgets, CI jobs, local run commands (Windows + Linux), and a review-notes section recording architectural decisions and resolved gaps.
- [ ] `package.json` scripts match all documented commands (`lint:html`, `lint:links`, `test:unit`, `test:integration`, `test:e2e`, `test:perf`, `test`).
- [ ] Branch protection rules for `main` require `static`, `unit`, `integration`, and `e2e` before merging.
