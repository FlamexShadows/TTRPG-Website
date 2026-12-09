import { test, expect } from "@playwright/test";
import { stubJquery } from "./helpers.js";

test.describe("Shops to character sheet", () => {
  test.beforeEach(async ({ page }) => {
    await stubJquery(page);
  });

  test("a purchase in the shop reaches the character sheet and syncs across tabs", async ({ context, page }) => {
    test.slow();
    // Setup: blank character starts with 0 gold, so give it a name and 100 GP
    await page.goto("character-sheet.html#blank");
    await page.evaluate(() => {
      const r = window.SparksSheet.roster();
      Object.assign(r.chars[r.active], { name: "Test Buyer", gold: 100 });
      localStorage.setItem("sparks-sheet-v2", JSON.stringify(r));
    });

    // Open a second tab on the character sheet to verify storage event sync
    const sheetTab = await context.newPage();
    await stubJquery(sheetTab);
    await sheetTab.goto("character-sheet.html");
    await expect(sheetTab.locator("#cs-name")).toHaveValue("Test Buyer");

    // Open General Store and verify buyer + gold
    await page.goto("general-store.html");
    await expect(page.locator("#sh-who")).toBeVisible();
    await expect(page.locator(".sh-purse strong")).toContainText("100 GP");

    // Pick two priced items from General Store (Abacus = 3 GP, Bedroll or first two <= 20 GP)
    const pricedItems = await page.evaluate(() => {
      return [...document.querySelectorAll(".sh-item")]
        .map((el) => {
          const name = el.querySelector(".sh-item-name")?.textContent?.trim();
          const priceText = el.querySelector(".sh-price")?.textContent?.trim() || "";
          const m = priceText.match(/^([\d,]+(?:\.\d+)?)\s*GP$/i);
          const addBtn = el.querySelector("[data-add]");
          return m && addBtn ? { key: addBtn.dataset.add, name, gp: Number(m[1].replace(/,/g, "")) } : null;
        })
        .filter((x) => x && x.gp > 0 && x.gp <= 20)
        .slice(0, 2);
    });
    expect(pricedItems.length).toBe(2);

    for (const item of pricedItems) {
      await page.locator(`[data-add="${item.key}"]`).click();
    }

    // Open shopping list and verify total
    await page.locator("#sh-fab").click();
    await expect(page.locator("#sh-list")).toBeVisible();
    const expectedTotal = pricedItems.reduce((sum, i) => sum + i.gp, 0);
    await expect(page.locator("#sh-total")).toContainText(`${expectedTotal} GP`);

    // Buy everything
    await page.locator("[data-checkout]").click();
    await expect(page.locator("#sh-modal")).toBeVisible();
    await page.locator("#sh-m-ok").click();
    await expect(page.locator("#sh-modal")).toBeHidden();

    const expectedGold = 100 - expectedTotal;
    await expect(page.locator(".sh-purse strong")).toContainText(`${expectedGold} GP`);

    // Second tab updates automatically via storage event
    await expect
      .poll(() => sheetTab.evaluate(() => window.SparksSheet.char().gold))
      .toBe(expectedGold);
    const tabInv = await sheetTab.evaluate(() => window.SparksSheet.char().inventory.map((i) => i.name));
    for (const item of pricedItems) {
      expect(tabInv).toContain(item.name);
    }

    // Navigating directly to character-sheet.html also shows the updated character
    await page.goto("character-sheet.html");
    const c = await page.evaluate(() => window.SparksSheet.char());
    expect(c.gold).toBe(expectedGold);
    for (const item of pricedItems) {
      expect(c.inventory.some((i) => i.name === item.name)).toBe(true);
    }
  });

  test("two open character sheets do not keep re-saving each other", async ({ context, page }) => {
    await page.goto("character-sheet.html#blank");
    const second = await context.newPage();
    await stubJquery(second);
    await second.goto("character-sheet.html");
    await expect(second.locator("#cs-name")).toBeVisible();
    // Let both tabs finish their start-up saves.
    await page.waitForTimeout(1000);

    // Count writes to the saved roster from each tab, then change one value in the first tab.
    const countWrites = (p) => p.evaluate(() => {
      window.__rosterWrites = 0;
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === "sparks-sheet-v2") window.__rosterWrites++;
        return orig.call(this, k, v);
      };
    });
    await countWrites(page);
    await countWrites(second);
    await page.locator("#cs-name").fill("Echo Test");
    await page.waitForTimeout(3000);

    const writes = (p) => p.evaluate(() => window.__rosterWrites);
    // The edit saves once; the other tab only reads it and must not write it back.
    expect(await writes(second)).toBe(0);
    expect(await writes(page)).toBeLessThanOrEqual(1);
    await expect(second.locator("#cs-name")).toHaveValue("Echo Test");
  });
});
