import { defineConfig, devices } from "@playwright/test";

const rawLiveUrl = process.env.PLAYWRIGHT_BASE_URL || process.env.BASE_URL;
// Pages serves the site under /<repo>/; a trailing slash keeps relative goto() paths inside it.
const liveUrl = rawLiveUrl ? rawLiveUrl.replace(/\/*$/, "/") : undefined;

export default defineConfig({
  testDir: "tests/e2e",
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: liveUrl || "http://127.0.0.1:8080", trace: "on-first-retry", screenshot: "only-on-failure" },
  webServer: liveUrl ? undefined : { command: "npm run serve:site", url: "http://127.0.0.1:8080", reuseExistingServer: !process.env.CI },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
    // Timing tests live outside tests/e2e, so they need their own testDir.
    { name: "perf", testDir: "tests/perf", use: { ...devices["Desktop Chrome"] } },
  ],
});
