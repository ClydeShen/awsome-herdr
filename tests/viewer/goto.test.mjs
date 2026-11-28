import test from "node:test";
import assert from "node:assert/strict";
import { gotoOf, gotoSelection } from "../../mods/awsome-viewer/files/goto.js";
import { viewerGotoMethods } from "../../mods/awsome-viewer/views/viewer-goto.js";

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

// A stub copy: the entry holds the request, the copy holds the editor.
const copy = (entry, shown = {}) => {
  const writes = [];
  const code = { value: () => text, set_selected_range: (r) => code.sel.push(r), sel: [] };
  const self = Object.assign(
    {
      slot: false,
      viewerId: "v1",
      file: { path: "/a.js" },
      viewerFile: null,
      text,
      code,
      entry,
      viewerEntry() {
        return this.entry;
      },
      setViewer(id, change) {
        writes.push(change);
        this.entry = { ...this.entry, ...change };
      },
      showsPreview() {
        return false;
      },
      writes,
    },
    viewerGotoMethods,
    shown,
  );
  return self;
};

test("a request moves the caret once, then is recorded as done", () => {
  const c = copy({ file: { path: "/a.js" }, goto: { n: 5, path: "/a.js", line: 2, range: [3, 9] } });
  assert.equal(c.gotoWaiting(), true);
  c.gotoStep();
  assert.equal(c.code.sel.length, 1);
  assert.equal(text.slice(c.code.sel[0].start, c.code.sel[0].end), "follow");
  assert.deepEqual(c.writes.at(-1), { gotoDone: 5 });
  assert.equal(c.gotoWaiting(), false);
});

test("a request already applied (n not newer than gotoDone) is ignored", () => {
  const c = copy({ file: { path: "/a.js" }, goto: { n: 5, path: "/a.js", line: 2, range: null }, gotoDone: 5 });
  assert.equal(c.gotoWaiting(), false);
});

test("it waits until the file's text is in the editor", () => {
  const c = copy({ file: { path: "/a.js" }, goto: { n: 5, path: "/a.js", line: 2, range: null } }, { text: undefined, code: null });
  assert.equal(c.gotoWaiting(), false);
  c.text = text;
  c.code = { value: () => text, set_selected_range: (r) => c.code.sel.push(r), sel: [] };
  assert.equal(c.gotoWaiting(), true);
});

test("a request for a file the copy no longer shows is dropped without a move", () => {
  const c = copy({ file: { path: "/b.js" }, goto: { n: 5, path: "/a.js", line: 2, range: null } });
  assert.equal(c.gotoWaiting(), true);
  c.gotoStep();
  assert.equal(c.code.sel.length, 0);
  assert.deepEqual(c.writes.at(-1), { gotoDone: 5 });
});

test("a rendered Markdown file has no caret: the request is only recorded", () => {
  const c = copy({ file: { path: "/a.md" }, goto: { n: 5, path: "/a.md", line: 2, range: null } }, { file: { path: "/a.md" }, showsPreview: () => true });
  assert.equal(c.gotoWaiting(), true);
  c.gotoStep();
  assert.equal(c.code.sel.length, 0);
  assert.deepEqual(c.writes.at(-1), { gotoDone: 5 });
});
