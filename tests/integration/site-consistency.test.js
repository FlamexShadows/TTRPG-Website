// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { JSDOM } from "jsdom";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SITE = path.join(ROOT, "_site");

function loadWindowScript(relPath, propName) {
  const code = fs.readFileSync(path.join(ROOT, relPath), "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox);
  return sandbox.window[propName];
}

function walkFiles(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, base));
    } else {
      out.push(path.relative(base, full).replace(/\\/g, "/"));
    }
  }
  return out;
}

const slug = (s) =>
  String(s)
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

describe("Site consistency (_site/)", () => {
  it("every link in a-header.html points to an existing page in _site/", () => {
    const header = fs.readFileSync(path.join(SITE, "a-header.html"), "utf8");
    const hrefs = [...header.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThan(0);

    const missing = [];
    for (const href of hrefs) {
      if (/^(https?:|mailto:|#)/.test(href)) continue;
      const target = href.split("#")[0].split("?")[0];
      if (!fs.existsSync(path.join(SITE, target))) {
        missing.push(href);
      }
    }
    expect(missing).toEqual([]);
  });

  it("every page with #header-placeholder either has the inline header or loads a-header.html", () => {
    const htmlFiles = walkFiles(SITE).filter((f) => f.endsWith(".html"));
    const broken = [];

    for (const rel of htmlFiles) {
      const html = fs.readFileSync(path.join(SITE, rel), "utf8");
      if (!/id=["']header-placeholder["']/.test(html)) continue;
      const hasInline = html.includes('id="main-header"');
      const hasLoader = /\.load\(["']a-header\.html["']/.test(html);
      if (!hasInline && !hasLoader) {
        broken.push(rel);
      }
    }
    expect(broken).toEqual([]);
  }, 30000);

  it("every shop item with a page in shops-data.js has that page and a resolving Shop: anchor", () => {
    const shopsData = loadWindowScript("Webpages/shops-data.js", "SPARKS_SHOPS");
    const errors = [];

    for (const shop of shopsData.shops) {
      for (const item of shop.items) {
        if (!item.page) continue;
        const pagePath = path.join(SITE, item.page);
        if (!fs.existsSync(pagePath)) {
          errors.push(`${item.name}: missing page ${item.page}`);
          continue;
        }
        const html = fs.readFileSync(pagePath, "utf8");
        const shopLinkMatch = html.match(/<b>Shop:<\/b>\s*<a\s+href="([^"]+)"/i);
        if (!shopLinkMatch) {
          errors.push(`${item.page}: missing Shop: link`);
          continue;
        }
        const [targetPage, anchor] = shopLinkMatch[1].split("#");
        if (!targetPage || !fs.existsSync(path.join(SITE, targetPage))) {
          errors.push(`${item.page}: Shop: target page "${targetPage}" does not exist`);
        }
        if (targetPage !== shop.page) {
          errors.push(`${item.page}: Shop: target page "${targetPage}" is not "${shop.page}"`);
        }
        const expectedAnchor = slug(item.name);
        if (anchor !== expectedAnchor) {
          errors.push(
            `${item.page}: Shop: anchor "#${anchor || ""}" does not match expected "#${expectedAnchor}"`
          );
        }
      }
    }
    expect(errors).toEqual([]);
  }, 30000);

  it("every spell in character-sheet-data.js has a built page in _site/", () => {
    const sheetData = loadWindowScript("Webpages/character-sheet-data.js", "SPARKS_DATA");
    const missing = [];

    for (const entry of sheetData.spells) {
      const page = entry[3];
      if (!page || !fs.existsSync(path.join(SITE, page))) {
        missing.push(`${entry[0]} -> ${page}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("has no case-insensitive filename collisions in _site/", () => {
    const files = walkFiles(SITE);
    const seen = new Map();
    const collisions = [];

    for (const f of files) {
      const lower = f.toLowerCase();
      if (seen.has(lower)) {
        collisions.push([seen.get(lower), f]);
      } else {
        seen.set(lower, f);
      }
    }
    expect(collisions).toEqual([]);
  });
});

describe("Shops <-> Character Sheet localStorage contract (sparks-sheet-v2)", () => {
  it("a purchase applied by shops.js is loaded by character-sheet.js with updated inventory and gold", async () => {
    const dom = new JSDOM(
      '<!DOCTYPE html><html><body><div id="shop-app" data-shop="general-store"></div></body></html>',
      { url: "http://localhost/" }
    );

    const prev = {
      window: globalThis.window,
      document: globalThis.document,
      localStorage: globalThis.localStorage,
      location: globalThis.location,
      history: globalThis.history,
      HTMLElement: globalThis.HTMLElement,
      Event: globalThis.Event,
      CustomEvent: globalThis.CustomEvent,
    };

    Object.assign(globalThis, {
      window: dom.window,
      document: dom.window.document,
      localStorage: dom.window.localStorage,
      location: dom.window.location,
      history: dom.window.history,
      HTMLElement: dom.window.HTMLElement,
      Event: dom.window.Event,
      CustomEvent: dom.window.CustomEvent,
    });

    try {
      vi.resetModules();
      // renderShop schedules focusHash after 60 ms and it reads the global location.
      // Run it now, while the jsdom globals are still installed, not after teardown.
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      await import("../../Webpages/shops-data.js");
      await import("../../Webpages/shops.js");
      vi.advanceTimersByTime(60);
      vi.useRealTimers();

      const generalStore = dom.window.SPARKS_SHOPS.shops.find((s) => s.id === "general-store");
      const abacus = generalStore.items.find((it) => it.name === "Abacus");
      expect(abacus).toBeDefined();
      expect(abacus.gp).toBe(3);

      const roster = {
        active: "c1",
        order: ["c1"],
        chars: {
          c1: {
            name: "Contract Tester",
            gold: 100,
            inventory: [],
            features: [],
            purchases: [],
          },
        },
      };

      dom.window.SparksShops.applyPurchase(roster.chars.c1, abacus, 1, abacus.gp);
      dom.window.localStorage.setItem("sparks-sheet-v2", JSON.stringify(roster));

      vi.resetModules();
      dom.window.document.body.innerHTML = '<div id="cs-app"></div>';
      await import("../../Webpages/character-sheet-data.js");
      await import("../../Webpages/shops-data.js");
      await import("../../Webpages/character-sheet.js");

      const char = dom.window.SparksSheet.char();
      expect(char.name).toBe("Contract Tester");
      expect(char.gold).toBe(97);
      expect(char.inventory.some((i) => i.name === "Abacus" && i.qty === 1)).toBe(true);
    } finally {
      vi.useRealTimers();
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      }
      dom.window.close();
    }
  }, 30000);
});
