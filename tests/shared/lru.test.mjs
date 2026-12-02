import test from "node:test";
import assert from "node:assert/strict";
import { createLru } from "../../mods/awsome-viewer/lru.js";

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
