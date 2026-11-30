import test from "node:test";
import assert from "node:assert/strict";
import { capital, cutOff, sameRenderedProbe, tipFor } from "../../mods/awsome-changes/views/sidebar-shared.js";

test("sameRenderedProbe returns false when previous or next payload is missing", () => {
  const sample = { scope: "row", width: 200, height: 140, expected: { width: 200, height: 140 } };
  assert.equal(sameRenderedProbe(null, sample), false);
  assert.equal(sameRenderedProbe(undefined, sample), false);
  assert.equal(sameRenderedProbe(sample, null), false);
});

test("sameRenderedProbe matches equal layout metrics regardless of timestamp", () => {
  const prev = { scope: "row", width: 200, height: 140, expected: { width: 200, height: 140 }, at: 100 };
  const next = { scope: "row", width: 200, height: 140, expected: { width: 200, height: 140 }, at: 200 };
  assert.equal(sameRenderedProbe(prev, next), true);
});

test("sameRenderedProbe detects changes in scope, size, or expected size", () => {
  const base = { scope: "row", width: 200, height: 140, expected: { width: 200, height: 140 } };
  assert.equal(sameRenderedProbe(base, { ...base, scope: "more" }), false);
  assert.equal(sameRenderedProbe(base, { ...base, width: 201 }), false);
  assert.equal(sameRenderedProbe(base, { ...base, height: 141 }), false);
  assert.equal(sameRenderedProbe(base, { ...base, expected: { width: 202, height: 140 } }), false);
  assert.equal(sameRenderedProbe(base, { ...base, expected: { width: 200, height: 142 } }), false);
});

test("cutOff checks name and folder against available room", () => {
  assert.equal(cutOff("app.js", "", 100), false);
  assert.equal(cutOff("very-long-component-name.tsx", "", 100), true);
  assert.equal(cutOff("a".repeat(30), "", 500, 220), true);
  assert.equal(cutOff("app.js", "src/views", 140), false);
  assert.equal(cutOff("app.js", "src/deeply/nested/views", 140), true);
});

test("tipFor and capital format non-empty tooltip segments", () => {
  assert.equal(tipFor(["", null, undefined]), null);
  assert.equal(tipFor(["src/app.js", "", "Modified", null]), "src/app.js · Modified");
  assert.equal(capital(""), "");
  assert.equal(capital("modified"), "Modified");
});
