import test from "node:test";
import assert from "node:assert/strict";
import { gotoOf, gotoSelection, planGoto } from "../../mods/awsome-viewer/files/goto.js";

const text = "first\n这是 follow 中文\n😀 follow\nlast";

test("gotoSelection: no range puts the caret at the start of the line", () => {
  assert.deepEqual(gotoSelection(text, 1, null), { start: 0, end: 0 });
  const emojiLine = text.indexOf("😀");
  assert.deepEqual(gotoSelection(text, 3, null), { start: emojiLine, end: emojiLine });
});

test("gotoSelection: a range inside a Chinese line and an emoji line", () => {
  const sel = gotoSelection(text, 2, [3, 9]);
  assert.equal(text.slice(sel.start, sel.end), "follow");
  const emoji = gotoSelection(text, 3, [3, 9]);
  assert.equal(text.slice(emoji.start, emoji.end), "follow");
});

test("gotoSelection: a line past the end goes to the last line; a range is clamped to the line", () => {
  const last = gotoSelection(text, 99, null);
  assert.equal(text.slice(last.start), "last");
  const clamped = gotoSelection(text, 4, [0, 99]);
  assert.deepEqual(clamped, { start: text.length - 4, end: text.length });
  assert.equal(gotoSelection(text, 0, null), null);
  assert.equal(gotoSelection(text, 1.5, null), null);
});

test("gotoOf: keeps a valid line and range, drops the rest", () => {
  assert.deepEqual(gotoOf({ n: 7, file: { path: "/a.js" }, line: 3, range: [1, 4] }), { n: 7, path: "/a.js", line: 3, range: [1, 4] });
  assert.deepEqual(gotoOf({ n: 8, file: { path: "/a.js" } }), { n: 8, path: "/a.js", line: null, range: null });
  assert.deepEqual(gotoOf({ n: 9, file: { path: "/a.js" }, line: 0, range: [1] }), { n: 9, path: "/a.js", line: null, range: null });
});

test("planGoto: returns idle when there is no newer goto request", () => {
  assert.deepEqual(planGoto({ entry: null, currentPath: "/a.js", viewerPath: null, previewing: false, hasCode: true, text }), { action: "idle" });
  assert.deepEqual(planGoto({ entry: { file: { path: "/a.js" } }, currentPath: "/a.js", viewerPath: null, previewing: false, hasCode: true, text }), {
    action: "idle",
  });
  assert.deepEqual(
    planGoto({
      entry: { file: { path: "/a.js" }, goto: { n: 5, path: "/a.js", line: 2, range: null }, gotoDone: 5 },
      currentPath: "/a.js",
      viewerPath: null,
      previewing: false,
      hasCode: true,
      text,
    }),
    { action: "idle" },
  );
  assert.deepEqual(
    planGoto({
      entry: { file: { path: "/a.js" }, goto: { n: 4, path: "/a.js", line: 2, range: null }, gotoDone: 5 },
      currentPath: "/a.js",
      viewerPath: null,
      previewing: false,
      hasCode: true,
      text,
    }),
    { action: "idle" },
  );
});

test("planGoto: returns drop when the entry or viewer file no longer matches the target path", () => {
  assert.deepEqual(
    planGoto({
      entry: { file: { path: "/b.js" }, goto: { n: 5, path: "/a.js", line: 2, range: null } },
      currentPath: "/a.js",
      viewerPath: { path: "/a.js" },
      previewing: false,
      hasCode: true,
      text,
    }),
    { action: "drop", done: 5 },
  );
  assert.deepEqual(
    planGoto({
      entry: { goto: { n: 6, path: "/a.js", line: 2, range: null } },
      currentPath: "/a.js",
      viewerPath: { path: "/b.js" },
      previewing: false,
      hasCode: true,
      text,
    }),
    { action: "drop", done: 6 },
  );
});

test("planGoto: returns wait when the file is not yet loaded or editor is not ready", () => {
  assert.deepEqual(
    planGoto({
      entry: { file: { path: "/a.js" }, goto: { n: 5, path: "/a.js", line: 2, range: null } },
      currentPath: "/other.js",
      viewerPath: null,
      previewing: false,
      hasCode: true,
      text,
    }),
    { action: "wait" },
  );
  assert.deepEqual(
    planGoto({
      entry: { file: { path: "/a.js" }, goto: { n: 5, path: "/a.js", line: 2, range: null } },
      currentPath: "/a.js",
      viewerPath: null,
      previewing: false,
      hasCode: false,
      text,
    }),
    { action: "wait" },
  );
  assert.deepEqual(
    planGoto({
      entry: { file: { path: "/a.js" }, goto: { n: 5, path: "/a.js", line: 2, range: null } },
      currentPath: "/a.js",
      viewerPath: null,
      previewing: false,
      hasCode: true,
      text: undefined,
    }),
    { action: "wait" },
  );
});

test("planGoto: returns select with computed selection when code is ready and line is set", () => {
  const plan = planGoto({
    entry: { file: { path: "/a.js" }, goto: { n: 5, path: "/a.js", line: 2, range: [3, 9] } },
    currentPath: "/a.js",
    viewerPath: null,
    previewing: false,
    hasCode: true,
    text,
  });
  assert.equal(plan.action, "select");
  assert.equal(plan.done, 5);
  assert.equal(text.slice(plan.selection.start, plan.selection.end), "follow");

  const caretPlan = planGoto({
    entry: { goto: { n: 6, path: "/a.js", line: 3, range: null } },
    currentPath: "/a.js",
    viewerPath: { path: "/a.js" },
    previewing: false,
    hasCode: true,
    text,
  });
  assert.deepEqual(caretPlan, { action: "select", done: 6, selection: gotoSelection(text, 3, null) });
});

test("planGoto: returns done when previewing or when no line is specified", () => {
  assert.deepEqual(
    planGoto({
      entry: { file: { path: "/a.md" }, goto: { n: 5, path: "/a.md", line: 2, range: null } },
      currentPath: "/a.md",
      viewerPath: null,
      previewing: true,
      hasCode: false,
      text: undefined,
    }),
    { action: "done", done: 5 },
  );
  assert.deepEqual(
    planGoto({
      entry: { file: { path: "/a.js" }, goto: { n: 7, path: "/a.js", line: null, range: null } },
      currentPath: "/a.js",
      viewerPath: null,
      previewing: false,
      hasCode: true,
      text,
    }),
    { action: "done", done: 7 },
  );
});
