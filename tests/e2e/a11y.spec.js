import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { stubJquery } from "./helpers.js";

const PAGES = [
  {
    name: "home",
    path: "index.html",
    // Known pre-existing Webpages/index.html issue: .tome-cover aria-label="Open the book" does not include visible cover text
    knownIssues: [{ rule: "label-content-name-mismatch", selector: ".tome-cover" }],
  },
  { name: "spell page", path: "fireball.html" },
  { name: "spell list", path: "spells-complete.html" },
  { name: "shops", path: "shops.html" },
  {
    name: "character sheet",
    path: "character-sheet.html",
    // Known pre-existing Webpages/character-sheet.{js,css} issues:
    // - color-contrast (4.21:1) on .v-ta .cs-lbl ("True Armor")
    // - label-content-name-mismatch on .cs-why / .cs-val buttons whose aria-label omits the numeric text
    knownIssues: [
      { rule: "color-contrast", selector: ".v-ta .cs-lbl" },
      { rule: "label-content-name-mismatch", selector: ".cs-why" },
      { rule: "label-content-name-mismatch", selector: ".cs-val" },
    ],
  },
];

// Drop only the nodes that match a documented rule-and-selector pair; every rule stays on,
// so the same rule failing on any other element is still reported.
async function withoutKnownIssues(page, violations, knownIssues = []) {
  const out = [];
  for (const v of violations) {
    const allowed = knownIssues.filter((k) => k.rule === v.id).map((k) => k.selector);
    let nodes = v.nodes;
    if (allowed.length) {
      const targets = nodes.map((n) => String(n.target[n.target.length - 1]));
      const known = await page.evaluate(
        ({ targets, allowed }) =>
          targets.map((t) => {
            const el = document.querySelector(t);
            return !!el && allowed.some((s) => el.matches(s));
          }),
        { targets, allowed }
      );
      nodes = nodes.filter((_, i) => !known[i]);
    }
    if (nodes.length) out.push({ ...v, nodes });
  }
  return out;
}

test.describe("Accessibility", () => {
  test.beforeEach(async ({ page }) => {
    await stubJquery(page);
  });

  for (const target of PAGES) {
    test(`${target.name} has no serious or critical axe violations`, async ({ page }) => {
      await page.goto(target.path);
      // Wait for header to load on pages that fetch a-header.html via jQuery
      await page.locator("#main-header").waitFor({ state: "attached" });

      const results = await new AxeBuilder({ page }).analyze();
      const severe = await withoutKnownIssues(
        page,
        results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
        target.knownIssues
      );
      expect(
        severe,
        severe
          .map((v) => `${v.id} (${v.impact}): ${v.description} [${v.nodes.map((n) => n.target.join(" ")).join(", ")}]`)
          .join("\n")
      ).toEqual([]);
    });
  }
});
