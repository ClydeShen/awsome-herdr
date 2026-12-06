// Generates the herdr.dev gallery entries under gallery/ from mods/ and config/ (the single source of truth).
//   node scripts/gallery.mjs           write gallery/<entry>/{mods,layouts,themes,keys.json}
//   node scripts/gallery.mjs --check   exit 1 if a generated file is missing, stale or extra
// Only mods/, layouts/, themes/ and keys.json inside an entry are managed; RECIPE.md and preview.png are never touched.
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const SINGLE = ["awsome-changes", "awsome-filetree", "awsome-viewer", "awsome-menu", "awsome-sidebar", "awsome-tabs", "awsome-statusline"];
const ALL = [...SINGLE, "awsome-config"];

const git = process.platform === "win32" ? "git.exe" : "git";

const tracked = (dir) =>
  execFileSync(git, ["ls-files", "-z", dir], { cwd: ROOT, maxBuffer: 1 << 28 })
    .toString("utf8")
    .split("\0")
    .filter(Boolean);

function keysFor(merge, mods) {
  const out = {};
  const global = Object.fromEntries(
    Object.entries(merge.global ?? {}).filter(([, cmd]) => mods.some((m) => cmd === `mod.open:${m}` || cmd.startsWith(`${m}.`))),
  );
  if (Object.keys(global).length) out.global = global;
  for (const m of mods) if (merge[`mod:${m}`]) out[`mod:${m}`] = merge[`mod:${m}`];
  return Object.keys(out).length ? out : null;
}

const json = (v) => Buffer.from(`${JSON.stringify(v, null, 2)}\n`);

// entry name -> Map(path relative to gallery/<entry> -> bytes)
function expected() {
  const merge = JSON.parse(readFileSync(join(ROOT, "config", "keys.merge.json"), "utf8"));
  const entry = (mods, layout) => {
    const files = new Map();
    for (const m of [...mods, "awsome-icons"]) {
      for (const rel of tracked(`mods/${m}`)) files.set(rel, readFileSync(join(ROOT, rel)));
    }
    if (layout) {
      files.set("layouts/awsome.json", readFileSync(join(ROOT, "config", "layouts", "awsome.json")));
      for (const rel of tracked("config/themes/awsome-*.json")) files.set(rel.replace(/^config[/]/, ""), readFileSync(join(ROOT, rel)));
    }
    const keys = keysFor(merge, mods);
    if (keys) files.set("keys.json", json(keys));
    return files;
  };
  const entries = new Map(SINGLE.map((m) => [m, entry([m], false)]));
  entries.set("awsome", entry(ALL, true));
  const whole = entries.get("awsome");
  whole.set("keys.json", json(merge));
  return entries;
}

function actual(entryDir) {
  const found = new Set();
  const walk = (dir) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else found.add(relative(entryDir, p).split("\\").join("/"));
    }
  };
  for (const sub of ["mods", "layouts", "themes"]) if (existsSync(join(entryDir, sub))) walk(join(entryDir, sub));
  if (existsSync(join(entryDir, "keys.json"))) found.add("keys.json");
  return found;
}

function problems() {
  const out = [];
  for (const [name, files] of expected()) {
    const dir = join(ROOT, "gallery", name);
    const have = actual(dir);
    for (const [rel, bytes] of files) {
      if (!have.has(rel)) out.push(`missing: gallery/${name}/${rel}`);
      else if (!readFileSync(join(dir, rel)).equals(bytes)) out.push(`stale: gallery/${name}/${rel}`);
    }
    for (const rel of have) if (!files.has(rel)) out.push(`extra: gallery/${name}/${rel}`);
  }
  return out;
}

function build() {
  for (const [name, files] of expected()) {
    const dir = join(ROOT, "gallery", name);
    for (const rel of actual(dir)) if (!files.has(rel)) rmSync(join(dir, rel));
    for (const [rel, bytes] of files) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), bytes);
    }
    pruneEmpty(join(dir, "mods"));
    pruneEmpty(join(dir, "layouts"));
    pruneEmpty(join(dir, "themes"));
  }
}

function pruneEmpty(dir) {
  if (!existsSync(dir)) return;
  for (const d of readdirSync(dir, { withFileTypes: true })) if (d.isDirectory()) pruneEmpty(join(dir, d.name));
  if (!readdirSync(dir).length) rmSync(dir, { recursive: true });
}

if (process.argv.includes("--check")) {
  const found = problems();
  if (found.length) {
    console.error(`gallery: ${found.length} problem(s)\n${found.slice(0, 20).join("\n")}\nRun: npm run gallery`);
    process.exit(1);
  }
  console.log("gallery: up to date");
} else {
  build();
  console.log("gallery: written");
}
