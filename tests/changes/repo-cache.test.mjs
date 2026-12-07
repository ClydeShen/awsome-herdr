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

test("createScanCache replaces expired inFlight promises and ignores late settlement", async () => {
  const cache = createScanCache({ max: 4, ttlMs: 5000, inFlightTtlMs: 1000 });
  let resolveStale;
  const staleWork = new Promise((resolve) => {
    resolveStale = resolve;
  });
  const stale = cache.coalesce("k", () => staleWork, 1000);
  assert.equal(
    cache.coalesce("k", () => Promise.resolve("should-not-run"), 1500),
    stale,
  );

  let resolveFresh;
  const freshWork = new Promise((resolve) => {
    resolveFresh = resolve;
  });
  const fresh = cache.coalesce("k", () => freshWork, 2500);
  assert.notEqual(fresh, stale);

  resolveStale("old");
  await stale;
  assert.equal(
    cache.coalesce("k", () => Promise.resolve("should-not-run"), 2600),
    fresh,
  );

  resolveFresh("new");
  assert.equal(await fresh, "new");
});

test("createScanCache invalidate clears inFlight promises", async () => {
  const cache = createScanCache({ max: 4, ttlMs: 5000, inFlightTtlMs: 10000 });
  const stuck = cache.coalesce("k", () => new Promise(() => {}), 1000);
  cache.invalidate("k");
  const recovered = await cache.coalesce("k", () => Promise.resolve("ok"), 1100);
  assert.notEqual(recovered, stuck);
  assert.equal(recovered, "ok");

  cache.coalesce("k2", () => new Promise(() => {}), 1000);
  cache.invalidate();
  assert.equal(await cache.coalesce("k2", () => Promise.resolve("ok2"), 1100), "ok2");
});
