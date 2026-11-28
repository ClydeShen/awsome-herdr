import test from "node:test";
import assert from "node:assert/strict";
import { sameTarget, dragAgeMs } from "../../mods/awsome-tabs/views/drag-rules.js";

test("no target equals no target, and a target never equals none", () => {
  assert.equal(sameTarget(null, null), true);
  assert.equal(sameTarget(undefined, null), true);
  assert.equal(sameTarget(null, { kind: "toolbar", id: "a", after: true }), false);
  assert.equal(sameTarget({ kind: "toolbar", id: "a", after: true }, undefined), false);
});

test("the same place is the same target, whatever its bounds object", () => {
  const a = { kind: "toolbar", id: "files", after: true, bounds: { x: 1, y: 2, width: 3, height: 4 } };
  const b = { kind: "toolbar", id: "files", after: true, bounds: { x: 1, y: 2, width: 3, height: 4 } };
  assert.equal(sameTarget(a, b), true);
});

test("a different button, side, or kind is a different target", () => {
  const base = { kind: "toolbar", id: "files", after: true };
  assert.equal(sameTarget(base, { ...base, id: "changes" }), false);
  assert.equal(sameTarget(base, { ...base, after: false }), false);
  assert.equal(sameTarget(base, { kind: "overflow" }), false);
});

test("an overflow target compares equal to another overflow target", () => {
  assert.equal(sameTarget({ kind: "overflow", bounds: { x: 0 } }, { kind: "overflow", bounds: { x: 9 } }), true);
});

test("age is measured from the later of the last write and this copy's last move", () => {
  assert.equal(dragAgeMs(1000, undefined, 1500), 500);
  assert.equal(dragAgeMs(1000, 1400, 1500), 100);
  assert.equal(dragAgeMs(1000, 900, 1500), 500);
});
