import { test, expect } from "@playwright/test";
import { stubJquery } from "./helpers.js";

async function fillRequiredSelects(container) {
  const selects = container.locator("select");
  const count = await selects.count();
  for (let i = 0; i < count; i++) {
    const sel = selects.nth(i);
    if (await sel.isVisible() && !(await sel.isDisabled())) {
      const val = await sel.inputValue();
      if (!val) {
        const optionCount = await sel.locator("option").count();
        if (optionCount > 1) {
          await sel.selectOption({ index: 1 });
        }
      }
    }
  }
}

test.describe("Character sheet", () => {
  test.beforeEach(async ({ page }) => {
    await stubJquery(page);
  });

  test("create, level up, damage/heal/rest, reload, export/import, and delete", async ({ page }) => {
    test.slow();
    await page.goto("character-sheet.html#blank");

    // 1. Create a character with the builder
    await page.locator('[data-act="new"]').click();
    const builder = page.locator("#cs-builder");
    await expect(builder).toBeVisible();

    await builder.locator("#b-name").fill("Aldric");
    await builder.locator('.cs-b-foot [data-bx^="go:"]:last-child').click();

    // Race step: pick Dwarf and fill any required selects
    await builder.locator('[data-bx="race:Dwarf"]').click();
    await fillRequiredSelects(builder);
    await builder.locator('.cs-b-foot [data-bx^="go:"]:last-child').click();

    // Class step: pick Mage and fill any required selects
    await builder.locator('[data-bx="class:Mage"]').click();
    await fillRequiredSelects(builder);

    // Advance through remaining steps (Subclass, Statistics, Spells, Equipment, Review)
    for (let step = 0; step < 10; step++) {
      const finishBtn = builder.locator('[data-bx="finish"]');
      if (await finishBtn.isVisible()) {
        await finishBtn.click();
        break;
      }
      // On the subclass step, pick the first subclass if none is selected
      const subCard = builder.locator('[data-bx^="sub:"]').first();
      if (await subCard.isVisible()) {
        await subCard.click();
      }
      // On the stats step, switch to GM approved scores (custom) and spend any leveling points
      const customMethod = builder.locator('[data-bx="method:custom"]');
      if (await customMethod.isVisible()) {
        await customMethod.click();
      }
      const addPtBtn = builder.locator('[data-bx^="pt:"][data-bx$=":1"]:not([disabled])').first();
      while (await addPtBtn.count()) {
        await addPtBtn.click();
      }
      await fillRequiredSelects(builder);
      await builder.locator('.cs-b-foot [data-bx^="go:"]:last-child').click();
    }

    await expect(builder).toBeHidden();
    await expect(page.locator("#cs-name")).toHaveValue("Aldric");
    await expect(page.locator('[data-out="level"]')).toHaveText("1");

    // 2. Level up raises the level
    await page.locator("#cs-levelup").click();
    const modal = page.locator("#cs-modal");
    if (await modal.isVisible()) {
      await modal.locator("button.cs-btn-red").click();
    }
    await expect(builder).toBeVisible();
    const lvClassCard = builder.locator(".cs-b-cards button").first();
    if (await lvClassCard.isVisible()) {
      await lvClassCard.click();
    }
    for (let step = 0; step < 10; step++) {
      const saveBtn = builder.locator('[data-bx="save"]');
      if (await saveBtn.isVisible()) {
        await saveBtn.click();
        break;
      }
      const addPtBtn = builder.locator('[data-bx^="pt:"][data-bx$=":1"]:not([disabled])').first();
      while (await addPtBtn.count()) {
        await addPtBtn.click();
      }
      await fillRequiredSelects(builder);
      await builder.locator('.cs-b-foot [data-bx^="go:"]:last-child').click();
    }
    await expect(builder).toBeHidden();
    await expect(page.locator('[data-out="level"]')).toHaveText("2");

    // 3. Take damage then Heal, then Partial and Full rest
    await page.locator("#cs-tab-combat").click();
    const beforeTotal = await page.evaluate(() => {
      const c = window.SparksSheet.char();
      const d = window.SparksSheet.compute(c);
      return { hpMax: d.hp.total, paMax: d.pa.total };
    });

    await page.locator("#dmg-amt").fill("5");
    await page.locator("#dmg-true").check();
    await page.locator('[data-act="damage"]').click();
    const afterDmg = await page.evaluate(() => window.SparksSheet.char().cur.hp);
    expect(afterDmg).toBe(beforeTotal.hpMax - 5);

    await page.locator("#dmg-amt").fill("3");
    await page.locator('[data-act="heal"]').click();
    const afterHeal = await page.evaluate(() => window.SparksSheet.char().cur.hp);
    expect(afterHeal).toBe(beforeTotal.hpMax - 2);

    // Partial rest restores Mana by the character's level: empty it first, check the gain,
    // and only then take the full rest.
    const level = await page.evaluate(() => {
      window.SparksSheet.char().cur.mana = 0;
      return window.SparksSheet.compute(window.SparksSheet.char()).level;
    });
    await page.locator('[data-act="partial"]').evaluate((el) => el.click());
    const afterPartial = await page.evaluate(() => {
      const c = window.SparksSheet.char();
      return { mana: c.cur.mana, manaMax: window.SparksSheet.compute(c).mana.total };
    });
    expect(afterPartial.mana).toBe(Math.min(level, afterPartial.manaMax));
    expect(afterPartial.mana).toBeGreaterThan(0);

    await page.locator('[data-act="full"]').evaluate((el) => el.click());
    const afterRest = await page.evaluate(() => {
      const c = window.SparksSheet.char();
      const d = window.SparksSheet.compute(c);
      return { hp: c.cur.hp == null ? d.hp.total : c.cur.hp, hpMax: d.hp.total };
    });
    expect(afterRest.hp).toBe(afterRest.hpMax);

    // 4. Wait for 350ms debounced save before reloading
    await page.locator("#cs-name").fill("Aldric the Bold");
    await expect
      .poll(() =>
        page.evaluate(() => {
          const r = JSON.parse(localStorage.getItem("sparks-sheet-v2") || "{}");
          return r.chars?.[r.active]?.name;
        })
      )
      .toBe("Aldric the Bold");

    await page.reload();
    await expect(page.locator("#cs-name")).toHaveValue("Aldric the Bold");
    await expect(page.locator('[data-out="level"]')).toHaveText("2");

    // 5. Export then Import gives the same character
    await page.locator('[data-act="export"]').click();
    await expect(page.locator("#cs-modal")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#cs-modal button.cs-btn-red").click(),
    ]);
    await expect(page.locator("#cs-modal")).toBeHidden();
    const exportPath = await download.path();
    expect(exportPath).toBeTruthy();

    await page.fill("#cs-name", "Temp Before Import");
    await expect(page.locator("#cs-name")).toHaveValue("Temp Before Import");

    await page.locator("#cs-import-file").setInputFiles(exportPath);
    await expect(page.locator("#cs-name")).toHaveValue("Aldric the Bold");
    await expect(page.locator('[data-out="level"]')).toHaveText("2");

    // 6. Delete removes the character
    await page.locator('[data-act="delete"]').click();
    await expect(page.locator("#cs-modal")).toBeVisible();
    await page.locator("#cs-modal button.cs-btn-red").click();
    await expect(page.locator("#cs-modal")).toBeHidden();
    await expect(page.locator("#cs-name")).not.toHaveValue("Aldric the Bold");
  });
});
