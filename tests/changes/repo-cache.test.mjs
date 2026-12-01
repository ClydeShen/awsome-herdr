import test from "node:test";
import assert from "node:assert/strict";
import { createScanCache } from "../../mods/awsome-changes/git/repo-cache.js";

test("createScanCache returns fresh entries within TTL and minAt", () => {
  const cache = createScanCache({ max: 3, ttlMs: 1000 });
  cache.set("repo-a", { files: 2 }, 1000);
  assert.deepEqual(cache.getFresh("repo-a", 1500), { files: 2 });
  assert.equal(cache.getFresh("repo-a", 2500), null);
  assert.equal(cache.getFresh("repo-a", 1500, 1200), null);
  assert.deepEqual(cache.getFresh("repo-a", 1500, 1000), { files: 2 });
});

test("createScanCache evicts least recently used entry past max", () => {
  const cache = createScanCache({ max: 2, ttlMs: 5000 });
  cache.set("a", 1, 100);
  cache.set("b", 2, 100);
  assert.equal(cache.getFresh("a", 200), 1);
  cache.set("c", 3, 200);
  assert.equal(cache.size(), 2);
  assert.equal(cache.getFresh("b", 200), null);
  assert.equal(cache.getFresh("a", 200), 1);
  assert.equal(cache.getFresh("c", 200), 3);
});

test("createScanCache coalesce deduplicates concurrent work and cleans up", async () => {
  const cache = createScanCache();
  let calls = 0;
  const work = () => {
    calls++;
    return Promise.resolve({ ok: calls });
  };
  const [first, second] = await Promise.all([cache.coalesce("k", work), cache.coalesce("k", work)]);
  assert.equal(calls, 1);
  assert.deepEqual(first, { ok: 1 });
  assert.deepEqual(second, { ok: 1 });

  const third = await cache.coalesce("k", work);
  assert.equal(calls, 2);
  assert.deepEqual(third, { ok: 2 });
});

test("createScanCache coalesce cleans up on rejection and invalidate clears entries", async () => {
  const cache = createScanCache({ max: 4, ttlMs: 5000 });
  let attempt = 0;
  await assert.rejects(
    cache.coalesce("err", () => {
      attempt++;
      return Promise.reject(new Error("boom"));
    }),
    /boom/,
  );
  const recovered = await cache.coalesce("err", () => {
    attempt++;
    return "ok";
  });
  assert.equal(attempt, 2);
  assert.equal(recovered, "ok");

  cache.set("x", 1, 100);
  cache.set("y", 2, 100);
  cache.invalidate("x");
  assert.equal(cache.getFresh("x", 150), null);
  assert.equal(cache.getFresh("y", 150), 2);
  cache.invalidate();
  assert.equal(cache.size(), 0);
});
