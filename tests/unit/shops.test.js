import { describe, it, expect, beforeAll, vi } from "vitest";

let win, S;

beforeAll(async () => {
  localStorage.clear();
  document.body.innerHTML = "<div id='shop-app' data-shop='hub'></div>";
  await import("../../Webpages/shops-data.js");
  await import("../../Webpages/shops.js");
  win = window;
  S = window.SparksShops;
});

describe("slug", () => {
  it("normalizes apostrophes, punctuation, and leading/trailing dashes", () => {
    expect(S.slug("Alchemist's Fire Flask")).toBe("alchemists-fire-flask");
    expect(S.slug("Cloud’s Pet Shop")).toBe("clouds-pet-shop");
    expect(S.slug("  --Hello, World!--  ")).toBe("hello-world");
  });
});

describe("gp", () => {
  it("formats numbers with commas and GP, and returns empty string for null", () => {
    expect(S.gp(1000)).toBe("1,000 GP");
    expect(S.gp(0)).toBe("0 GP");
    expect(S.gp(null)).toBe("");
    expect(S.gp(undefined)).toBe("");
  });
});

describe("esc", () => {
  it("escapes HTML special characters and quotes", () => {
    expect(S.esc(`<script>alert("x" & 'y')</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;"
    );
    expect(S.esc(null)).toBe("");
  });
});

describe("kindOf", () => {
  it("classifies items from each shop into the expected kind", () => {
    const findItem = (shopId, pred) => {
      const shop = win.SPARKS_SHOPS.shops.find((s) => s.id === shopId);
      const item = shop.items.find(pred);
      expect(item).toBeDefined();
      return item;
    };

    const armor = findItem("general-smithing", (i) => i.section === "Armor");
    const shield = findItem("general-smithing", (i) => i.section === "Shields");
    const weapon = findItem("general-smithing", (i) => i.section !== "Armor" && i.section !== "Shields" && i.section !== "Smithing Gear");
    const magic = findItem("marionettes-market", () => true);
    const boon = findItem("church", (i) => /^blessing/i.test(i.name));
    const service = findItem("services", (i) => !/servant/i.test(i.name));
    const companion = findItem("clouds-pet-shop", (i) => !/feed|saddle|harness|carrier|whistle/i.test(i.name));
    const tool = findItem("general-store", (i) => i.name.toLowerCase() === "woodshop toolkit");
    const material = findItem("grand-elixirs", (i) => i.section === "Potion Ingredients");

    expect(S.kindOf(armor)).toBe("armor");
    expect(S.kindOf(shield)).toBe("shield");
    expect(S.kindOf(weapon)).toBe("weapon");
    expect(S.kindOf(magic)).toBe("magic");
    expect(S.kindOf(boon)).toBe("boon");
    expect(S.kindOf(service)).toBe("service");
    expect(S.kindOf(companion)).toBe("companion");
    expect(S.kindOf(tool)).toBe("tool");
    expect(S.kindOf(material)).toBe("material");
  });
});

describe("applyPurchase", () => {
  it("deducts gold rounded to cents, stacks inventory, handles boons/services, and clears example flag", () => {
    const char = { gold: 100, example: true, inventory: [], features: [], purchases: [] };

    const potion = win.SPARKS_SHOPS.shops
      .find((s) => s.id === "grand-elixirs")
      .items.find((i) => i.section !== "Potion Ingredients");
    expect(potion).toBeDefined();

    S.applyPurchase(char, potion, 2, 1.335);
    expect(char.gold).toBe(97.33);
    expect(char.example).toBe(false);
    expect(char.inventory).toHaveLength(1);
    expect(char.inventory[0].qty).toBe(2);

    // Buying the same item again stacks quantity
    S.applyPurchase(char, potion, 3, 1);
    expect(char.inventory).toHaveLength(1);
    expect(char.inventory[0].qty).toBe(5);

    // Church blessing becomes a feature once, not twice
    const blessing = win.SPARKS_SHOPS.shops
      .find((s) => s.id === "church")
      .items.find((i) => /^blessing/i.test(i.name));
    expect(blessing).toBeDefined();
    S.applyPurchase(char, blessing, 1, 10);
    S.applyPurchase(char, blessing, 1, 10);
    expect(char.features.filter((f) => f.name === blessing.name)).toHaveLength(1);

    // Service only adds purchase history
    const service = win.SPARKS_SHOPS.shops
      .find((s) => s.id === "services")
      .items.find((i) => !/servant/i.test(i.name));
    expect(service).toBeDefined();
    const invBefore = char.inventory.length;
    const featBefore = char.features.length;
    const purchBefore = char.purchases.length;
    S.applyPurchase(char, service, 1, 5);
    expect(char.inventory).toHaveLength(invBefore);
    expect(char.features).toHaveLength(featBefore);
    expect(char.purchases).toHaveLength(purchBefore + 1);
  });
});

describe("listTotals", () => {
  it("counts priced items in total and unpriced items as varies (priced by the GM)", async () => {
    let pricedKey, pricedGp, unpricedKey;
    for (const shop of win.SPARKS_SHOPS.shops) {
      shop.items.forEach((it, idx) => {
        const key = `${shop.id}:${S.slug(it.name)}:${idx}`;
        if (!pricedKey && it.gp != null) {
          pricedKey = key;
          pricedGp = it.gp;
        }
        if (!unpricedKey && it.gp == null) {
          unpricedKey = key;
        }
      });
    }
    expect(pricedKey).toBeDefined();
    expect(unpricedKey).toBeDefined();

    localStorage.setItem(
      "sparks-shop-list",
      JSON.stringify({ [pricedKey]: 2, [unpricedKey]: 1 })
    );
    vi.resetModules();
    document.body.innerHTML = "<div id='shop-app' data-shop='hub'></div>";
    await import("../../Webpages/shops-data.js");
    await import("../../Webpages/shops.js");

    const totals = window.SparksShops.listTotals();
    expect(totals.count).toBe(3);
    expect(totals.total).toBe(pricedGp * 2);
    expect(totals.varies).toBe(1);
  });
});
