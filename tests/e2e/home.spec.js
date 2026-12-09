import { test, expect } from "@playwright/test";
import { stubJquery } from "./helpers.js";

test.describe("Home page tome", () => {
  test.beforeEach(async ({ page }) => {
    await stubJquery(page);
  });

  test("scrolling opens the tome and contents become clickable", async ({ page }) => {
    await page.goto("index.html");
    const tome = page.locator("#tome");
    await expect(tome).toHaveClass(/is-live/);

    const scrollTarget = await tome.evaluate(
      (el) => el.offsetTop + (el.offsetHeight - window.innerHeight) * 0.85
    );
    await page.evaluate((y) => window.scrollTo(0, y), scrollTarget);

    await expect(tome).toHaveClass(/is-open/);
    const beginLink = tome.locator(".tome-begin");
    await expect(beginLink).toBeVisible();
    await beginLink.click();
    await expect(page).toHaveURL(/character-sheet\.html/);
  });

  test("clicking the cover opens the tome", async ({ page }) => {
    await page.goto("index.html");
    const tome = page.locator("#tome");
    await tome.locator(".tome-cover").click();
    await expect(tome).toHaveClass(/is-open/, { timeout: 5000 });
    await expect(tome.locator(".tome-begin")).toBeVisible();
  });

  test("pressing Enter on the focused cover opens the tome", async ({ page }) => {
    await page.goto("index.html");
    const tome = page.locator("#tome");
    const cover = tome.locator(".tome-cover");
    await cover.focus();
    await cover.press("Enter");
    await expect(tome).toHaveClass(/is-open/, { timeout: 5000 });
  });

  test("reduced motion opens the tome immediately", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("index.html");
    const tome = page.locator("#tome");
    await expect(tome).toHaveClass(/is-static/);
    await expect(tome.locator(".tome-begin")).toBeVisible();
  });
});
