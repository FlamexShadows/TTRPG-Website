import { test, expect } from "@playwright/test";
import { stubJquery } from "./helpers.js";

test.describe("Shared header", () => {
  test.beforeEach(async ({ page }) => {
    await stubJquery(page);
  });

  test("dropdowns open on click and close when another opens", async ({ page }) => {
    await page.goto("combat.html");
    const header = page.locator("#main-header");
    await expect(header).toBeVisible();

    const rulesDropdown = header.locator(".dropdown.tab-rules");
    const creationDropdown = header.locator(".dropdown.tab-creation");

    await rulesDropdown.locator(".tab-marker").click();
    await expect(rulesDropdown).toHaveClass(/active/);
    await expect(rulesDropdown.locator(".dropdown-content")).toBeVisible();

    await creationDropdown.locator(".tab-marker").click();
    await expect(creationDropdown).toHaveClass(/active/);
    await expect(rulesDropdown).not.toHaveClass(/active/);

    // Clicking outside closes the active dropdown
    await page.locator(".main-content").click({ position: { x: 10, y: 10 } });
    await expect(creationDropdown).not.toHaveClass(/active/);
  });

  test("every menu link loads with 200 status", async ({ page, request }) => {
    await page.goto("combat.html");
    const header = page.locator("#main-header");
    await expect(header).toBeVisible();

    const hrefs = await header.locator("a[href]").evaluateAll((links) =>
      [...new Set(links.map((a) => a.getAttribute("href")).filter(Boolean))]
    );
    expect(hrefs.length).toBeGreaterThan(0);

    for (const href of hrefs) {
      const res = await request.get(`/${href}`);
      expect(res.status(), `Expected 200 for ${href}`).toBe(200);
    }
  });

  test("open dropdown stays inside a 390px phone viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("combat.html");
    const header = page.locator("#main-header");
    await expect(header).toBeVisible();

    const dropdowns = header.locator(".dropdown");
    const count = await dropdowns.count();
    for (let i = 0; i < count; i++) {
      const d = dropdowns.nth(i);
      await d.locator(".tab-marker").dispatchEvent("click");
      await expect(d).toHaveClass(/active/);
      const box = await d.locator(".dropdown-content").boundingBox();
      expect(box).not.toBeNull();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      await d.locator(".tab-marker").dispatchEvent("click");
      await expect(d).not.toHaveClass(/active/);
    }
  });

  test("back button appears only when arriving from another site page", async ({ page }) => {
    await page.goto("combat.html");
    const backBtn = page.locator("#main-header .book-back");
    await expect(page.locator("#main-header")).toBeVisible();
    await expect(backBtn).toBeHidden();

    // Navigate to another page via a link so document.referrer is same-origin
    await page.locator("#main-header .tab-characters").click();
    await expect(page).toHaveURL(/characters\.html/);
    await expect(page.locator("#main-header")).toBeVisible();
    await expect(backBtn).toBeVisible();
    await backBtn.click();
    await expect(page).toHaveURL(/\/combat\.html$/);
  });
});
