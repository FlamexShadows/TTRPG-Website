// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const MARK = "<!-- Built from src/ by npm run spells. Edit src/, not this file. -->";

let tempRepo;

function setupTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sparks-publish-"));

  // Copy tools/publish_spells.mjs, src/, and Webpages/a-header.html + _site built pages
  fs.mkdirSync(path.join(dir, "tools"), { recursive: true });
  fs.copyFileSync(
    path.join(ROOT, "tools", "publish_spells.mjs"),
    path.join(dir, "tools", "publish_spells.mjs")
  );

  fs.cpSync(path.join(ROOT, "src"), path.join(dir, "src"), { recursive: true });

  fs.mkdirSync(path.join(dir, "Webpages"), { recursive: true });
  fs.copyFileSync(
    path.join(ROOT, "Webpages", "a-header.html"),
    path.join(dir, "Webpages", "a-header.html")
  );
  // Hand-written page without the Built from src/ marker
  fs.writeFileSync(
    path.join(dir, "Webpages", "hand-written.html"),
    "<!DOCTYPE html><html><head><title>Hand Written</title></head><body>Custom</body></html>"
  );

  // Copy built spell pages + spells-complete.html from _site/
  const spellHtmlNames = fs
    .readdirSync(path.join(dir, "src", "spells"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.replace(/\.md$/, ".html"));
  fs.mkdirSync(path.join(dir, "_site"), { recursive: true });
  for (const name of [...spellHtmlNames, "spells-complete.html"]) {
    fs.copyFileSync(path.join(ROOT, "_site", name), path.join(dir, "_site", name));
  }

  return dir;
}

beforeEach(() => {
  tempRepo = setupTempRepo();
}, 30000);

afterEach(() => {
  if (tempRepo && fs.existsSync(tempRepo)) {
    fs.rmSync(tempRepo, { recursive: true, force: true });
  }
});

describe("tools/publish_spells.mjs", () => {
  it("copies built pages with the Built from src/ marker and jQuery header loader", () => {
    execFileSync(process.execPath, [path.join(tempRepo, "tools", "publish_spells.mjs")], {
      cwd: tempRepo,
      stdio: "pipe",
    });

    const header = fs.readFileSync(path.join(tempRepo, "Webpages", "a-header.html"), "utf8");
    for (const name of ["fireball.html", "spells-complete.html"]) {
      const html = fs.readFileSync(path.join(tempRepo, "Webpages", name), "utf8");
      expect(html.startsWith(`<!DOCTYPE html>\n${MARK}`)).toBe(true);
      expect(html).toContain('jquery.min.js');
      expect(html).toContain('$("#header-placeholder").load("a-header.html")');
      expect(html).not.toContain(header);
    }
  }, 30000);

  it("deletes copied spell pages removed from src/ without deleting hand-written pages", () => {
    const script = path.join(tempRepo, "tools", "publish_spells.mjs");
    execFileSync(process.execPath, [script], { cwd: tempRepo, stdio: "pipe" });

    const targetSpellPage = path.join(tempRepo, "Webpages", "zap.html");
    const handWrittenPage = path.join(tempRepo, "Webpages", "hand-written.html");
    expect(fs.existsSync(targetSpellPage)).toBe(true);
    expect(fs.existsSync(handWrittenPage)).toBe(true);

    // Remove zap.md from src/spells/ and re-run publish_spells.mjs
    fs.rmSync(path.join(tempRepo, "src", "spells", "zap.md"));
    execFileSync(process.execPath, [script], { cwd: tempRepo, stdio: "pipe" });

    expect(fs.existsSync(targetSpellPage)).toBe(false);
    expect(fs.existsSync(handWrittenPage)).toBe(true);
  }, 30000);
});
