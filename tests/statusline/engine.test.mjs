import test from "node:test";
import assert from "node:assert/strict";
import { arrangeEntries, hasCustomArrangement, moveEntry, normalizeArrangement, resolveMagneticTarget, shrink } from "../../mods/awsome-statusline/engine.js";
import { RESET_LAYOUT_CHOICE, statusMenuChoices } from "../../mods/awsome-statusline/visibility.js";

const sampleEntries = () => [
  { key: "machine", name: "Machine", text: "This computer", icon: "m.svg", native: true },
  { key: "branch", name: "Branch", text: "main", icon: "b.svg", native: true },
  { key: "awsome-changes.sync", name: "Sync", text: "0/1", icon: "s.svg", native: false },
  { key: "awsome-viewer.pos", name: "Cursor position", text: "12:4", side: "left", order: 30, native: false },
  { key: "awsome-viewer.eol", name: "Line endings", text: "LF", side: "left", order: 60, native: false },
  { key: "palette", name: "Command hint", text: "Ctrl P  commands", native: true },
];

test("arrangeEntries splits workspace items left and editor/palette items right by default", () => {
  const { left, right } = arrangeEntries(sampleEntries(), null);
  assert.deepEqual(
    left.map((e) => e.key),
    ["machine", "branch", "awsome-changes.sync"],
  );
  assert.deepEqual(
    right.map((e) => e.key),
    ["awsome-viewer.pos", "awsome-viewer.eol", "palette"],
  );
});

test("normalizeArrangement deduplicates keys and rejects empty or invalid input", () => {
  assert.equal(normalizeArrangement(null), null);
  assert.equal(normalizeArrangement({ left: [], right: [] }), null);
  assert.equal(hasCustomArrangement(undefined), false);
  assert.deepEqual(normalizeArrangement({ left: ["a", "a", 123, ""], right: ["a", "b"] }), { left: ["a"], right: ["b"] });
  assert.equal(hasCustomArrangement({ left: ["machine"], right: [] }), true);
});

test("moveEntry reorders within a side and across left/right sides", () => {
  const entries = sampleEntries();
  const step1 = moveEntry(entries, null, "branch", { side: "left", key: "machine", after: false });
  assert.deepEqual(step1.left, ["branch", "machine", "awsome-changes.sync"]);
  assert.deepEqual(step1.right, ["awsome-viewer.pos", "awsome-viewer.eol", "palette"]);

  const step2 = moveEntry(entries, step1, "branch", { side: "right", key: "palette", after: false });
  assert.deepEqual(step2.left, ["machine", "awsome-changes.sync"]);
  assert.deepEqual(step2.right, ["awsome-viewer.pos", "awsome-viewer.eol", "branch", "palette"]);

  const arranged = arrangeEntries(entries, step2);
  assert.deepEqual(
    arranged.left.map((e) => e.key),
    ["machine", "awsome-changes.sync"],
  );
  assert.deepEqual(
    arranged.right.map((e) => e.key),
    ["awsome-viewer.pos", "awsome-viewer.eol", "branch", "palette"],
  );
});

test("moveEntry supports dropping onto spacer ends and preserves currently absent keys", () => {
  const saved = {
    left: ["machine", "branch"],
    right: ["awsome-viewer.pos", "awsome-viewer.eol", "palette"],
  };
  const terminalOnlyEntries = [
    { key: "machine", name: "Machine", text: "This computer", native: true },
    { key: "branch", name: "Branch", text: "main", native: true },
    { key: "palette", name: "Command hint", text: "commands", native: true },
  ];
  const moved = moveEntry(terminalOnlyEntries, saved, "machine", { side: "right", key: null, after: false });
  assert.deepEqual(moved.left, ["branch"]);
  assert.deepEqual(moved.right, ["machine", "awsome-viewer.pos", "awsome-viewer.eol", "palette"]);

  const movedBack = moveEntry(terminalOnlyEntries, moved, "machine", { side: "left", key: null, after: true });
  assert.deepEqual(movedBack.left, ["branch", "machine"]);
  assert.deepEqual(movedBack.right, ["awsome-viewer.pos", "awsome-viewer.eol", "palette"]);
});

test("shrink compacts low-keep items first and never hides pinned items", () => {
  const { left, right } = arrangeEntries(sampleEntries(), null);
  const modeOf = shrink(left, right, 220);
  assert.equal(modeOf({ key: "palette" }), "full");
  assert.notEqual(modeOf({ key: "awsome-viewer.eol" }), "full");
});

test("statusMenuChoices appends Reset layout only when a custom arrangement exists", () => {
  const entries = [
    { key: "machine", name: "Machine" },
    { key: "branch", name: "Branch" },
  ];
  const plain = statusMenuChoices(entries, [], false);
  assert.equal(plain.length, 2);

  const custom = statusMenuChoices(entries, ["branch"], true);
  assert.equal(custom[2], "-");
  assert.deepEqual(custom[3], { id: RESET_LAYOUT_CHOICE, label: "Reset layout" });
});

test("resolveMagneticTarget applies hysteresis to prevent oscillation during live reflow", () => {
  const prev = { side: "left", key: "branch", after: false };
  const stayLeft = resolveMagneticTarget({
    leftKeys: ["machine", "branch", "demo-a"],
    rightKeys: ["demo-b", "palette"],
    dragKey: "machine",
    hoveredKey: "branch",
    hoveredSide: "left",
    ratio: 0.35,
    currentTarget: prev,
  });
  assert.deepEqual(stayLeft, prev);

  const snapRight = resolveMagneticTarget({
    leftKeys: ["machine", "branch", "demo-a"],
    rightKeys: ["demo-b", "palette"],
    dragKey: "machine",
    hoveredKey: "branch",
    hoveredSide: "left",
    ratio: 0.5,
    currentTarget: prev,
  });
  assert.deepEqual(snapRight, { side: "left", key: "branch", after: true });

  const stayAfter = resolveMagneticTarget({
    leftKeys: ["branch", "machine", "demo-a"],
    rightKeys: ["demo-b", "palette"],
    dragKey: "machine",
    hoveredKey: "branch",
    hoveredSide: "left",
    ratio: 0.65,
    currentTarget: snapRight,
  });
  assert.deepEqual(stayAfter, snapRight);

  const snapBack = resolveMagneticTarget({
    leftKeys: ["branch", "machine", "demo-a"],
    rightKeys: ["demo-b", "palette"],
    dragKey: "machine",
    hoveredKey: "branch",
    hoveredSide: "left",
    ratio: 0.45,
    currentTarget: snapRight,
  });
  assert.deepEqual(snapBack, { side: "left", key: "branch", after: false });

  const crossSide = resolveMagneticTarget({
    leftKeys: ["branch", "machine", "demo-a"],
    rightKeys: ["demo-b", "palette"],
    dragKey: "machine",
    hoveredKey: "demo-b",
    hoveredSide: "right",
    ratio: 0.3,
    currentTarget: snapBack,
  });
  assert.deepEqual(crossSide, { side: "right", key: "demo-b", after: false });
});
