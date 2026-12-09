import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";

const ROOT = process.cwd();
const SITE_DIR = path.join(ROOT, "_site");
const BUDGETS_PATH = path.join(ROOT, "tests", "perf", "budgets.json");

function walkHtmlFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkHtmlFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      results.push(full);
    }
  }
  return results;
}

test.describe("Site uncompressed size budgets", () => {
  const budgets = JSON.parse(fs.readFileSync(BUDGETS_PATH, "utf8"));

  test("core JS and CSS assets stay within budgets.json", () => {
    expect(fs.existsSync(SITE_DIR)).toBe(true);
    for (const [relPath, maxBytes] of Object.entries(budgets.files)) {
      const fullPath = path.join(SITE_DIR, relPath);
      expect(fs.existsSync(fullPath), `Missing built asset: ${relPath}`).toBe(true);
      const { size } = fs.statSync(fullPath);
      expect(size, `${relPath} is ${size} bytes (budget ${maxBytes} bytes)`).toBeGreaterThan(0);
      expect(size, `${relPath} exceeded budget: ${size} > ${maxBytes}`).toBeLessThanOrEqual(maxBytes);
    }
  });

  test("every built HTML page stays within maxHtmlPageBytes", () => {
    expect(fs.existsSync(SITE_DIR)).toBe(true);
    const htmlFiles = walkHtmlFiles(SITE_DIR);
    expect(htmlFiles.length).toBeGreaterThan(0);

    const oversized = [];
    let maxSeen = { file: "", size: 0 };
    for (const filePath of htmlFiles) {
      const { size } = fs.statSync(filePath);
      const rel = path.relative(SITE_DIR, filePath);
      if (size > maxSeen.size) maxSeen = { file: rel, size };
      if (size > budgets.maxHtmlPageBytes) {
        oversized.push(`${rel}: ${size} > ${budgets.maxHtmlPageBytes}`);
      }
    }

    console.log(
      `[budgets] Checked ${htmlFiles.length} HTML pages; largest: ${maxSeen.file} (${maxSeen.size} / ${budgets.maxHtmlPageBytes} bytes)`
    );
    expect(oversized).toEqual([]);
  });
});
