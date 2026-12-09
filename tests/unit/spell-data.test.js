import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const ROOT = process.cwd();
const VALID_RANKS = new Set(["Minor", "Adept", "Major", "Grand", "Divine"]);

beforeAll(async () => {
  await import("../../Webpages/character-sheet-data.js");
  await import("../../Webpages/shops-data.js");
});

describe("src/spells/*.md front matter", () => {
  const spellsDir = path.join(ROOT, "src", "spells");
  const files = fs
    .readdirSync(spellsDir)
    .filter((f) => f.endsWith(".md"))
    .sort();

  it("has spell markdown files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("every spell has name, valid rank, school, and unique names", () => {
    const seenNames = new Map();
    const errors = [];

    for (const file of files) {
      const raw = fs.readFileSync(path.join(spellsDir, file), "utf8");
      const { data } = matter(raw);

      if (!data.name || typeof data.name !== "string") {
        errors.push(`${file}: missing name`);
      } else {
        const key = data.name.trim().toLowerCase();
        if (seenNames.has(key)) {
          errors.push(`${file}: duplicate name "${data.name}" (already in ${seenNames.get(key)})`);
        } else {
          seenNames.set(key, file);
        }
      }

      if (!VALID_RANKS.has(data.rank)) {
        errors.push(`${file}: invalid rank "${data.rank}"`);
      }

      if (!data.school || typeof data.school !== "string") {
        errors.push(`${file}: missing school`);
      }
    }

    expect(errors).toEqual([]);
  });
});

describe("SPARKS_SHOPS item data", () => {
  it("every shop item has name and either a gp number or a price label", () => {
    const errors = [];
    for (const shop of window.SPARKS_SHOPS.shops) {
      for (const item of shop.items) {
        if (!item.name || typeof item.name !== "string") {
          errors.push(`${shop.id}: item missing name`);
          continue;
        }
        const hasGp = typeof item.gp === "number" && Number.isFinite(item.gp);
        const hasPrice = typeof item.price === "string" && item.price.trim().length > 0;
        if (!hasGp && !hasPrice) {
          errors.push(`${shop.id}/${item.name}: missing gp number and price label`);
        }
      }
    }
    expect(errors).toEqual([]);
  });
});

describe("SPARKS_DATA spells, maneuvers, and classes", () => {
  it("has valid spells and maneuvers and any class spell/maneuver lists resolve", () => {
    const D = window.SPARKS_DATA;
    expect(D.spells.length).toBeGreaterThan(0);
    expect(D.maneuvers.length).toBeGreaterThan(0);

    const spellNames = new Set(D.spells.map((s) => s[0].toLowerCase()));
    const maneuverNames = new Set(D.maneuvers.map((m) => m[0].toLowerCase()));
    const maneuverTiers = new Set(D.maneuverTiers.map((t) => t.name));

    for (const s of D.spells) {
      expect(VALID_RANKS.has(s[2])).toBe(true);
    }
    for (const m of D.maneuvers) {
      expect(maneuverTiers.has(m[1])).toBe(true);
    }

    const errors = [];
    for (const [clsName, cls] of Object.entries(D.classes)) {
      if (!["spell", "maneuver"].includes(cls.slotType)) {
        errors.push(`${clsName}: invalid slotType "${cls.slotType}"`);
      }
      if (Array.isArray(cls.spells)) {
        for (const sp of cls.spells) {
          const nm = String(Array.isArray(sp) ? sp[0] : sp).toLowerCase();
          if (!spellNames.has(nm)) errors.push(`${clsName}: unknown spell "${nm}"`);
        }
      }
      if (Array.isArray(cls.maneuvers)) {
        for (const mn of cls.maneuvers) {
          const nm = String(Array.isArray(mn) ? mn[0] : mn).toLowerCase();
          if (!maneuverNames.has(nm)) errors.push(`${clsName}: unknown maneuver "${nm}"`);
        }
      }
    }
    expect(errors).toEqual([]);
  });
});
