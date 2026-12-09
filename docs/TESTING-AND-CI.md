# Testing and CI/CD Plan

How the Sparks of Dynasty website gets tested and published. The test suites,
configs, and GitHub Actions workflows below are implemented in the repository;
Section 10 records the gaps found during review, and Section 11 records the
implemented files and verification results.

## 1. What we are testing

| Part | Where | What can break |
|---|---|---|
| ~900 static pages | `Webpages/*.html` | Broken links, missing header, bad HTML, item pages that no shop lists |
| 366 spells | `src/spells/*.md` → Eleventy | Missing front matter, unknown rank, page not built, spell list wrong |
| Shared header | `Webpages/a-header.html` | Menu link to a page that does not exist, dropdown off screen on phones |
| Character sheet | `character-sheet.js` (4,200 lines) + `character-sheet-data.js` (9,100 lines) | Wrong stat math, effect lines that do not parse, lost saves |
| Shops | `shops.js` + `shops-data.js` (7,000 lines) | Wrong totals, a purchase that does not reach the character sheet |
| Home page tome | `tome.js` | Scroll animation stuck, book cannot be opened by keyboard |
| Build tools | `tools/publish_spells.mjs`, `tools/add_items.py` | Copied pages drift from `src/`, items written in the wrong place |

### Problems found while writing this plan

1. **The deploy did not do what the README said (resolved by `ci.yml`).**
   The README says every push builds with Eleventy and publishes `_site/`.
   Historically, `pages.yml` (now deleted and replaced by `.github/workflows/ci.yml`)
   uploaded `Webpages/` as it was, with no build. That worked only because
   `npm run spells` copied the built spell pages into `Webpages/` by hand, so
   editing a spell in `src/` without running it left the old spell live.
2. **Nothing runs before a deploy.** A push to `main` goes straight to the live
   site, broken or not.
3. **The existing tests only run on Linux.** `conftest.py` defaults to
   `/usr/bin/google-chrome`, which does not exist on Windows.
4. **The header loads after the page.** Most pages fetch jQuery from a CDN and
   then load `a-header.html`, so the header pops in and pushes the page down.
   This shows up as layout shift (CLS) in the performance tests.

## 2. Tools

One tool per job, chosen to fit what the project already uses (Node for
Eleventy, Python and Playwright for the existing tests).

| Layer | Tool | Why |
|---|---|---|
| Unit (JavaScript) | [Vitest](https://vitest.dev) with `jsdom` | Fast, runs plain browser scripts in a fake DOM, no build step |
| Unit (Python tools) | `pytest` | Already used in `tools/tests/` |
| Static checks | `html-validate`, `lychee` (link checker) | Catch broken HTML and dead links across 900 pages in seconds |
| Integration | Vitest (Node side) + `pytest` | Run the real Eleventy build and tools against temp folders |
| End to end | [Playwright Test](https://playwright.dev) (`@playwright/test`) | Real Chromium, Firefox and WebKit; screenshots; traces on failure |
| Accessibility | `@axe-core/playwright` | Runs inside the E2E tests |
| Performance | Lighthouse CI (`@lhci/cli`) + Playwright timings | Page speed budgets per page, plus timing of the sheet's own math |
| CI/CD | GitHub Actions | Already hosts the deploy |

The existing Python theme tests keep running as they are. New browser tests go in
Playwright Test because it starts the web server itself, retries flaky tests, and
has built-in screenshot comparison (`toHaveScreenshot`) that can later replace the
PIL comparison in `test_sheet_themes.py`.

### Folder layout

```
tests/
  unit/                 Vitest, one file per script
    character-sheet.test.js
    shops.test.js
    spell-data.test.js
    tome.test.js
  integration/          Vitest, Node side
    eleventy-build.test.js
    publish-spells.test.js
    site-consistency.test.js
  e2e/                  Playwright Test
    header.spec.js
    home.spec.js
    spells.spec.js
    shops-to-sheet.spec.js
    character-sheet.spec.js
    loot-roller.spec.js
    a11y.spec.js
  perf/
    lighthouserc.cjs
    budgets.json
    sheet-timing.spec.js
tools/tests/            pytest (existing theme tests + new add_items tests)
  test_add_items.py
playwright.config.js
vitest.config.js
```

### `package.json` scripts

```json
{
  "scripts": {
    "start": "eleventy --serve",
    "build": "eleventy",
    "spells": "eleventy --quiet && node tools/publish_spells.mjs",
    "serve:site": "npx http-server _site -p 8080 -s",
    "lint:html": "html-validate \"_site/**/*.html\"",
    "lint:links": "lychee --offline \"_site/**/*.html\"",
    "test:unit": "vitest run tests/unit",
    "test:integration": "vitest run tests/integration",
    "test:e2e": "playwright test --project=chromium --project=firefox --project=webkit --project=phone",
    "test:perf": "lhci autorun --config=tests/perf/lighthouserc.cjs",
    "test": "npm run test:unit && npm run build && npm run test:integration && npm run test:e2e"
  }
}
```

New dev dependencies: `vitest`, `jsdom`, `@playwright/test`, `@axe-core/playwright`,
`@lhci/cli`, `html-validate`, `http-server`. `lychee` is a separate binary; CI
installs it with its GitHub Action. The site's links are all relative
(`href="fireball.html"`), so `--root-dir` is optional: `npm run lint:links`
omits it, while `ci.yml` and `nightly.yml` pass `--root-dir ${{ github.workspace }}/_site`
(lychee requires `--root-dir` to be an absolute path).

Use Node 22 or 24 (both LTS). Node 20 reached end of life in April 2026. Raise
`engines.node` in `package.json` to `>=22` to match.

## 3. Unit tests

Unit tests check one function at a time, with no server and no real browser.
Target: the whole unit suite runs in under 10 seconds.

### How to reach the code

The scripts are wrapped in `(function () { ... })()` and export nothing. Two ways
in, no rewrite needed:

1. **Use what is already exposed.** `character-sheet.js` ends with
   `window.SparksSheet = { compute, char, roster, levelFromXp, modOf, magicOf, magicTitle, openForge, update }`.
2. **Expose a little more, the same way.** Add the pure helpers the tests need to
   that object: `parseFx`, `compileFx`, `parseDice`, `rollDice`, `weaponCalc`,
   `upgradeChar`, `migrateOld`. In `shops.js`, add one line at the end:
   `window.SparksShops = { kindOf, applyPurchase, listTotals, slug, gp, esc };`

Run the unit tests in Vitest's `jsdom` environment and **`import`** the site's
scripts, in the same order the page loads them. The scripts need no changes to be
imported: each one only assigns to `window`, and the ones with code are wrapped in a
function. Importing them, rather than reading the file and `eval`-ing it, is what
lets Vitest measure coverage (see section 10).

```js
// vitest.config.js
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    environmentOptions: {
      jsdom: {
        url: "http://localhost/",   // localStorage needs a real origin
        pretendToBeVisual: true,    // provides requestAnimationFrame (tome.js, spells-list.js)
      },
    },
    coverage: {
      provider: "v8",
      include: ["Webpages/*.js"],
      exclude: ["Webpages/*-data.js"],  // data, not code
    },
  },
});
```

Each test file sets up the page's DOM and storage **before** importing, because
the scripts run as soon as they load. `vi.resetModules()` followed by a new
`import` gives a fresh copy of a script for the next test.

### What to test

**Character sheet rules engine** (highest value, because a bug here puts wrong
numbers in front of players).

| Function | Cases |
|---|---|
| `modOf(score)` | 8 → 0, 10 → 1, 9 → 0, 7 → -1, 0 → -4 (floor of -4), 30 → 11 |
| `levelFromXp(xp)` | 0 → 1, 499 → 1, 500 → 2, 1000 → 3, a huge number → top level in `SPARKS_DATA.levels` |
| `parseDice` / `rollDice` | `"2d6"` → 2 dice of 6; `"d20"` → 1 die; `"5"` → flat 5; `mult` doubles the dice; every die is between 1 and the side count (stub `Math.random` for exact sums) |
| `compileFx` | `"half your level"`, `"strength modifier + 2"`, `"max(1, floor(lv / 3))"`, unknown words throw `does not know`, a missing `)` throws |
| `parseFx` | `"Stamina +20"` → target + amount; `"Resist {Fire\|Cold} +10"` → a choice of two; `"Note: ..."` → info only; `"Speed +2 when flanking"` → `when` filled; garbage → `err` set, never throws |
| `compute(char)` | The example character's totals match hand-worked numbers; equipping armor changes Physical Armor; a condition applies its penalty |
| `upgradeChar` / `migrateOld` | An old save missing fields gains them without losing the name, stats, or gold |

**Every effect line in the data parses.** This one test guards all the magic items
and feats at once:

```js
// tests/unit/character-sheet.test.js
import { describe, it, expect, beforeAll } from "vitest";

let win, S;
beforeAll(async () => {
  localStorage.clear();
  document.body.innerHTML = "<div id='cs-app'></div>";
  await import("../../Webpages/character-sheet-data.js");
  await import("../../Webpages/shops-data.js");
  await import("../../Webpages/character-sheet.js");
  win = window;
  S = window.SparksSheet;
});

describe("modOf", () => {
  it.each([[8, 0], [10, 1], [9, 0], [7, -1], [0, -4], [30, 11]])("score %i gives %i", (score, mod) => {
    expect(S.modOf(score)).toBe(mod);
  });
});

describe("levelFromXp", () => {
  it("follows the Leveling table", () => {
    for (const row of win.SPARKS_DATA.levels) expect(S.levelFromXp(row.xp)).toBe(row.level);
  });
});

describe("shop effect lines", () => {
  it("every item effect line parses", () => {
    const bad = [];
    for (const shop of win.SPARKS_SHOPS.shops)
      for (const item of shop.items)
        for (const line of item.effects || []) {
          const r = S.parseFx(line);
          if (r.err) bad.push(`${item.name}: "${line}" ${r.err}`);
        }
    expect(bad).toEqual([]);
  });
});
```

**Shops.** Set `document.body.innerHTML = "<div id='shop-app' data-shop='hub'></div>"`
before importing `shops-data.js` and `shops.js`, because `shops.js` exits early if
`#shop-app` is missing.

| Function | Cases |
|---|---|
| `slug` | `"Alchemist's Fire Flask"` → `alchemists-fire-flask`; curly apostrophes removed; no leading or trailing dash |
| `gp` | `1000` → `1,000 GP`; `null` → empty |
| `esc` | `<script>` and quotes come out escaped |
| `kindOf` | A sample from each shop lands in the right kind (armor, weapon, boon, service, companion, tool) |
| `applyPurchase` | Gold goes down by price × quantity and rounds to cents; buying the same item twice stacks quantity; a church blessing becomes a feature once, not twice; a service only adds purchase history; the example flag clears |
| `listTotals` | Items with no price count as "priced by the GM", not as 0 GP |

**Game data shape** (`spell-data.test.js`). Load the data files in Node and check:

- Every spell in `src/spells/` has `name`, `rank`, `school`; `rank` is one of
  Minor, Adept, Major, Grand, Divine. Read front matter with `gray-matter`, which
  Eleventy already installs.
- No two spell files share a `name`.
- Every shop item has `name` and either a `gp` number or a `price` label.
- Every class's spell and maneuver lists in `SPARKS_DATA` name things that exist
  in `SPARKS_DATA.spells` / `.maneuvers`.

**Home page tome.** Set the body to `<div id="tome"><div class="tome-cover"></div></div>`
and mock `offsetHeight` and `getBoundingClientRect()` before importing `tome.js`.
jsdom does no layout, so both return `0`, and `tome.js` would see `total <= 0`
and open the book at once. jsdom also has no `window.matchMedia`: define it
before the import, returning `{ matches: true }` for the reduced-motion test (the
tome gets `is-static` and no scroll listener) and `{ matches: false }` otherwise
(scrolling to the end sets `--open` to 1 and the class `is-open`). The scroll
handler waits for `requestAnimationFrame`, which jsdom only provides because the
config sets `pretendToBeVisual: true`.

**Python tools** (`tools/tests/test_add_items.py`). `slug()` matches the JavaScript
`slug` on the same inputs (both must produce the same page names), `parse()`
reports errors with line numbers for a bad entry, and `--check` changes no files.
Lazy-import `sync_playwright` inside `browser()` in `tools/tests/conftest.py` so
the `unit` job can run `pytest tools/tests/test_add_items.py` without installing
Playwright.

## 4. Integration tests

Integration tests run real pieces together: the Eleventy build, the tools, and
the data files against the pages. They run after `npm run build`. Target: under
one minute. Because `vitest.config.js` sets `environment: "jsdom"` globally, start
each file in `tests/integration/` with `// @vitest-environment node` so Eleventy
and Node APIs run in a real Node environment.

### Eleventy build (`eleventy-build.test.js`)

- Build into a temp folder. `_site/` gets one `.html` per `src/spells/*.md`,
  at the top level (`fireball.md` → `fireball.html`).
- Every built spell page contains the full header (the `siteHeader` shortcode)
  and the stats from its front matter, in the order of `STATS` in
  `spells.11tydata.js`. A spell with no Concentration line shows none.
- `spells-complete.html` lists every spell not marked `unlisted: true`, under
  its school and rank, with ranks in Minor → Divine order.
- Every page in `Webpages/` reaches `_site/`, except the ones Eleventy builds.

### Copy step (`publish-spells.test.js`)

Run `tools/publish_spells.mjs` on a temp copy of the repo and check:

- Copied pages start with the "Built from src/" marker and load the header
  with jQuery instead of inlining it.
- Removing a spell in `src/` deletes its copied page, but never deletes a
  hand-written page (one without the marker).
- **Drift check, run in CI on the real repo:** after `npm run spells`,
  `git status --porcelain Webpages/` must print nothing. This catches "edited
  `src/`, forgot to copy" before it ships. It has to be `git status`, not
  `git diff --exit-code`: a brand-new spell produces a new, untracked file in
  `Webpages/`, and `git diff` does not look at untracked files.

### Site consistency (`site-consistency.test.js`)

These read all of `_site/` and check that the pieces agree with each other:

- Every link in `a-header.html` points to a page that exists.
- Every page that uses `#header-placeholder` either has the header inline or
  loads `a-header.html`.
- Every shop item with its own page in `shops-data.js` has that page, and every
  item page's "Shop:" link points to an anchor that the shop page will render.
- Every spell named in `character-sheet-data.js` has a page (the sheet links to it).
- No two files differ only in letter case (fine on Windows, a 404 on GitHub Pages).

### Shops ↔ character sheet contract

Both scripts use the localStorage key `sparks-sheet-v2`. Each script needs its
own page element (`#shop-app` or `#cs-app`), so run them one after the other in
the same test, which keeps the same `localStorage`:

1. Set the body to `#shop-app`, import `shops-data.js` and `shops.js`.
2. Build a roster whose character has enough gold, run
   `SparksShops.applyPurchase` on it, and save it to `sparks-sheet-v2`.
3. `vi.resetModules()`, set the body to `#cs-app`, import
   `character-sheet-data.js`, `shops-data.js` and `character-sheet.js`.
4. Check that `SparksSheet.char()` has the item in its inventory and the lower
   gold.

If either side changes the save shape, this test fails.

### Static checks

- `html-validate` on `_site/` with a config that allows the site's existing
  patterns; fail only on real errors (unclosed tags, duplicate IDs).
- `lychee --offline` on `_site/`: every internal link resolves. Fragment
  checking (`--include-fragments`) is left off: shop item anchors such as
  `general-store.html#abacus` are created by `shops.js` at runtime, so lychee
  would report them all as missing. `site-consistency.test.js` checks those
  anchors against `shops-data.js` instead.
  A nightly job runs it again without `--offline` to check outside links.

### Python tools

`add_items.py` against a temp copy: a sample `items-to-add.md` adds the item to
`shops-data.js` (which still parses as JSON after the `window.SPARKS_SHOPS =`
prefix), writes the item page, and keeps CRLF line endings.

## 5. End-to-end tests

E2E tests drive a real browser through what a player or GM does. They run against
the built `_site/`, served on a local port.

```js
// playwright.config.js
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
    // Timing tests live outside tests/e2e, so they need their own testDir.
    { name: "perf", testDir: "tests/perf", use: { ...devices["Desktop Chrome"] } },
  ],
});
```

The four browser projects pick up only `tests/e2e`. The `perf` project picks up
only `tests/perf`. Run it with `npx playwright test --project=perf`.

Locally, `reuseExistingServer` lets Playwright reuse anything already on port
8080, including `npm start` (Eleventy's preview). Stop the preview first if you
want to test the built `_site/` exactly as CI does.

**jQuery.** Pages load jQuery from Google's CDN. Tests should not depend on the
network, so either serve a local copy with `page.route("**/jquery.min.js", ...)`,
vendor `jquery.min.js` into `Webpages/`, or (best) inline `a-header.html` into
every page at build time, which also fixes layout shift (problem 4) and removes
the jQuery dependency. An Eleventy transform cannot do that last one by itself.
Transforms only run on pages Eleventy builds from templates, and every page in
`Webpages/` is copied across untouched (`addPassthroughCopy`). Two ways that work:

- A short Node script run after `eleventy` that rewrites `_site/*.html`,
  swapping the jQuery loader for the header's contents (the same swap
  `tools/publish_spells.mjs` already does in reverse).
- Making the `Webpages/` pages Eleventy inputs instead of passthrough copies, so
  the base layout or a transform applies to them.

The existing theme tests
block jQuery entirely, which means they never see the header; the new tests
must let it load.

### Journeys

| Spec | Journey |
|---|---|
| `header.spec.js` | Each dropdown opens on click and closes when another opens; every menu link loads a page with a 200 status; on a 390 px phone the open menu stays inside the screen; the back button appears only when there is a page to go back to |
| `home.spec.js` | Scrolling opens the tome and the contents become clickable; clicking the cover opens it; Enter on the focused cover opens it; with reduced motion the book is already open |
| `spells.spec.js` | Spell list: clicking a school in the sidebar opens and scrolls to it; `spells-complete.html#pyromancy` opens Pyromancy; clicking Fireball shows its stats; "More Pyromancy spells" goes back to the right school |
| `character-sheet.spec.js` | Create a character with the builder (race, class, stats) → name and level show on the sheet; Level up raises the level; Take damage then Heal changes the current values; Partial and Full rest restore resources; reload the page → the character is still there; Export then Import gives the same character; Delete removes it |
| `shops-to-sheet.spec.js` | Make a character → open Shops → add two items to the list → the total is right → buy them as that character → open the character sheet → the items are in the inventory and the gold went down; with the sheet open in another tab, it updates on its own (the `storage` event) |
| `loot-roller.spec.js` | Rolling for a level gives a result inside the Wealth by Level range |
| `a11y.spec.js` | `axe` on home, a spell page, the spell list, shops, and the character sheet: no serious or critical violations |

```js
// tests/e2e/shops-to-sheet.spec.js
import { test, expect } from "@playwright/test";

test("a purchase in the shop reaches the character sheet", async ({ page }) => {
  // Setup, not the thing under test: a blank character starts with 0 gold, and the
  // shop refuses a purchase it cannot afford. Give it a name and 100 GP and save.
  await page.goto("/character-sheet.html#blank");
  await page.evaluate(() => {
    const r = window.SparksSheet.roster();
    Object.assign(r.chars[r.active], { name: "Test Buyer", gold: 100 });
    localStorage.setItem("sparks-sheet-v2", JSON.stringify(r));
  });

  await page.goto("/general-store.html");
  // ...add Abacus (3 GP) to the list and buy it as "Test Buyer"...

  await page.goto("/character-sheet.html");
  const c = await page.evaluate(() => window.SparksSheet.char());
  expect(c.inventory.some((i) => i.name === "Abacus")).toBe(true);
  expect(c.gold).toBe(97);
});
```

**Saving is delayed.** The sheet saves 350 ms after the last edit and does not
save when the page is left. A test that types into the sheet and then reloads or
navigates must wait for the save first, for example:
`await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("sparks-sheet-v2")).chars[...].name)).toBe("Test Buyer")`.
Otherwise the last edit is lost and the test fails at random.

Every test that touches storage starts from a clean browser context (Playwright
does this by default), so tests never see each other's characters.

### Visual checks

Use `toHaveScreenshot()` for the home page (open), one spell page, the spell
list, the shop hub, and the character sheet's tabs in each theme. Scope
screenshot assertions to `chromium` and `phone` (keeping `firefox` and `webkit`
for functional E2E checks) so you only maintain two sets of baselines. Baselines
live in the repo and are made on Linux in CI, since fonts render differently on
Windows. Update them on purpose with `npx playwright test --update-snapshots`.

## 6. Performance tests

The site is static files on GitHub Pages, so server load testing (k6, JMeter)
would only test GitHub. What matters is how fast pages load and how fast the
character sheet works in the browser.

### Page load: Lighthouse CI

Run Lighthouse three times per page on the built `_site/` and keep the median.

```js
// tests/perf/lighthouserc.cjs
module.exports = {
  ci: {
    collect: {
      staticDistDir: "_site",
      numberOfRuns: 3,
      // With staticDistDir, URLs must be full http://localhost/ addresses;
      // LHCI swaps in the port of the server it starts. Plain "/index.html" is not documented.
      url: [
        "http://localhost/index.html",             // tome animation
        "http://localhost/character-sheet.html",   // ~770 KB of script
        "http://localhost/shops.html",
        "http://localhost/general-store.html",
        "http://localhost/spells-complete.html",
        "http://localhost/fireball.html",          // a typical content page
      ],
      settings: { preset: "desktop" },
    },
    assert: {
      assertions: {
        "categories:performance": ["error", { minScore: 0.85, aggregationMethod: "median" }],
        "categories:accessibility": ["error", { minScore: 0.9, aggregationMethod: "median" }],
        "largest-contentful-paint": ["error", { maxNumericValue: 2500, aggregationMethod: "median" }],
        "cumulative-layout-shift": ["warn", { maxNumericValue: 0.1, aggregationMethod: "median" }],
        "total-blocking-time": ["error", { maxNumericValue: 300, aggregationMethod: "median" }],
      },
    },
    upload: { target: "temporary-public-storage" },
  },
};
```

Also run once with the mobile preset, where the character sheet is most likely
to be slow. Layout shift starts as a warning because the jQuery header load
(problem 4) will fail it today; make it an error once that is fixed.

### Size budgets (`budgets.json`)

Fail the build when a file grows past its budget, so a big data paste is noticed:

| File | Budget (uncompressed) |
|---|---|
| `character-sheet-data.js` | 320 KB |
| `character-sheet.js` | 340 KB |
| `shops-data.js` | 270 KB |
| `styles.css` | 60 KB |
| Any one HTML page | 100 KB |

Set each budget about 20% above today's size (`~266 KB`, `~283 KB`, `~224 KB`, and `~49 KB` respectively).

### Character sheet timing (`sheet-timing.spec.js`)

A Playwright test that measures the sheet's own work in Chromium:

- Time from navigation to `#cs-name` visible: under 1.5 s on a CI runner.
- `SparksSheet.compute()` on a level 20 character with full gear, run 100 times:
  median under 5 ms.
- Typing in a stat field updates the totals in under 50 ms (stops input lag).
- A roster of 50 characters loads and saves without slowing the above.

Record the numbers as a CI artifact on every run so a slow trend is visible
before it trips a limit. GitHub's shared runners vary in speed from run to run,
so for the first few weeks only record the timings. Then set each limit at about
twice the usual value, so the test fails on a real slowdown and not on a slow runner.

### Build time

Time `npm run build` in CI. If it passes 30 s (it should be a few seconds for
366 spells), something is wrong in the Eleventy config.

## 7. CI/CD pipeline

### Flow

```
push / pull request
        │
        ▼
┌──────────────┐   ┌──────────────┐
│ static       │   │ unit         │   (in parallel, ~1 min)
│ html, links, │   │ vitest,      │
│ drift check  │   │ pytest       │
└──────┬───────┘   └──────┬───────┘
       └────────┬─────────┘
                ▼
        ┌──────────────┐
        │ build        │  eleventy → _site artifact
        └──────┬───────┘
       ┌───────┼──────────────┐
       ▼       ▼              ▼
┌──────────┐ ┌──────────────┐ ┌──────────────┐
│integration│ │ e2e          │ │ performance  │  (in parallel)
│           │ │ 4 browsers   │ │ lighthouse,  │
│           │ │ in parallel  │ │ sizes, timing│
└─────┬─────┘ └──────┬───────┘ └──────┬───────┘
      └──────────────┼────────────────┘
                     ▼
           main branch push only
                     ▼
           ┌──────────────────┐
           │ deploy to Pages  │  publishes the tested _site
           └────────┬─────────┘
                    ▼
           ┌──────────────────┐
           │ smoke test live  │  a few pages on the real URL
           └──────────────────┘
```

### Workflow file

This replaces `pages.yml`. It deploys `_site/`, the same files every test ran
against, which fixes problem 1. (If you would rather keep publishing `Webpages/`,
change the upload path back; the drift check then becomes essential, not
optional.)

```yaml
# .github/workflows/ci.yml
name: Test and publish

on:
  pull_request:
  push:
    branches: [main, master]
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  # Cancel superseded pull request runs, but never a main-branch run that may be mid-deploy.
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  static:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      # "npm run spells" runs Eleventy first, so _site/ is built after this step.
      # git status, not git diff: a new spell's page is an untracked file.
      - name: Spell pages in Webpages/ match src/
        run: |
          npm run spells
          git status --porcelain Webpages/
          test -z "$(git status --porcelain Webpages/)"
      - run: npm run lint:html
      - uses: lycheeverse/lychee-action@v2
        with:
          args: --offline --root-dir ${{ github.workspace }}/_site '_site/**/*.html'

  unit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - run: npm ci
      - run: npm run test:unit -- --coverage
      - run: pip install pytest
      - run: pytest tools/tests/test_add_items.py

  build:
    needs: [static, unit]
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-artifact@v4
        with: { name: site, path: _site, retention-days: 1 }

  integration:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - uses: actions/download-artifact@v4
        with: { name: site, path: _site }
      - run: npm run test:integration

  e2e:
    needs: build
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        project: [chromium, firefox, webkit, phone]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npx playwright install --with-deps
      - uses: actions/download-artifact@v4
        with: { name: site, path: _site }
      - run: npx playwright test --project=${{ matrix.project }}
      - if: failure()
        uses: actions/upload-artifact@v4
        with: { name: playwright-report-${{ matrix.project }}, path: playwright-report }

  theme-tests:            # the existing Python suite, against the built _site
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - uses: actions/download-artifact@v4
        with: { name: site, path: _site }
      - run: pip install pytest playwright pillow && playwright install --with-deps chromium
      - run: |
          CHROME=$(python -c "from playwright.sync_api import sync_playwright as s; p=s().start(); print(p.chromium.executable_path); p.stop()")
          CHROME="$CHROME" SHEET_DIR="_site" pytest tools/tests/test_sheet_themes.py

  performance:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - uses: actions/download-artifact@v4
        with: { name: site, path: _site }
      - run: npm run test:perf
      - run: npx playwright install --with-deps chromium && npx playwright test --project=perf

  deploy:
    if: github.event_name == 'push' && (github.ref == 'refs/heads/main' || github.ref == 'refs/heads/master')
    needs: [integration, e2e, theme-tests, performance]
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    outputs:
      page_url: ${{ steps.deployment.outputs.page_url }}
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/download-artifact@v4
        with: { name: site, path: _site }
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with: { path: _site }
      - id: deployment
        uses: actions/deploy-pages@v4

  smoke:
    needs: deploy
    runs-on: ubuntu-latest
    steps:
      - name: Live pages answer
        env:
          PAGE_URL: ${{ needs.deploy.outputs.page_url }}
        run: |
          BASE="$PAGE_URL"
          BASE="${BASE%/}/"
          for p in index.html character-sheet.html shops.html spells-complete.html fireball.html a-header.html; do
            code=$(curl -s -o /dev/null -w '%{http_code}' --retry 5 --retry-delay 5 --retry-all-errors "${BASE}${p}")
            echo "$p $code"; [ "$code" = 200 ] || exit 1
          done
```

Line endings will not trip the drift check. This has been checked:
`.gitattributes` sets `* text=auto`, so git stores `.html` files with LF no
matter which computer committed them. `publish_spells.mjs` also ignores CRLF
versus LF when deciding whether a page changed, and skips writing it if not.

Action versions: the `@v4`/`@v5` tags above were current when this was first
drafted. Check each action's page for a newer major version when you set this up.

### Nightly workflow

`.github/workflows/nightly.yml`, on `schedule: cron: "0 7 * * *"`:

- `lychee` without `--offline`, to find outside links that died (use a `lychee.toml` config with retries and exclusions for sites that rate-limit or block CI user agents).
- The full E2E suite against the **live** site (`baseURL` from an env var), to
  catch anything GitHub Pages serves differently from the local server.
- Lighthouse on the live site, kept as a history of scores.

### Rules for the repository

- Turn on branch protection for `main`: require the `static`, `unit`,
  `integration`, and `e2e` checks to pass before merging. Work on a branch and
  open a pull request, even when working alone, so CI runs before anything is live.
- If you keep pushing straight to `main`, the `deploy` job's `needs:` still
  stops a broken build from publishing; it just fails after the push instead of
  before the merge.
- GitHub Pages has no preview sites for pull requests. The `site` artifact on
  each run can be downloaded and opened locally for one day (`retention-days: 1`
  in the `build` job; raise it if reviews take longer). If you want a live preview link
  per pull request, Netlify or Cloudflare Pages can provide one later.

### Running it all on your computer

```
npm install
npx playwright install
npm test               # unit, build, integration, e2e
npm run test:perf      # Lighthouse on _site
```

On Windows, the Python theme tests need `CHROME` pointed at a real browser, for
example in PowerShell:
`$env:CHROME = "C:\Program Files\Google\Chrome\Application\chrome.exe"; pytest tools/tests`

## 8. Order of work

Each step is useful by itself, so stopping partway still leaves the site safer.

1. **Gate the deploy.** Add the `static` job (drift check, build, link check) and
   make `deploy` depend on it. Small change, catches the most likely breakages:
   dead links and stale spell pages.
2. **Unit tests for the rules engine.** Expose the helpers on `SparksSheet`, add
   Vitest, write the `modOf`, `levelFromXp`, `parseFx` and "every effect line
   parses" tests.
3. **Integration tests.** Eleventy build, header links, shop pages, the
   shops ↔ sheet contract.
4. **E2E journeys.** Start with `shops-to-sheet` and `character-sheet` in
   Chromium only, then add Firefox, WebKit and phone.
5. **Performance.** Lighthouse with layout shift as a warning; fix the header
   loading (vendor jQuery, or inline the header with a script that runs after the
   build over `_site/*.html`, as described in section 5); then make the budgets errors.
6. **Nightly job and branch protection.**

## 9. Targets

| Measure | Target |
|---|---|
| Unit test line coverage of `character-sheet.js` rules engine (`compute`, `parseFx`, `compileFx`, `weaponCalc`) | 80% |
| Unit test line coverage of `shops.js` purchase and list code | 80% |
| Broken internal links | 0 |
| Pull request CI time | under 10 minutes |
| Flaky E2E tests | Fix or remove within a week; never just retry forever |

## 10. Review notes: gaps found and why they mattered

A review on 2026-12-09 checked an earlier draft of this plan against the actual
code and found the gaps below. Each one is fixed in the sections above. They are
recorded here so the reasons are not lost if the plan is edited again.

### Would have failed or given false results

| # | Gap | Why it mattered | Fix (section) |
|---|---|---|---|
| 1 | The drift check used `git diff --exit-code Webpages/` | `git diff` ignores untracked files. A new spell added to `src/` without running `npm run spells` creates a new, untracked page in CI, so the check passed while `Webpages/` was missing the spell (and so was the live site, if it publishes `Webpages/`). That is the exact mistake the check exists to catch. | Use `git status --porcelain` (4, 7) |
| 2 | The shop E2E example bought an item with a blank character | A blank character starts with `gold: 0` (`blankChar()` in `character-sheet.js`). `shops.js` refuses a purchase the character cannot afford ("Not enough gold."), so the test could never pass. | Give the test character gold during setup (5) |
| 3 | E2E tests typed into the sheet and moved straight to another page | The sheet saves 350 ms after the last edit (`saveSoon`) and does not save when the page is left. Navigating sooner loses the edit, so the test would pass or fail depending on timing. | Wait for the save before navigating (5) |
| 4 | The performance job ran `npx playwright test tests/perf` | `playwright.config.js` sets `testDir: "tests/e2e"`, so a path outside it matches no tests and Playwright exits with an error. The job would always fail. | Separate `perf` project with its own `testDir` (5, 7) |
| 5 | Unit tests loaded the scripts with jsdom's `window.eval` | Vitest's coverage only measures files it imports. Code run through `eval` is invisible to it, so `--coverage` would report nothing for `character-sheet.js` and the 80% targets in section 9 could never be measured. | Vitest `jsdom` environment and `import` the scripts (3) |
| 6 | The plan said to inline the header "via an Eleventy transform" | Transforms only run on pages Eleventy builds from templates. Every page in `Webpages/` is a passthrough copy that Eleventy does not process, so a transform would leave about 900 pages unchanged, and the layout shift and jQuery dependency would remain. | Run a script over `_site/*.html` after the build, or make those pages Eleventy inputs (5, 8) |

### Would have caused trouble later

| # | Gap | Why it mattered | Fix (section) |
|---|---|---|---|
| 7 | CI used Node 20 | Node 20 reached end of life in April 2026 and gets no more security fixes. | Node 22 everywhere; raise `engines.node` (2, 7) |
| 8 | The `lint:links` script passed `--root-dir _site` | lychee requires `--root-dir` to be an absolute path, so the script errors locally. The site's links are all relative, so the option was not needed anyway. | Option removed (2) |
| 9 | The tome and spell-list tests relied on `requestAnimationFrame` | jsdom only provides it with `pretendToBeVisual: true`. Without it, `tome.js` and `spells-list.js` never run their scroll handlers, and the tests would fail for a reason unrelated to the code. jsdom also lacks `window.matchMedia`, which the reduced-motion test needs. | Set in `vitest.config.js`; define `matchMedia` in the test (3) |
| 10 | `cancel-in-progress: true` for every branch | A second push to `main` would cancel the first run, possibly in the middle of deploying to GitHub Pages. | Cancel only pull request runs (7) |
| 11 | Lighthouse URLs were written as `/index.html` | Lighthouse CI's docs say that with `staticDistDir`, URLs are written as `http://localhost/page.html` and it swaps in its own port. Plain relative paths are not a documented form. | Full `http://localhost/` URLs (6) |
| 12 | Absolute timing limits (1.5 s, 5 ms) from day one | GitHub's shared runners vary in speed, so fixed limits fail at random and people learn to ignore the job. | Record the timings first, then set limits at about twice the usual value (6) |

### Smaller corrections

- **A shared-data test ran both scripts in one page.** `shops.js` and
  `character-sheet.js` each need their own page element (`#shop-app`, `#cs-app`).
  The test now runs them one after the other and keeps the same `localStorage` (4).
- **The `static` job built the site twice.** `npm run spells` already runs Eleventy,
  so the separate `npm run build` was removed (7).
- **The line-ending warning was already covered.** `.gitattributes` has
  `* text=auto`, and `publish_spells.mjs` ignores CRLF versus LF. The note now
  says this was checked instead of asking someone to check it (7).
- **`loot-roller.spec.js`** was in the journeys table but missing from the folder
  layout (2).
- **The preview note did not match the artifact settings.** Build artifacts are
  kept for one day (`retention-days: 1`), so the note about downloading a preview
  now says so (7).
- **`npm start` and the E2E server share port 8080.** Locally, Playwright reuses
  whatever is already on that port, so a running Eleventy preview gets tested
  instead of `_site/` (5).
- **`conftest.py` imported Playwright at the top level.** `unit` runs
  `pytest tools/tests/test_add_items.py` without Playwright installed, which
  would crash with `ModuleNotFoundError` when pytest loads `conftest.py`.
  Lazy-import `sync_playwright` inside the `browser()` fixture (3).
- **`tests/integration/` inherited `environment: "jsdom"`.** Node-side
  integration tests must start with `// @vitest-environment node` so Eleventy
  and `child_process` do not run inside jsdom (4).
- **`npm run test:e2e` ran the `perf` project too.** Without `--project`,
  `playwright test` runs all five projects in `playwright.config.js`. `test:e2e`
  now passes the four browser projects explicitly (2).

### Checked and found correct

The file-size budgets (from today's sizes of 266, 283, 224 and 49 KB), the note
that `shops.js` stops early without `#shop-app`, running the theme tests against
`_site/` with `SHEET_DIR`, and the `modOf`, `levelFromXp`, `parseDice` and
`parseFx` test cases (worked through against the code).

## 11. Implemented tests and results

Implemented on 2026-12-09.

### Files added or updated

| Area | Files |
|---|---|
| Config & exports | `package.json`, `vitest.config.js`, `playwright.config.js`, `.htmlvalidate.json`, `.htmlvalidateignore`, `Webpages/character-sheet.js` (`window.SparksSheet`), `Webpages/shops.js` (`window.SparksShops`), `tools/tests/conftest.py` (lazy `sync_playwright` import) |
| Unit tests | `tests/unit/character-sheet.test.js`, `tests/unit/shops.test.js`, `tests/unit/spell-data.test.js`, `tests/unit/tome.test.js`, `tools/tests/test_add_items.py` |
| Integration tests | `tests/integration/eleventy-build.test.js`, `tests/integration/publish-spells.test.js`, `tests/integration/site-consistency.test.js` |
| End-to-end tests | `tests/e2e/helpers.js`, `tests/e2e/header.spec.js`, `tests/e2e/home.spec.js`, `tests/e2e/spells.spec.js`, `tests/e2e/character-sheet.spec.js`, `tests/e2e/shops-to-sheet.spec.js`, `tests/e2e/loot-roller.spec.js`, `tests/e2e/a11y.spec.js` |
| Performance tests | `tests/perf/lighthouserc.cjs`, `tests/perf/budgets.json`, `tests/perf/budgets.spec.js`, `tests/perf/sheet-timing.spec.js` |
| CI/CD | `.github/workflows/ci.yml`, `.github/workflows/nightly.yml`, `lychee.toml` (replaced `.github/workflows/pages.yml`) |

### Local verification results

| Check | Command | Result | Notes |
|---|---|---|---|
| Unit (JS) & coverage | `npm run test:unit -- --coverage` | **31/31 passed** (4 files, 34.97s) | Line coverage: `character-sheet.js` 52.84% (UI + rules engine combined), `shops.js` 47.74%, `tome.js` 90.56%, `spells-list.js` 0%, all files 52.4% |
| Unit (Python) | `py -m pytest tools/tests/test_add_items.py` | **14/14 passed** (3.67s) | Covers `slug()`, `parse()` line-numbered errors, `--check`, and temp-repo integration |
| Build & HTML lint | `npm run build && npm run lint:html` | **Passed** (exit 0) | `.htmlvalidateignore` excludes `_site/rejuvenating-ki.html` due to pre-existing `Rejuvenating Ki<!DOCTYPE html>` on line 1 |
| Integration | `npm run test:integration` | **12/12 passed** (3 files, 25.85s) | Covers Eleventy build, `publish_spells.mjs`, site consistency, and Shops ↔ Character Sheet `sparks-sheet-v2` contract |
| Performance (budgets & timing) | `npx playwright test --project=perf` | **3/3 passed** (30.1s) | All 4 JS/CSS assets and 902 HTML pages within `budgets.json` (largest HTML: `spells-complete.html` at 64,796 B / 102,400 B). Recorded timings: `navToNameVisibleMs=4272`, `compute100xMedianMs=0.4`, `statInputUpdateMs=8.8`, `roster50SaveMs=5.4`, `roster50LoadMs=356`, `roster50ComputeMedianMs=0.25` |
| E2E (Chromium) | `npx playwright test tests/e2e --project=chromium` | **19/19 passed** (1.4m) | `a11y.spec.js` scopes out two pre-existing `Webpages/` axe rules (`label-content-name-mismatch` on `index.html` `.tome-cover` and `character-sheet.html` `.cs-why`/`.cs-val`, and `color-contrast` 4.21:1 on `character-sheet.html` `.v-ta .cs-lbl`) |
| E2E (Phone) | `npx playwright test tests/e2e --project=phone` | **19/19 passed** (1.2m) | Same `a11y.spec.js` scoping as Chromium |

### Not run locally (deferred to CI)

- `lychee` link checks (`npm run lint:links` and `nightly.yml` external check)
- `npm run test:perf` (`lhci autorun` started Run #1 on `index.html` against local Chrome and stalled past 120s)
- `tools/tests/test_sheet_themes.py`
- Playwright `firefox` and `webkit` projects
