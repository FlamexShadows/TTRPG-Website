import { test, expect } from "@playwright/test";
import { stubJquery } from "./helpers.js";

test.describe("Loot roller", () => {
  test.beforeEach(async ({ page }) => {
    await stubJquery(page);
  });

  test("rolling for a level produces a haul within the expected treasure value", async ({ page }) => {
    await page.goto("loot-roller.html");

    await page.selectOption("#lvl", "6");
    await page.click("#roll");

    const items = page.locator("#items li:not(.empty)");
    await expect(items.first()).toBeVisible();
    expect(await items.count()).toBeGreaterThan(0);

    const totalText = await page.locator("#total").textContent();
    const totalGp = Number(totalText.replace(/[^\d]/g, ""));
    // Default encounter is 1x TR8 Solo (2500) + 4x TR4 Minion (560) = 3060 GP
    expect(totalGp).toBeGreaterThanOrEqual(3060);

    // Dice log should record rolls
    const logCount = await page.locator("#log li").count();
    expect(logCount).toBeGreaterThan(0);

    // Single table roll works
    await page.selectOption("#tbl", "coins");
    await page.selectOption("#tband", "2");
    await page.click("#one");
    await expect(page.locator("#oneOut")).toContainText("GP");
  });
});
