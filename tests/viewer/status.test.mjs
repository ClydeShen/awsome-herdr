import test from "node:test";
import assert from "node:assert/strict";
import { flushStatus, planStatusWrite } from "../../mods/awsome-viewer/files/status.js";

const fresh = () => ({ last: null, lastAt: 0, pending: null, armed: false });
const A = [{ id: "pos", text: "1:1" }];
const B = [{ id: "pos", text: "2:1" }];
const C = [{ id: "pos", text: "3:1" }];

test("the first write goes out at once", () => {
  const s = fresh();
  assert.deepEqual(planStatusWrite(s, A, 1000), { write: A, armMs: null });
  assert.equal(s.last, JSON.stringify(A));
});

test("a second change within 150 ms is held and arms one timer for the rest of the gap", () => {
  const s = fresh();
  planStatusWrite(s, A, 1000);
  assert.deepEqual(planStatusWrite(s, B, 1040), { write: null, armMs: 110 });
  assert.deepEqual(s.pending, B);
  assert.equal(s.armed, true);
});

test("a third change inside the window keeps one timer and replaces the pending items", () => {
  const s = fresh();
  planStatusWrite(s, A, 1000);
  planStatusWrite(s, B, 1040);
  assert.deepEqual(planStatusWrite(s, C, 1090), { write: null, armMs: null });
  assert.deepEqual(s.pending, C);
});

test("flush returns the newest pending items and clears the timer state", () => {
  const s = fresh();
  planStatusWrite(s, A, 1000);
  planStatusWrite(s, B, 1040);
  planStatusWrite(s, C, 1090);
  assert.deepEqual(flushStatus(s, 1150), C);
  assert.equal(s.armed, false);
  assert.equal(s.pending, null);
  assert.equal(s.last, JSON.stringify(C));
  assert.equal(s.lastAt, 1150);
  assert.equal(flushStatus(s, 1200), null);
});

test("a change after the gap is written at once, not held", () => {
  const s = fresh();
  planStatusWrite(s, A, 1000);
  assert.deepEqual(planStatusWrite(s, B, 1150), { write: B, armMs: null });
  assert.equal(s.pending, null);
});

test("items equal to the last written ones are skipped, and an older pending write is dropped", () => {
  const s = fresh();
  planStatusWrite(s, A, 1000);
  assert.deepEqual(planStatusWrite(s, A, 1010), { write: null, armMs: null });
  planStatusWrite(s, B, 1020);
  assert.deepEqual(planStatusWrite(s, A, 1030), { write: null, armMs: null });
  assert.equal(s.pending, null);
  assert.equal(flushStatus(s, 1170), null);
});

test("clearing ([]) is written at once and drops a pending write", () => {
  const s = fresh();
  planStatusWrite(s, A, 1000);
  planStatusWrite(s, B, 1040);
  assert.deepEqual(planStatusWrite(s, [], 1060), { write: [], armMs: null });
  assert.equal(s.pending, null);
  assert.equal(flushStatus(s, 1150), null);
});

test("clearing when nothing is shown is skipped", () => {
  const s = { last: JSON.stringify([]), lastAt: 0, pending: null, armed: false };
  assert.deepEqual(planStatusWrite(s, [], 1000), { write: null, armMs: null });
});
