import test from "node:test";
import assert from "node:assert/strict";
import { createLru, fileCacheKey } from "../../mods/awsome-viewer/files/cache.js";

test("fileCacheKey separates local and remote files", () => {
  assert.equal(fileCacheKey({ path: "/a/b.js", on: null }), "\0/a/b.js");
  assert.notEqual(fileCacheKey({ path: "/a/b.js", on: null }), fileCacheKey({ path: "/a/b.js", on: "ssh-box" }));
});

test("createLru promotes on get and evicts oldest past limit", () => {
  const lru = createLru(2);
  lru.set("a", 1);
  lru.set("b", 2);
  assert.equal(lru.get("a"), 1);
  lru.set("c", 3);
  assert.equal(lru.size(), 2);
  assert.equal(lru.get("b"), null);
  assert.equal(lru.get("a"), 1);
  assert.equal(lru.get("c"), 3);
  lru.delete("a");
  assert.equal(lru.get("a"), null);
  assert.equal(lru.size(), 1);
});
