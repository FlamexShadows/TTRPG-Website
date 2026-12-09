# Testing Layers Reference

Configuration templates and verified gotchas for Unit, Integration, End-to-End, and Performance tests.

## 1. Unit Tests (`vitest.config.js`)

```js
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    environmentOptions: {
      jsdom: {
        url: "http://localhost/",   // localStorage requires a real origin
        pretendToBeVisual: true,    // provides requestAnimationFrame
      },
    },
    coverage: {
      provider: "v8",
      include: ["Webpages/*.js"],
      exclude: ["Webpages/*-data.js"],
    },
  },
});
```

### Unit Test Pitfalls
- **Coverage on IIFE scripts:** Use `await import(...)` instead of `window.eval(...)` so Vitest's `v8` provider instruments the code.
- **DOM preconditions:** Scripts that exit early when a mount element is missing (e.g., `#shop-app`) need that element in `document.body.innerHTML` *before* `import`. Use `vi.resetModules()` between isolated tests.
- **jsdom layout/media mocks:** `offsetHeight` and `getBoundingClientRect()` return `0` in `jsdom`, and `window.matchMedia` is undefined. Mock them before importing scroll/motion scripts.
- **Python `conftest.py`:** Lazy-import `sync_playwright` inside the `browser()` fixture so `pytest` unit tests can run in CI without Playwright installed.

## 2. Integration Tests (`tests/integration/`)

- **Node environment:** Start every file in `tests/integration/` with `// @vitest-environment node` so Eleventy, `child_process`, and Node APIs do not inherit `jsdom` from `vitest.config.js`.
- **Drift check:** Use `git status --porcelain <dir>` (not `git diff --exit-code`), because `git diff` ignores newly generated untracked files.
- **Cross-module storage contracts:** When two scripts require different DOM root elements, test them sequentially in one test using `vi.resetModules()` while preserving `localStorage`.

## 3. End-to-End Tests (`playwright.config.js`)

```js
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://127.0.0.1:8080", trace: "on-first-retry", screenshot: "only-on-failure" },
  webServer: { command: "npm run serve:site", url: "http://127.0.0.1:8080", reuseExistingServer: !process.env.CI },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "perf", testDir: "tests/perf", use: { ...devices["Desktop Chrome"] } },
  ],
});
```

### E2E Pitfalls
- **Project scoping:** Run `playwright test --project=chromium --project=firefox --project=webkit --project=phone` for `test:e2e` so `perf` only runs via `--project=perf`.
- **Debounced saves:** Poll `localStorage` (e.g., `expect.poll(...)`) after typing before navigating or reloading.
- **Local dev port collisions:** `reuseExistingServer` reuses any server on port 8080; stop local dev servers when verifying the built `_site/` output.
- **Visual baselines:** Scope `toHaveScreenshot()` to `chromium` and `phone` (generated on Linux in CI) to avoid maintaining 4-browser pixel baselines.

## 4. Performance Tests (`tests/perf/`)

- **Lighthouse CI (`lighthouserc.cjs`):** With `staticDistDir`, specify full `http://localhost/<page>.html` URLs (LHCI replaces the port automatically).
- **Size budgets (`budgets.json`):** Measure actual uncompressed file sizes first and set limits ~20% above current sizes.
- **Timing specs:** Collect CI timing artifacts for several runs before enforcing hard failure thresholds, then set limits at ~2x typical runner values.
