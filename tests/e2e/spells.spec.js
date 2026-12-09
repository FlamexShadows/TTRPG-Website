import { test, expect } from "@playwright/test";
import { stubJquery } from "./helpers.js";

test.describe("Spells list and spell pages", () => {
  test.beforeEach(async ({ page }) => {
    await stubJquery(page);
  });

  test("clicking a school in the sidebar opens it", async ({ page }) => {
    await page.goto("spells-complete.html");
    const pyro = page.locator("details#pyromancy");
    await expect(pyro).not.toHaveAttribute("open", "");

    await page.locator('.school-nav a[href="#pyromancy"]').click();
    await expect(pyro).toHaveAttribute("open", "");
  });

  test("navigating with #pyromancy hash opens Pyromancy", async ({ page }) => {
    await page.goto("spells-complete.html#pyromancy");
    await expect(page.locator("details#pyromancy")).toHaveAttribute("open", "");
  });

  test("Fireball page shows stats and links back to Pyromancy", async ({ page }) => {
    await page.goto("spells-complete.html#pyromancy");
    await page.locator('details#pyromancy a[href="fireball.html"]').click();
    await expect(page).toHaveURL(/fireball\.html/);

    await expect(page.locator("article.spell h2")).toHaveText("Fireball");
    const stats = page.locator("dl.stat-block");
    await expect(stats).toContainText("20 Meters");
    await expect(stats).toContainText("Adept");
    await expect(stats).toContainText("Pyromancy");

    await page.locator('p.spell-back a[href="spells-complete.html#pyromancy"]').click();
    await expect(page).toHaveURL(/spells-complete\.html#pyromancy/);
    await expect(page.locator("details#pyromancy")).toHaveAttribute("open", "");
  });
});
