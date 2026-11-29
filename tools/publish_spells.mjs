// Copies the built spell pages into Webpages/, the folder Live Server shows and GitHub Pages publishes.
// Run it with "npm run spells" after editing anything in src/. It builds first, then copies.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => path.join(ROOT, ...p);
const SITE = at("_site");
const PAGES = at("Webpages");
const MARK = "<!-- Built from src/ by npm run spells. Edit src/, not this file. -->";

// Copied pages load the shared header like every other page here, so a menu change reaches them without a rebuild.
const LOADER = `    <script src="https://ajax.googleapis.com/ajax/libs/jquery/3.7.1/jquery.min.js"></script>
    <script>
        $(function(){
            $("#header-placeholder").load("a-header.html");
        });
    </script>
</head>`;

const header = fs.readFileSync(at("Webpages", "a-header.html"), "utf8");
const spells = fs.readdirSync(at("src", "spells")).filter((f) => f.endsWith(".md")).map((f) => f.replace(/\.md$/, ".html"));
const built = [...spells, "spells-complete.html"];

// Read and check every page before writing any of them.
const pages = built.map((name) => {
  const html = fs.readFileSync(path.join(SITE, name), "utf8");
  if (html.split(header).length !== 2) throw new Error(`${name}: the shared header was not found in the built page. Nothing was copied.`);
  return [name, html.replace(header, "").replace("</head>", () => LOADER).replace("<!DOCTYPE html>", `<!DOCTYPE html>\n${MARK}`)];
});

let changed = 0;
const write = (name, text) => {
  const file = path.join(PAGES, name);
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") === text.replace(/\r\n/g, "\n")) return;
  fs.writeFileSync(file, text);
  changed++;
};
pages.forEach(([name, text]) => write(name, text));
for (const name of fs.readdirSync(at("src", "static"))) write(name, fs.readFileSync(at("src", "static", name), "utf8"));

// A spell removed or renamed in src/ takes its copied page with it.
const keep = new Set(built);
const gone = fs.readdirSync(PAGES).filter((f) => f.endsWith(".html") && !keep.has(f) && fs.readFileSync(path.join(PAGES, f), "utf8").slice(0, 200).includes(MARK));
gone.forEach((f) => fs.rmSync(path.join(PAGES, f)));

console.log(`Spell pages: ${changed} updated, ${pages.length} in total.${gone.length ? ` Removed ${gone.join(", ")}.` : ""}`);
