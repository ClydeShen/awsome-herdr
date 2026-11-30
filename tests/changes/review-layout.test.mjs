import test from "node:test";
import assert from "node:assert/strict";
import {
  GEOMETRY,
  BUTTON_WIDTHS,
  formHeight,
  sideLine,
  sideLines,
  noteHeight,
  layoutRows,
  itemAt,
  formButtons,
  hitButton,
  extendDraft,
  inDraft,
  commentedLines,
} from "../../mods/awsome-changes/review-layout.js";

const comment = (over = {}) => ({
  id: "a",
  path: "src/app.ts",
  side: "RIGHT",
  start_line: 2,
  line: 2,
  body: "Rename",
  code: "c",
  at: 1,
  ...over,
});

// Inline rows: "-" is LEFT line 1, "+" is RIGHT line 1, the context row is both on line 2.
const inline = [
  { kind: "@", text: "@@ -1,2 +1,2 @@" },
  { kind: "-", old: 1, text: "a" },
  { kind: "+", next: 1, text: "b" },
  { kind: " ", old: 2, next: 2, text: "c" },
];

const base = { split: false, comments: [], draft: null, rowHeight: 20, width: 400, codeX: 50, charWidth: 7 };

const kinds = (items) => items.map((item) => (item.type === "row" ? `row${item.index}` : item.type));

const pair = (left, right) => ({ kind: "pair", left, right });
const split = [
  { kind: "@", text: "@@" },
  pair({ kind: "-", old: 1, text: "a" }, { kind: "+", next: 1, text: "b" }),
  pair({ kind: " ", old: 2, next: 2, text: "c" }, { kind: " ", old: 2, next: 2, text: "c" }),
];
const inlineOfSplit = [
  { kind: "-", old: 1, text: "a" },
  { kind: "+", next: 1, text: "b" },
  { kind: " ", old: 2, next: 2, text: "c" },
];

test("the module exports exactly the agreed names", async () => {
  const layout = await import("../../mods/awsome-changes/review-layout.js");
  assert.deepEqual(Object.keys(layout).sort(), [
    "BUTTON_WIDTHS",
    "GEOMETRY",
    "commentedLines",
    "extendDraft",
    "formButtons",
    "formHeight",
    "hitButton",
    "inDraft",
    "itemAt",
    "layoutRows",
    "noteHeight",
    "sideLine",
    "sideLines",
  ]);
});

test("the sizes and button widths are frozen with the agreed values", () => {
  assert.ok(Object.isFrozen(GEOMETRY));
  assert.ok(Object.isFrozen(BUTTON_WIDTHS));
  assert.deepEqual(GEOMETRY, {
    boxPadY: 8,
    boxGap: 6,
    boxLabel: 16,
    boxInput: 84,
    button: 32,
    buttonGap: 8,
    padRight: 12,
    noteMargin: 6,
    notePadY: 6,
    notePadX: 10,
    noteLabel: 16,
    noteLine: 18,
    noteMaxLines: 6,
    noteGap: 2,
  });
  assert.deepEqual(BUTTON_WIDTHS, { cancel: 72, single: 150, review: 140, update: 132, delete: 72 });
});

test("the form is 160px tall: padding, label, input and buttons with their gaps", () => {
  assert.equal(formHeight(), 16 + 16 + 6 + 84 + 6 + 32);
  assert.equal(formHeight(), 160);
});

test("an inline minus is on the left, a plus or context row on the right", () => {
  assert.deepEqual(sideLine({ kind: "-", old: 4, text: "x" }), { side: "LEFT", line: 4 });
  assert.deepEqual(sideLine({ kind: "+", next: 5, text: "x" }), { side: "RIGHT", line: 5 });
  assert.deepEqual(sideLine({ kind: " ", old: 6, next: 7, text: "x" }), { side: "RIGHT", line: 7 });
});

test("an inline @@ row has no side, and half is ignored", () => {
  assert.equal(sideLine({ kind: "@", text: "@@" }), null);
  assert.equal(sideLine({ kind: "@", text: "@@" }, "left"), null);
});

test("a split pair picks its half: left is LEFT, right is RIGHT", () => {
  assert.deepEqual(sideLine(split[1], "left"), { side: "LEFT", line: 1 });
  assert.deepEqual(sideLine(split[1], "right"), { side: "RIGHT", line: 1 });
});

test("an empty half of a split pair has no side", () => {
  const onlyRight = pair(null, { kind: "+", next: 3, text: "x" });
  assert.equal(sideLine(onlyRight, "left"), null);
  assert.deepEqual(sideLine(onlyRight, "right"), { side: "RIGHT", line: 3 });
});

test("a non-pair split row has no side on either half", () => {
  assert.equal(sideLine(split[0], "left"), null);
  assert.equal(sideLine(split[0], "right"), null);
});

test("sideLines fills each side by line number, context rows on both sides", () => {
  const lines = sideLines(inline);
  assert.deepEqual(lines.LEFT, ["a", "c"]);
  assert.deepEqual(lines.RIGHT, ["b", "c"]);
});

test("sideLines leaves gaps empty when a side skips a line", () => {
  const lines = sideLines([{ kind: "+", next: 3, text: "z" }]);
  assert.equal(lines.RIGHT.length, 3);
  assert.equal(0 in lines.RIGHT, false);
  assert.equal(lines.RIGHT[2], "z");
  assert.deepEqual(lines.LEFT, []);
});

test("a one-line note is one text line plus the fixed parts", () => {
  // 7 * 2 = 14 px wide, one line of 18: 12 + 12 + 16 + 2 + 18.
  assert.equal(noteHeight("hi", 338, 7), 60);
});

test("each newline adds a text line, and an empty line still counts", () => {
  assert.equal(noteHeight("a\nb", 338, 7), 78);
  assert.equal(noteHeight("a\n\nb", 338, 7), 96);
});

test("a long line wraps by the text width", () => {
  // Text width is 316 at width 338, so 40 chars at 7 px (280) is one line, 46 chars (322) is two.
  assert.equal(noteHeight("x".repeat(40), 338, 7), 60);
  assert.equal(noteHeight("x".repeat(46), 338, 7), 78);
});

test("the text width never drops below 40px", () => {
  // Width 10 would leave nothing, so the text width is 40: 10 chars at 7 px (70) is two lines.
  assert.equal(noteHeight("x".repeat(10), 10, 7), 78);
});

test("a note stops at six text lines", () => {
  const long = "x".repeat(1000);
  assert.equal(noteHeight(long, 338, 7), 12 + 12 + 16 + 2 + 6 * 18);
});

test("inline rows come out in order with no extra items", () => {
  const { items, sizes } = layoutRows({ ...base, rows: inline });
  assert.deepEqual(kinds(items), ["row0", "row1", "row2", "row3"]);
  assert.deepEqual(sizes, [20, 20, 20, 20]);
});

test("the form goes after the row whose side and line match its end", () => {
  const draft = { side: "RIGHT", start: 1, end: 1, editing: null };
  const { items, sizes } = layoutRows({ ...base, rows: inline, draft });
  assert.deepEqual(kinds(items), ["row0", "row1", "row2", "form", "row3"]);
  assert.equal(sizes[3], formHeight());
});

test("a form with no matching row goes first", () => {
  const draft = { side: "LEFT", start: 9, end: 9, editing: null };
  const { items } = layoutRows({ ...base, rows: inline, draft });
  assert.deepEqual(kinds(items), ["form", "row0", "row1", "row2", "row3"]);
});

test("a draft with start greater than end is anchored after Math.max(start, end)", () => {
  const draft = { side: "RIGHT", start: 2, end: 1, editing: null };
  const { items } = layoutRows({ ...base, rows: inline, draft });
  assert.deepEqual(kinds(items), ["row0", "row1", "row2", "row3", "form"]);
});

test("a note goes after its row and says whether it is outdated", () => {
  const fresh = comment({ id: "fresh", code: "c", line: 2, start_line: 2, side: "RIGHT", at: 1 });
  const stale = comment({ id: "stale", code: "zzz", line: 2, start_line: 2, side: "RIGHT", at: 2 });
  const { items } = layoutRows({ ...base, rows: inline, comments: [fresh, stale] });
  assert.deepEqual(kinds(items), ["row0", "row1", "row2", "row3", "note", "note"]);
  assert.equal(items[4].outdated, false);
  assert.equal(items[5].outdated, true);
});

test("notes keep their save order, and the form comes after the notes of its row", () => {
  const later = comment({ id: "b", at: 2 });
  const earlier = comment({ id: "a", at: 1 });
  const draft = { side: "RIGHT", start: 2, end: 2, editing: null };
  const { items } = layoutRows({ ...base, rows: inline, comments: [later, earlier], draft });
  assert.deepEqual(kinds(items), ["row0", "row1", "row2", "row3", "note", "note", "form"]);
  assert.deepEqual(
    items.slice(4, 6).map((item) => item.comment.id),
    ["a", "b"],
  );
});

test("a comment on a line with no row goes after the nearest row above it on its side", () => {
  // LEFT line 3 has no row. The last LEFT row above it is LEFT line 1, so the note goes after row1.
  const missing = comment({ id: "m", side: "LEFT", start_line: 3, line: 3, code: "x" });
  const { items } = layoutRows({ ...base, rows: inline, comments: [missing] });
  assert.deepEqual(kinds(items), ["row0", "row1", "note", "row2", "row3"]);
});

test("a comment with no lower row on its side goes first", () => {
  const rows = [{ kind: "+", next: 5, text: "e" }];
  const missing = comment({ id: "m", side: "LEFT", start_line: 3, line: 3, code: "x" });
  const { items } = layoutRows({ ...base, rows, comments: [missing] });
  assert.deepEqual(kinds(items), ["note", "row0"]);
});

test("the comment being edited is not drawn as a note", () => {
  const editing = comment({ id: "a", at: 1 });
  const other = comment({ id: "b", at: 2 });
  const draft = { side: "RIGHT", start: 2, end: 2, editing: "a" };
  const { items } = layoutRows({ ...base, rows: inline, comments: [editing, other], draft });
  const noteIds = items.filter((item) => item.type === "note").map((item) => item.comment.id);
  assert.deepEqual(noteIds, ["b"]);
  assert.deepEqual(kinds(items), ["row0", "row1", "row2", "row3", "note", "form"]);
});

test("sizes has one entry per item, with rows, the form and notes at their heights", () => {
  const draft = { side: "RIGHT", start: 1, end: 1, editing: null };
  const { items, sizes } = layoutRows({ ...base, rows: inline, draft, comments: [comment({ body: "hi" })] });
  assert.equal(sizes.length, items.length);
  assert.deepEqual(sizes, [20, 20, 20, 160, 20, 60]);
  assert.equal(sizes[5], noteHeight("hi", 400 - 50 - GEOMETRY.padRight, 7));
});

test("split rows place a note on its half and the form on its half", () => {
  const notes = [
    comment({ id: "r", side: "RIGHT", start_line: 1, line: 1, code: "b", at: 1 }),
    comment({ id: "l", side: "LEFT", start_line: 2, line: 2, code: "c", at: 2 }),
  ];
  const draft = { side: "LEFT", start: 2, end: 2, editing: null };
  const { items } = layoutRows({
    ...base,
    rows: split,
    split: true,
    lineRows: inlineOfSplit,
    comments: notes,
    draft,
  });
  assert.deepEqual(kinds(items), ["row0", "row1", "note", "row2", "note", "form"]);
  assert.equal(items[2].outdated, false);
  assert.equal(items[4].outdated, false);
});

test("without lineRows, a split list has no plain lines, so its notes read as outdated", () => {
  const notes = [comment({ id: "r", side: "RIGHT", start_line: 1, line: 1, code: "b" })];
  const { items } = layoutRows({ ...base, rows: split, split: true, comments: notes });
  assert.equal(items.find((item) => item.type === "note").outdated, true);
});

test("itemAt finds the item at each boundary and gives its top", () => {
  const sizes = [10, 20, 30];
  assert.deepEqual(itemAt(0, sizes), { index: 0, top: 0 });
  assert.deepEqual(itemAt(9, sizes), { index: 0, top: 0 });
  assert.deepEqual(itemAt(10, sizes), { index: 1, top: 10 });
  assert.deepEqual(itemAt(29, sizes), { index: 1, top: 10 });
  assert.deepEqual(itemAt(30, sizes), { index: 2, top: 30 });
  assert.deepEqual(itemAt(59, sizes), { index: 2, top: 30 });
});

test("itemAt is null above the list and past its end", () => {
  const sizes = [10, 20, 30];
  assert.equal(itemAt(-1, sizes), null);
  assert.equal(itemAt(60, sizes), null);
  assert.equal(itemAt(100, []), null);
});

test("the non-editing buttons go cancel, single, review, ending at width minus padRight", () => {
  const buttons = formButtons(600, 50, false);
  assert.deepEqual(
    buttons.map((b) => b.id),
    ["cancel", "single", "review"],
  );
  assert.deepEqual(
    buttons.map((b) => b.x),
    [210, 290, 448],
  );
  const last = buttons[buttons.length - 1];
  assert.equal(last.x + last.w, 600 - GEOMETRY.padRight);
  for (const b of buttons) {
    assert.equal(b.y, formHeight() - GEOMETRY.boxPadY - GEOMETRY.button);
    assert.equal(b.h, GEOMETRY.button);
  }
});

test("the non-editing buttons do not overlap and keep the gap between them", () => {
  const buttons = formButtons(600, 50, false);
  for (let i = 1; i < buttons.length; i++) {
    assert.equal(buttons[i - 1].x + buttons[i - 1].w + GEOMETRY.buttonGap, buttons[i].x);
  }
});

test("the editing buttons go delete at codeX, then cancel and update on the right", () => {
  const buttons = formButtons(600, 50, true);
  assert.deepEqual(
    buttons.map((b) => b.id),
    ["delete", "cancel", "update"],
  );
  assert.deepEqual(
    buttons.map((b) => b.x),
    [50, 376, 456],
  );
  const last = buttons[buttons.length - 1];
  assert.equal(last.x + last.w, 600 - GEOMETRY.padRight);
});

test("the editing buttons do not overlap and keep the gap between the right ones", () => {
  const buttons = formButtons(600, 50, true);
  for (let i = 1; i < buttons.length; i++) {
    assert.ok(buttons[i - 1].x + buttons[i - 1].w <= buttons[i].x);
  }
  assert.equal(buttons[1].x + buttons[1].w + GEOMETRY.buttonGap, buttons[2].x);
});

test("hitButton finds a button inside its box and nothing on its edge past the end", () => {
  // Review is at x 448..588, y 120..152 at width 600 with padRight 12.
  assert.equal(hitButton(448, 120, 600, 50, false), "review");
  assert.equal(hitButton(587, 151, 600, 50, false), "review");
  assert.equal(hitButton(588, 120, 600, 50, false), null);
  assert.equal(hitButton(447, 120, 600, 50, false), null);
});

test("hitButton is null above or below the button row", () => {
  assert.equal(hitButton(500, 119, 600, 50, false), null);
  assert.equal(hitButton(500, 152, 600, 50, false), null);
});

test("hitButton reads the delete button on the left when editing", () => {
  assert.equal(hitButton(50, 120, 600, 50, true), "delete");
  assert.equal(hitButton(121, 130, 600, 50, true), "delete");
  assert.equal(hitButton(200, 130, 600, 50, true), null);
});

test("extendDraft grows the range down and up on the same side", () => {
  const draft = { side: "RIGHT", start: 5, end: 5, editing: null };
  assert.deepEqual(extendDraft(draft, "RIGHT", 3), { ...draft, start: 3, end: 5 });
  assert.deepEqual(extendDraft(draft, "RIGHT", 9), { ...draft, start: 5, end: 9 });
  assert.deepEqual(draft, { side: "RIGHT", start: 5, end: 5, editing: null }, "the input is not changed");
});

test("extendDraft returns the same draft for the other side", () => {
  const draft = { side: "RIGHT", start: 5, end: 5, editing: null };
  assert.equal(extendDraft(draft, "LEFT", 9), draft);
});

test("inDraft covers the range's lines on its side only", () => {
  const draft = { side: "RIGHT", start: 3, end: 5, editing: null };
  assert.equal(inDraft(draft, "RIGHT", 3), true);
  assert.equal(inDraft(draft, "RIGHT", 5), true);
  assert.equal(inDraft(draft, "RIGHT", 6), false);
  assert.equal(inDraft(draft, "LEFT", 4), false);
});

test("commentedLines lists every line of every comment's range, as SIDE:line", () => {
  const set = commentedLines([
    { side: "RIGHT", start_line: 3, line: 5 },
    { side: "LEFT", start_line: 7, line: 7 },
  ]);
  assert.deepEqual([...set].sort(), ["LEFT:7", "RIGHT:3", "RIGHT:4", "RIGHT:5"]);
});

test("commentedLines treats a missing start_line as one line", () => {
  assert.deepEqual([...commentedLines([{ side: "RIGHT", line: 9 }])], ["RIGHT:9"]);
});
