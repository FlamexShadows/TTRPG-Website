---
name: production-code-preparation
description: >-
  Prepares a web project for production by auditing documentation parity and
  implementing Unit Tests, Integration Tests, End-to-End (E2E) Tests,
  Performance Tests, and a gated CI/CD pipeline. Use this skill when the user
  asks to prepare a codebase for production, set up a full test suite, build
  unit/integration/E2E/performance tests, or configure CI/CD release gates.
---

# Production Code Preparation

End-to-end runbook for taking a codebase from ad-hoc manual checks to a gated, production-ready test and CI/CD pipeline with accurate documentation.

## Workflow

Execute these phases in order. Each phase leaves the project safer than before.

### 1. Audit Documentation & Deploy Parity
- Compare `README.md`, build scripts (`package.json`), and deployment workflows (`.github/workflows/`) to confirm the deployed artifact matches what is documented and tested.
- Check for cross-platform assumptions (hardcoded Linux paths, CRLF/LF line endings in `.gitattributes`, Node/Python version floors in `package.json` `engines`).
- Identify external runtime dependencies (CDN scripts, external fonts) that cause layout shift (CLS) or flaky offline tests.

### 2. Implement Static Checks & Gate the Deploy
- Add HTML validation (`html-validate`), offline link checking (`lychee --offline`), and generated-file drift checks (`git status --porcelain`).
- Configure CI so `deploy` depends on passing checks and builds/publishes the exact tested output directory (never an unbuilt source folder).

### 3. Implement Unit Tests
- Test pure logic, parsers, math/rules engines, and data-file schemas in isolation (target: `< 10s`).
- For plain browser IIFE scripts in Vitest (`jsdom`), `import` the scripts after setting up required DOM/storage rather than `eval`-ing them, so `v8` coverage tracks them.
- For Python CLI/tool tests alongside browser tests, keep `conftest.py` Playwright imports lazy so unit jobs do not need browser binaries.
- See [testing-layers.md](./references/testing-layers.md) for `vitest.config.js` and test patterns.

### 4. Implement Integration Tests
- Run Node-side tests (`// @vitest-environment node` at the top of each file) against the real build output and temp repo copies.
- Verify build completeness, shared navigation/header presence, cross-page link/anchor consistency, case-sensitivity collisions, and cross-module data contracts (e.g., `localStorage` schema compatibility).

### 5. Implement End-to-End (E2E) Tests
- Configure Playwright (`playwright.config.js`) with desktop browsers, mobile viewport, and a separate `perf` project (`testDir: "tests/perf"`).
- Keep `test:e2e` scoped to the browser projects so it does not unexpectedly run `perf`.
- Wait for debounced saves before navigating, seed required starting state (e.g., currency/auth), eliminate network flakiness (inline or route local copies of CDN scripts), run `@axe-core/playwright` accessibility checks, and scope `toHaveScreenshot()` baselines to a minimal set of projects.

### 6. Implement Performance Tests & Budgets
- Configure Lighthouse CI (`lighthouserc.cjs`) using full `http://localhost/...` URLs with `staticDistDir`.
- Set uncompressed file-size budgets (`budgets.json`) ~20% above verified current file sizes.
- Add Playwright timing specs (`sheet-timing.spec.js`); record baseline timings for several runs before enforcing hard CI thresholds.

### 7. Wire CI/CD Pipeline & Update Documentation
- Set up the parallel CI DAG (`static` + `unit` → `build` → `integration` + `e2e` + `theme-tests` + `performance` → `deploy` → `smoke`) and a `nightly.yml` job for external links and live-site checks.
- Set `cancel-in-progress: ${{ github.event_name == 'pull_request' }}` so main-branch deploys are never cancelled mid-flight, and keep intermediate build artifacts to `retention-days: 1`.
- Update `README.md` and `docs/TESTING-AND-CI.md` (including a review-notes/decisions log) so docs stay in sync with the implemented pipeline.
- See [cicd-and-docs.md](./references/cicd-and-docs.md) for workflow templates and the documentation checklist.

## Verification Checklist
- [ ] `npm run lint:html` and `npm run lint:links` pass with 0 errors.
- [ ] `npm run test:unit -- --coverage` passes and meets coverage targets.
- [ ] `npm run build` completes within budget and `npm run test:integration` passes.
- [ ] `npm run test:e2e` passes across configured browsers without network dependencies.
- [ ] `npm run test:perf` and `npx playwright test --project=perf` pass and record metrics.
- [ ] CI workflow gates `deploy` on all test jobs and runs `smoke` against `needs.deploy.outputs.page_url`.
