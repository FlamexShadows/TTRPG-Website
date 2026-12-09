import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";

let win, S;

beforeAll(async () => {
  localStorage.clear();
  document.body.innerHTML = "<div id='cs-app'></div>";
  await import("../../Webpages/character-sheet-data.js");
  await import("../../Webpages/shops-data.js");
  await import("../../Webpages/character-sheet.js");
  win = window;
  S = window.SparksSheet;
}, 30000);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("modOf", () => {
  it.each([
    [8, 0],
    [10, 1],
    [9, 0],
    [7, -1],
    [0, -4],
    [-5, -4],
    [30, 11],
  ])("score %i gives modifier %i", (score, mod) => {
    expect(S.modOf(score)).toBe(mod);
  });
});

describe("levelFromXp", () => {
  it("follows the SPARKS_DATA.levels table", () => {
    for (const row of win.SPARKS_DATA.levels) {
      expect(S.levelFromXp(row.xp)).toBe(row.level);
    }
  });

  it("handles boundary and very large XP values", () => {
    expect(S.levelFromXp(0)).toBe(1);
    expect(S.levelFromXp(499)).toBe(1);
    expect(S.levelFromXp(500)).toBe(2);
    expect(S.levelFromXp(1000)).toBe(3);
    const maxLevel = win.SPARKS_DATA.levels[win.SPARKS_DATA.levels.length - 1].level;
    expect(S.levelFromXp(99999999)).toBe(maxLevel);
  });
});

describe("parseDice and rollDice", () => {
  it("parses dice expressions and flat numbers", () => {
    expect(S.parseDice("2d6")).toEqual({ count: 2, sides: 6 });
    expect(S.parseDice("d20")).toEqual({ count: 1, sides: 20 });
    expect(S.parseDice("5")).toEqual({ count: 0, sides: 0, flat: 5 });
    expect(S.parseDice("")).toEqual({ count: 0, sides: 0, flat: 0 });
  });

  it("rolls dice within bounds and supports mult", () => {
    const res = S.rollDice("2d6", 2);
    expect(res.count).toBe(4);
    expect(res.sides).toBe(6);
    expect(res.dice).toHaveLength(4);
    for (const d of res.dice) {
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(6);
    }
  });

  it("returns exact sums when Math.random is stubbed", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5); // floor(0.5 * 6) + 1 = 4
    const res = S.rollDice("3d6");
    expect(res.dice).toEqual([4, 4, 4]);
    expect(res.sum).toBe(12);

    const flat = S.rollDice("7");
    expect(flat.dice).toEqual([]);
    expect(flat.sum).toBe(7);
  });
});

describe("compileFx", () => {
  const ctx = {
    lv: 5,
    cl: 4,
    pa: 10,
    ma: 6,
    walk: 8,
    mod: (k) => ({ str: 3, fin: 1, fort: 2, int: 0, wits: 1, cha: -1, mem: 0 }[k] || 0),
    score: (k) => ({ str: 14, fin: 10 }[k] || 8),
  };

  it("evaluates level, modifier, and math functions", () => {
    expect(S.compileFx("half your level")(ctx)).toBe(2);
    expect(S.compileFx("strength modifier + 2")(ctx)).toBe(5);
    expect(S.compileFx("max(1, floor(lv / 3))")(ctx)).toBe(1);
    expect(S.compileFx("max(1, floor(lv / 3))")({ ...ctx, lv: 7 })).toBe(2);
    expect(S.compileFx("min(10, ceil(cl / 3) + pa)")(ctx)).toBe(10);
    expect(S.compileFx("-2 + strength score")(ctx)).toBe(12);
    expect(S.compileFx("10 / 0")(ctx)).toBe(0);
  });

  it("throws descriptive errors on invalid expressions", () => {
    expect(() => S.compileFx("unicorn + 1")).toThrow(/does not know/);
    expect(() => S.compileFx("max(1, 2")).toThrow(/missing a \)/);
    expect(() => S.compileFx("(1 + 2")).toThrow(/missing a \)/);
    expect(() => S.compileFx("1 +")).toThrow(/ends too early/);
  });
});

describe("parseFx", () => {
  it("parses standard stat/pool bonuses, choices, notes, conditions, and immunities", () => {
    const stam = S.parseFx("Stamina +20");
    expect(stam.err).toBeUndefined();
    expect(stam.op).toBe("+");
    expect(stam.keys).toContain("stamina");
    expect(stam.expr({ lv: 1 })).toBe(20);

    const resist = S.parseFx("Resist {Fire|Cold} +10");
    expect(resist.err).toBeUndefined();
    expect(resist.choice).toHaveLength(2);
    expect(resist.choice.map((c) => c.label)).toEqual(["Fire", "Cold"]);

    const note = S.parseFx("Note: You can see in magical darkness.");
    expect(note.err).toBeUndefined();
    expect(note.info).toBe("You can see in magical darkness.");

    const cond = S.parseFx("Speed +2 when flanking");
    expect(cond.err).toBeUndefined();
    expect(cond.when).toBe("flanking");
    expect(cond.keys).toContain("speed");

    const imm = S.parseFx("Immune to Fire");
    expect(imm.list).toBe("immune");
    expect(imm.what).toBe("Fire");

    const bad = S.parseFx("not a valid effect line");
    expect(bad.err).toBeTruthy();
  });
});

describe("compute", () => {
  it("computes the example character and responds to armor and condition changes", () => {
    const c = S.char();
    expect(c.name).toBe("Brannoc Ashvale");

    const base = S.compute();
    expect(base.level).toBe(5);
    expect(base.stat.str.total).toBeGreaterThanOrEqual(14);
    expect(base.hp.total).toBeGreaterThan(0);
    expect(base.ac.total).toBeGreaterThan(10);

    const origArmor = c.armor;
    const origConds = [...c.conditions];

    try {
      // Removing armor changes AC
      c.armor = "";
      const unarmored = S.compute();
      expect(unarmored.ac.total).not.toBe(base.ac.total);

      // Adding Cursed applies -1 to skills and weapon attacks
      c.armor = origArmor;
      c.conditions = ["Cursed"];
      const cursed = S.compute();
      expect(cursed.skill.Overpower.total).toBe(base.skill.Overpower.total - 1);
      expect(cursed.weapon[0].atk.total).toBe(base.weapon[0].atk.total - 1);
    } finally {
      c.armor = origArmor;
      c.conditions = origConds;
    }
  });
});

describe("upgradeChar and migrateOld", () => {
  it("fills missing fields on old saves without losing existing data", () => {
    const old = {
      name: "Old Hero",
      gold: 50,
      stats: { str: { base: 14 } },
      weapons: [{ item: "Dagger" }],
    };
    const up = S.upgradeChar(old);
    expect(up.name).toBe("Old Hero");
    expect(up.gold).toBe(50);
    expect(up.stats.str.base).toBe(14);
    expect(up.stats.fin.base).toBe(8);
    expect(up.classes).toHaveLength(2);
    expect(Array.isArray(up.inventory)).toBe(true);
    expect(up.weapons[0].inHand).toBe(true);
  });

  it("migrates legacy sheet objects", () => {
    const legacy = {
      charName: "Legacy",
      charRace: "Orc",
      charXP: "500",
      charGold: "75",
      charClass1: "Warrior",
      charClass1Level: "2",
      featuresText: "Tough",
      charNotes: "Old notes",
    };
    const m = S.migrateOld(legacy);
    expect(m.name).toBe("Legacy");
    expect(m.race).toBe("Orc");
    expect(m.xp).toBe(500);
    expect(m.gold).toBe(75);
    expect(m.classes[0]).toEqual({ name: "Warrior", level: 2, sub: "" });
    expect(m.features.some((f) => f.text === "Tough")).toBe(true);
    expect(m.notes.notes).toBe("Old notes");
  });
});

describe("shop effect lines", () => {
  it("every item effect line in SPARKS_SHOPS parses", () => {
    const bad = [];
    for (const shop of win.SPARKS_SHOPS.shops) {
      for (const item of shop.items) {
        for (const line of item.effects || []) {
          const r = S.parseFx(line);
          if (r.err) bad.push(`${item.name}: "${line}" ${r.err}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
