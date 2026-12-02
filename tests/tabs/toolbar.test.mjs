import test from "node:test";
import assert from "node:assert/strict";
import { toolbarPreferences, toolbarPartition, hideToolbarAction, placeToolbarAction, tabMoveIndex } from "../../mods/awsome-tabs/actions/toolbar.js";

test("toolbarPreferences normalizes, deduplicates, and filters non-string entries", () => {
  assert.deepEqual(toolbarPreferences(null), { hidden: [], order: [] });
  assert.deepEqual(
    toolbarPreferences({
      hidden: ["a", 123, "a", "b"],
      order: ["c", null, "b", "c"],
    }),
    { hidden: ["a", "b"], order: ["c", "b"] },
  );
});

test("toolbarPartition orders visible actions, excludes hidden items, and sorts overflow", () => {
  const entries = [
    { id: "z", label: "Zebra" },
    { id: "a", label: "Alpha" },
    { id: "b", label: "beta" },
    { id: "c", label: "Gamma" },
  ];
  const { visible, overflow } = toolbarPartition(entries, { order: ["c", "a"], hidden: ["a"] }, 2);

  assert.deepEqual(
    visible.map((e) => e.id),
    ["c", "z"],
  );
  assert.deepEqual(
    overflow.map((e) => e.id),
    ["a", "b"],
  );

  const none = toolbarPartition(entries, {}, -1);
  assert.deepEqual(none.visible, []);
  assert.equal(none.overflow.length, 4);
});

test("hideToolbarAction adds action id to hidden without duplicates", () => {
  const first = hideToolbarAction({ order: ["a", "b"], hidden: ["a"] }, "b");
  assert.deepEqual(first, { order: ["a", "b"], hidden: ["a", "b"] });

  const second = hideToolbarAction(first, "b");
  assert.deepEqual(second, { order: ["a", "b"], hidden: ["a", "b"] });
});

test("placeToolbarAction reorders before or after target and unhides placed action", () => {
  const entries = [{ id: "a" }, { id: "b" }, { id: "c" }];

  const before = placeToolbarAction(entries, { hidden: ["c"], order: ["a", "b", "c"] }, "c", "b", false);
  assert.deepEqual(before, { hidden: [], order: ["a", "c", "b"] });

  const after = placeToolbarAction(entries, before, "a", "b", true);
  assert.deepEqual(after, { hidden: [], order: ["c", "b", "a"] });

  const toStart = placeToolbarAction(entries, after, "a", null, false);
  assert.deepEqual(toStart, { hidden: [], order: ["a", "c", "b"] });

  const sameTarget = placeToolbarAction(entries, { hidden: ["b"], order: ["a", "b", "c"] }, "b", "b", false);
  assert.deepEqual(sameTarget, { hidden: [], order: ["a", "b", "c"] });
});

test("tabMoveIndex computes 1-based destination for left, right, no-op, and missing IDs", () => {
  const tabs = [{ id: "t1" }, { id: "t2" }, { id: "t3" }, { id: "t4" }];

  assert.equal(tabMoveIndex(tabs, "t3", "t1", false), 1);
  assert.equal(tabMoveIndex(tabs, "t1", "t3", true), 3);
  assert.equal(tabMoveIndex(tabs, "t2", "t3", false), null);
  assert.equal(tabMoveIndex(tabs, "t2", "t1", true), null);
  assert.equal(tabMoveIndex(tabs, "missing", "t1", false), null);
  assert.equal(tabMoveIndex(tabs, "t1", "missing", false), null);
});
