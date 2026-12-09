// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import matter from "gray-matter";

const ROOT = path.resolve(import.meta.dirname, "../..");
const ELEVENTY_CMD = path.join(ROOT, "node_modules/@11ty/eleventy/cmd.cjs");

const STATS = [
  ["range", "Range"],
  ["ap", "AP Cost"],
  ["casting_time", "Casting Time"],
  ["action_cost", "Action Cost"],
  ["rank", "Spell Rank"],
  ["school", "Class"],
  ["subtype", "Subtype"],
  ["requirements", "Requirements"],
  ["duration", "Duration"],
  ["concentration", "Concentration"],
];

const RANKS = ["Minor", "Adept", "Major", "Grand", "Divine"];

let outDir;
let spellFiles;
let spellMeta;
let headerHtml;

beforeAll(() => {
  outDir = fs.mkdtempSync(path.join(os.tmpdir(), "sparks-eleventy-"));
  execFileSync(process.execPath, [ELEVENTY_CMD, "--quiet", `--output=${outDir}`], {
    cwd: ROOT,
    stdio: "pipe",
  });

  const spellsDir = path.join(ROOT, "src", "spells");
  spellFiles = fs.readdirSync(spellsDir).filter((f) => f.endsWith(".md"));
  spellMeta = spellFiles.map((file) => {
    const raw = fs.readFileSync(path.join(spellsDir, file), "utf8");
    const { data } = matter(raw);
    return {
      file,
      htmlName: file.replace(/\.md$/, ".html"),
      data,
    };
  });
  headerHtml = fs.readFileSync(path.join(ROOT, "Webpages", "a-header.html"), "utf8");
}, 60000);

afterAll(() => {
  if (outDir && fs.existsSync(outDir)) {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}, 30000);

describe("Eleventy build", () => {
  it("builds one .html file at the top level for every src/spells/*.md", () => {
    const missing = spellMeta
      .map((s) => s.htmlName)
      .filter((htmlName) => !fs.existsSync(path.join(outDir, htmlName)));
    expect(missing).toEqual([]);
  });

  it("includes the full siteHeader and front-matter stats in STATS order on every spell page", () => {
    const errors = [];
    let checkedNoConcentration = false;

    for (const { htmlName, data } of spellMeta) {
      const html = fs.readFileSync(path.join(outDir, htmlName), "utf8");
      if (!html.includes(headerHtml)) {
        errors.push(`${htmlName}: missing siteHeader`);
      }

      const expectedLabels = STATS.filter(([key]) => typeof data[key] === "string").map(
        ([, label]) => label
      );
      const dtMatches = [...html.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => m[1]);
      if (JSON.stringify(dtMatches) !== JSON.stringify(expectedLabels)) {
        errors.push(
          `${htmlName}: stats mismatch, got [${dtMatches.join(", ")}], expected [${expectedLabels.join(", ")}]`
        );
      }

      if (typeof data.concentration !== "string") {
        checkedNoConcentration = true;
        if (html.includes("<dt>Concentration</dt>")) {
          errors.push(`${htmlName}: rendered Concentration stat when front matter omitted it`);
        }
      }
    }

    expect(errors).toEqual([]);
    expect(checkedNoConcentration).toBe(true);
  }, 30000);

  it("builds spells-complete.html with listed spells grouped by school and rank in Minor -> Divine order", () => {
    const listHtml = fs.readFileSync(path.join(outDir, "spells-complete.html"), "utf8");
    expect(listHtml).toContain(headerHtml);

    const listedSpells = spellMeta.filter((s) => !s.data.unlisted);
    const unlistedSpells = spellMeta.filter((s) => s.data.unlisted);

    for (const s of unlistedSpells) {
      expect(listHtml).not.toContain(`href="${s.htmlName}"`);
    }

    const schoolBlocks = [...listHtml.matchAll(/<details class="school-section"[^>]*>([\s\S]*?)<\/details>/g)];
    expect(schoolBlocks.length).toBeGreaterThan(0);

    const bySchoolAndRank = new Map();
    for (const [, block] of schoolBlocks) {
      const schoolMatch = block.match(/<h2 class="school-title">([^<]+)<\/h2>/);
      expect(schoolMatch).not.toBeNull();
      const schoolName = schoolMatch[1];

      const rankSections = [...block.matchAll(/<div class="rank-section">\s*<h3 class="rank-title">([^<]+)<\/h3>([\s\S]*?)<\/div>/g)];
      const rankTitles = rankSections.map((m) => m[1]);
      const rankIndices = rankTitles.map((r) => RANKS.indexOf(r));
      for (let i = 1; i < rankIndices.length; i++) {
        expect(rankIndices[i]).toBeGreaterThan(rankIndices[i - 1]);
      }

      const rankMap = new Map();
      for (const [, rankTitle, rankBody] of rankSections) {
        rankMap.set(rankTitle, rankBody);
      }
      bySchoolAndRank.set(schoolName, rankMap);
    }

    for (const s of listedSpells) {
      const rankBody = bySchoolAndRank.get(s.data.school)?.get(s.data.rank);
      expect(rankBody, `${s.htmlName} missing from ${s.data.school} / ${s.data.rank}`).toBeDefined();
      expect(rankBody).toContain(`href="${s.htmlName}"`);
    }
  });

  it("passes through Webpages/ files (excluding Eleventy-built pages and dot/underscore entries)", () => {
    const built = new Set(spellMeta.map((s) => s.htmlName));
    built.add("spells-complete.html");
    for (const f of fs.readdirSync(path.join(ROOT, "src", "static"))) {
      built.add(f);
    }

    const missing = [];
    for (const entry of fs.readdirSync(path.join(ROOT, "Webpages"), { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
      if (entry.isFile() && built.has(entry.name)) continue;
      if (!fs.existsSync(path.join(outDir, entry.name))) {
        missing.push(entry.name);
      }
    }
    expect(missing).toEqual([]);
  });
});
