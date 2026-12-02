import test from "node:test";
import assert from "node:assert/strict";
import { newRequests, REQUEST_GRACE_MS, withRequest } from "../../mods/awsome-sidebar/request-queue.js";

const START = 1_000_000;

test("a new request is returned once and its n is recorded", () => {
  const handled = {};
  const table = { "awsome-menu": { kind: "fold", group: "g1", folded: true, n: START + 10 } };
  assert.deepEqual(newRequests(table, handled, START), [table["awsome-menu"]]);
  assert.equal(handled["awsome-menu"], START + 10);
  assert.deepEqual(newRequests(table, handled, START), []);
});

test("a newer n from the same requester is returned again", () => {
  const handled = { "awsome-menu": START + 10 };
  const table = { "awsome-menu": { kind: "ungroup", group: "g1", n: START + 11 } };
  assert.equal(newRequests(table, handled, START).length, 1);
  assert.equal(handled["awsome-menu"], START + 11);
});

test("an entry older than this copy's start, less the grace, is not replayed", () => {
  const handled = {};
  const old = { "awsome-menu": { kind: "rename", group: "g1", n: START - REQUEST_GRACE_MS - 1 } };
  assert.deepEqual(newRequests(old, handled, START), []);
  assert.equal("awsome-menu" in handled, false);
});

test("an entry just inside the grace is handled", () => {
  const table = { "awsome-menu": { kind: "rename", group: "g1", n: START - REQUEST_GRACE_MS } };
  assert.equal(newRequests(table, {}, START).length, 1);
});

test("requesters are kept apart", () => {
  const handled = { "awsome-menu": START + 5 };
  const table = {
    "awsome-menu": { kind: "rename", group: "g1", n: START + 5 },
    "awsome-other": { kind: "rename", group: "g2", n: START + 1 },
  };
  const fresh = newRequests(table, handled, START);
  assert.deepEqual(
    fresh.map((r) => r.group),
    ["g2"],
  );
  assert.equal(handled["awsome-other"], START + 1);
});

test("a missing or non-numeric n is ignored, and a missing table is empty", () => {
  const handled = {};
  assert.deepEqual(newRequests({ a: { kind: "x" }, b: { kind: "x", n: "soon" } }, handled, START), []);
  assert.deepEqual(newRequests(null, handled, START), []);
  assert.deepEqual(handled, {});
});

test("withRequest increments n monotonically on same-ms repeat, preserves siblings, and handles null table", () => {
  const first = withRequest(null, "awsome-menu", { kind: "open" }, 5000);
  assert.deepEqual(first, { "awsome-menu": { kind: "open", n: 5000 } });

  const sameMs = withRequest({ ...first, other: { kind: "keep", n: 4000 } }, "awsome-menu", { kind: "close" }, 5000);
  assert.deepEqual(sameMs["awsome-menu"], { kind: "close", n: 5001 });
  assert.deepEqual(sameMs.other, { kind: "keep", n: 4000 });
});
