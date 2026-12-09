import { test, expect } from "@playwright/test";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

test.describe("Character sheet performance timings", () => {
  test("measures load, compute(100x), stat input latency, and 50-char roster", async ({ page }, testInfo) => {
    // 1. Navigation to #cs-name visible
    const navStart = Date.now();
    await page.goto("character-sheet.html", { waitUntil: "domcontentloaded" });
    await page.locator("#cs-name").waitFor({ state: "visible" });
    const navToNameVisibleMs = Date.now() - navStart;

    // 2. SparksSheet.compute() 100x median on a level 20 character with full gear
    const computeStats = await page.evaluate(() => {
      const S = window.SparksSheet;
      const D = window.SPARKS_DATA;
      const c = S.char();
      const lvl20 = (D.levels || []).find((l) => l.level === 20);
      c.xp = lvl20 ? lvl20.xp : 100000;
      c.classes = [
        { name: "Warrior", level: 12, sub: "Twin Blades" },
        { name: "Mage", level: 8, sub: "" },
      ];
      c.armor = "Plate";
      c.shield = "Tower Shield";
      c.items = {
        Head: { name: "Helm of Valor", power: "Major", notes: "Fortitude +2" },
        Body: { name: "Runed Cuirass", power: "Major", notes: "Physical Armor +5" },
        Hands: { name: "Gauntlets of Might", power: "Adept", notes: "Strength +2" },
        Waist: { name: "Belt of the Ox", power: "Faint", notes: "+5 kg carrying capacity" },
        Feet: { name: "Boots of Speed", power: "Adept", notes: "Speed +2" },
        Neck: { name: "Amulet of Health", power: "Major", notes: "Health +20" },
        Ring1: { name: "Ring of Protection", power: "Adept", notes: "Magical Armor +3" },
        Ring2: { name: "Ring of Focus", power: "Adept", notes: "Mana +15" },
      };
      c.inventory = Array.from({ length: 20 }, (_, i) => ({
        name: `Gear Item ${i + 1}`,
        qty: 1,
        kg: 1.5,
        where: "Pack",
        notes: "",
      }));

      // Synchronize the rendered sheet and verify multiclass resolution before sampling
      S.update(true);
      const warmup = S.compute();
      return {
        level: warmup.level,
        cls: (warmup.cls || []).map((k) => ({ name: k.name, level: k.level })),
      };
    });
    expect(computeStats.level).toBe(20);
    expect(computeStats.cls).toEqual([
      { name: "Warrior", level: 12 },
      { name: "Mage", level: 8 },
    ]);

    const samples = await page.evaluate(() => {
      const S = window.SparksSheet;
      const out = [];
      for (let i = 0; i < 100; i++) {
        const t0 = performance.now();
        S.compute();
        out.push(performance.now() - t0);
      }
      return out;
    });
    const compute100xMedianMs = Number(median(samples).toFixed(3));

    // 3. Stat input update latency (typing in #st-str-base updates statMod.str)
    const strInput = page.locator("#st-str-base");
    const strMod = page.locator('[data-out="statMod.str"]');
    await strInput.waitFor({ state: "visible" });
    const prevMod = (await strMod.textContent())?.trim();

    const inputLatencyMs = await page.evaluate(() => {
      const input = document.getElementById("st-str-base");
      const modEl = document.querySelector('[data-out="statMod.str"]');
      const before = modEl ? modEl.textContent.trim() : "";
      const t0 = performance.now();
      input.value = "20";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const after = modEl ? modEl.textContent.trim() : "";
      return {
        elapsedMs: Number((performance.now() - t0).toFixed(3)),
        before,
        after,
      };
    });
    expect(inputLatencyMs.after).not.toBe(prevMod);

    // 4. 50-character roster load and save
    const rosterSaveMs = await page.evaluate(() => {
      const S = window.SparksSheet;
      const baseChar = JSON.parse(JSON.stringify(S.char()));
      const chars = {};
      const order = [];
      for (let i = 0; i < 50; i++) {
        const id = `perf-char-${i}`;
        const copy = JSON.parse(JSON.stringify(baseChar));
        copy.id = id;
        copy.name = `Perf Character ${i + 1}`;
        copy.example = false;
        chars[id] = copy;
        order.push(id);
      }
      const r = S.roster();
      r.active = order[0];
      r.order = order;
      r.chars = chars;
      const t0 = performance.now();
      localStorage.setItem("sparks-sheet-v2", JSON.stringify(r));
      return Number((performance.now() - t0).toFixed(3));
    });

    const reloadStart = Date.now();
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("#cs-name").waitFor({ state: "visible" });
    const roster50LoadMs = Date.now() - reloadStart;

    const roster50Check = await page.evaluate(() => {
      const S = window.SparksSheet;
      const count = S.roster().order.length;
      const samples = [];
      for (let i = 0; i < 100; i++) {
        const t0 = performance.now();
        S.compute();
        samples.push(performance.now() - t0);
      }
      return { count, samples };
    });
    expect(roster50Check.count).toBe(50);
    const roster50ComputeMedianMs = Number(median(roster50Check.samples).toFixed(3));

    // Record timings without hard-failing on runner variance (Section 6)
    const timings = {
      navToNameVisibleMs,
      compute100xMedianMs,
      statInputUpdateMs: inputLatencyMs.elapsedMs,
      roster50SaveMs: rosterSaveMs,
      roster50LoadMs,
      roster50ComputeMedianMs,
      targetsReference: {
        navToNameVisibleMs: "< 1500",
        compute100xMedianMs: "< 5",
        statInputUpdateMs: "< 50",
      },
    };
    console.log("[perf/sheet-timing]", JSON.stringify(timings));
    await testInfo.attach("sheet-timings", {
      body: JSON.stringify(timings, null, 2),
      contentType: "application/json",
    });

    // Generous ceilings (several times the reference targets) so a real regression fails
    // while ordinary shared-runner variance does not. Tighten once CI history exists.
    expect(navToNameVisibleMs, "load: navigation to #cs-name visible").toBeLessThan(10000);
    expect(compute100xMedianMs, "compute() median over 100 runs").toBeLessThan(25);
    expect(roster50ComputeMedianMs, "compute() median with a 50-character roster").toBeLessThan(25);
  });
});
