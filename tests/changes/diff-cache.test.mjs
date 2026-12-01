import test from "node:test";
import assert from "node:assert/strict";
import { createLru, diffCacheKey, diffFingerprint } from "../../mods/awsome-changes/git/diff-cache.js";

test("diffCacheKey separates scope, full-file mode, commit ref, and machine", () => {
  const base = { root: "/repo", on: null, path: "a.js", scope: "unstaged", commit: null, full: false };
  assert.notEqual(diffCacheKey(base), diffCacheKey({ ...base, scope: "staged" }));
  assert.notEqual(diffCacheKey(base), diffCacheKey({ ...base, full: true }));
  assert.notEqual(diffCacheKey(base), diffCacheKey({ ...base, on: "ssh-box" }));
  assert.notEqual(diffCacheKey({ ...base, scope: "commit", commit: { hash: "111" } }), diffCacheKey({ ...base, scope: "commit", commit: { hash: "222" } }));
});

test("diffFingerprint detects identical vs changed diff content", () => {
  const a = { lines: ["@@ -1 +1 @@", "-old", "+new"] };
  const b = { lines: ["@@ -1 +1 @@", "-old", "+new"] };
  const c = { lines: ["@@ -1 +1 @@", "-old", "+newer"] };
  assert.equal(diffFingerprint(a), diffFingerprint(b));
  assert.notEqual(diffFingerprint(a), diffFingerprint(c));
});

test("createLru promotes on get and evicts oldest past limit", () => {
  const lru = createLru(2);
  lru.set("k1", 1);
  lru.set("k2", 2);
  assert.equal(lru.get("k1"), 1);
  lru.set("k3", 3);
  assert.equal(lru.size(), 2);
  assert.equal(lru.get("k2"), null);
});
