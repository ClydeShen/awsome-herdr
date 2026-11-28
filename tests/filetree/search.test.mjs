import test from "node:test";
import assert from "node:assert/strict";
import { baseOf, searchIndex, matchIds, hitPaths } from "../../mods/awsome-filetree/util.js";

// The filter as it was before the index was precomputed: the reference every result must equal.
function naive(all, q, showHidden, limit) {
  const matches = all.filter((rel) => rel.toLowerCase().includes(q) && (showHidden || !rel.split("/").some((s) => s.startsWith("."))));
  const named = matches.filter((rel) => baseOf(rel).toLowerCase().includes(q));
  return [...new Set([...named, ...matches])].slice(0, limit);
}

const all = [
  "README.md",
  "src",
  "src/App.tsx",
  "src/app.css",
  "src/lib/Utils.ts",
  "src/lib/utils.test.ts",
  "docs/Guide.md",
  "docs/guide-zh.md",
  "docs/images",
  "docs/images/Logo.PNG",
  ".github",
  ".github/workflows/CI.yml",
  "scripts/build.sh",
  "scripts/Build-All.ps1",
  "package.json",
  "Package-Lock.json",
  "src/app.css",
  "tests/filetree/Search.test.mjs",
  ".env.example",
  "APP-notes.txt",
  "src/lib/APPLY.ts",
  "x/y/z/deep-File.JS",
];
const queries = [
  "a",
  "app",
  "app.",
  "APP",
  "src",
  "src/",
  "lib/u",
  "utils",
  "u",
  "tsx",
  "guide",
  "guid",
  "zh",
  "build",
  "  build ",
  "xyz",
  "pack",
  "package",
  "e",
  "ci",
  ".env",
  "deep-file",
  "ts",
  "t",
];

test("searchIndex lowercases each path, its basename, and marks dotted paths", () => {
  const idx = searchIndex(["Src/App.TS", ".git/Config", "a/.b/c.md"]);
  assert.deepEqual(idx.lower, ["src/app.ts", ".git/config", "a/.b/c.md"]);
  assert.deepEqual(idx.lowerBase, ["app.ts", "config", "c.md"]);
  assert.deepEqual(idx.dotted, [false, true, true]);
  assert.equal(idx.all.length, 3);
});

test("matchIds plus hitPaths equal the naive filter for every query, both dotfile settings, and caps", () => {
  const idx = searchIndex(all);
  for (const showHidden of [true, false]) {
    for (const raw of queries) {
      const q = raw.trim().toLowerCase();
      if (!q) continue;
      for (const limit of [1, 5, 200]) {
        assert.deepEqual(
          hitPaths(idx, matchIds(idx, q, showHidden), limit),
          naive(all, q, showHidden, limit),
          `${JSON.stringify(raw)} hidden=${showHidden} limit=${limit}`,
        );
      }
    }
  }
});

test("narrowing from the previous query's ids gives the same result as a full scan", () => {
  const idx = searchIndex(all);
  for (const showHidden of [true, false]) {
    for (const start of ["a", "s", "ap", "t", "d"]) {
      let prev = matchIds(idx, start, showHidden);
      let q = start;
      for (const ext of ["p", "pp", "p.", "pp.c", "pp.cs", "pp.css"]) {
        q += ext;
        if (!q.startsWith(start)) continue;
        const narrowed = matchIds(idx, q, showHidden, prev);
        assert.deepEqual(hitPaths(idx, narrowed, 200), naive(all, q, showHidden, 200), `${q} hidden=${showHidden}`);
        assert.deepEqual(hitPaths(idx, narrowed, 200), hitPaths(idx, matchIds(idx, q, showHidden), 200), `${q} narrowed`);
        prev = narrowed;
      }
    }
  }
});

test("names come first, then the other matches, each in index order, also when narrowed", () => {
  const sample = ["b/ab.txt", "ab/x.txt", "a-b.txt", "zz/ab-c.md", "ab.md"];
  const idx = searchIndex(sample);
  const expected = ["b/ab.txt", "zz/ab-c.md", "ab.md", "ab/x.txt"];
  assert.deepEqual(hitPaths(idx, matchIds(idx, "ab", true), 10), expected);
  assert.deepEqual(hitPaths(idx, matchIds(idx, "ab", true, matchIds(idx, "a", true)), 10), expected);
});
