// Post-build checks: JSON-LD parses, canonical and og:url keep the base path, installers and llms.txt are served.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const errors = [];

for (const f of ["get.sh", "get.ps1", "llms.txt", "og.png", "404.html"]) {
  if (!existsSync(join(dist, f))) errors.push(`missing dist/${f}`);
}

const htmlFiles = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? htmlFiles(p) : p.endsWith(".html") ? [p] : [];
  });

let pages = 0;
for (const file of htmlFiles(dist)) {
  const html = readFileSync(file, "utf8");
  const rel = file.slice(dist.length + 1);
  pages++;
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(m[1]);
    } catch (e) {
      errors.push(`${rel}: invalid JSON-LD (${e.message})`);
    }
  }
  if (rel === "404.html") continue;
  for (const re of [/<link rel="canonical" href="([^"]*)"/, /<meta property="og:url" content="([^"]*)"/]) {
    const m = html.match(re);
    if (m && !m[1].includes("/awsome-herdr/")) errors.push(`${rel}: ${m[1]} lacks /awsome-herdr/`);
  }
  if (!/<link rel="canonical"/.test(html)) errors.push(`${rel}: no canonical link`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`check-dist: ${pages} pages ok`);
