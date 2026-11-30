// Layout of the diff rows with review comments (docs/REQUIREMENTS.md §4.10, section 4): where a click
// lands, where the comment box and the pending-comment notes sit among the rows, and which buttons the
// box has. Pure functions only, so node can test them: nothing here imports Herdr.

import { isOutdated } from "./review.js";

// Sizes in px. The list draws the comment box and the notes at these heights, so the layout can place
// them without measuring anything.
export const GEOMETRY = Object.freeze({
  boxPadY: 8,
  boxGap: 6,
  boxLabel: 16,
  boxInput: 84,
  button: 24,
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

// Button widths, fixed so the buttons can be placed without measuring their text.
export const BUTTON_WIDTHS = Object.freeze({ cancel: 64, single: 96, review: 104, update: 64, delete: 64 });

// The comment box's height: padding, label, gap, input, gap, buttons.
export function formHeight() {
  return GEOMETRY.boxPadY * 2 + GEOMETRY.boxLabel + GEOMETRY.boxGap + GEOMETRY.boxInput + GEOMETRY.boxGap + GEOMETRY.button;
}

// Where a click or hover lands. An inline row has one side. A split pair has two halves, and `half`
// picks one. Other split rows (the @@ lines) have no side.
export function sideLine(row, half) {
  if (row.kind === "pair") {
    const entry = half === "left" ? row.left : row.right;
    if (!entry) return null;
    return half === "left" ? { side: "LEFT", line: entry.old } : { side: "RIGHT", line: entry.next };
  }
  if (row.kind === "-") return { side: "LEFT", line: row.old };
  if (row.kind === "+" || row.kind === " ") return { side: "RIGHT", line: row.next };
  return null;
}

// The text of each file line on each side, by line number, so outdated checks can read the current
// lines. Context rows have both numbers, so they fill both sides. Gaps stay empty.
export function sideLines(rows) {
  const lines = { LEFT: [], RIGHT: [] };
  for (const row of rows) {
    if (typeof row.old === "number") lines.LEFT[row.old - 1] = row.text;
    if (typeof row.next === "number") lines.RIGHT[row.next - 1] = row.text;
  }
  return lines;
}

// The height of a pending-comment note. Each "\n" line wraps by its width, at least one line each,
// and the note stops at noteMaxLines. The wrap width matches the note's padding.
export function noteHeight(body, width, charWidth) {
  const textWidth = Math.max(40, width - GEOMETRY.notePadX * 2 - 2);
  let lines = 0;
  for (const line of body.split("\n")) {
    lines += Math.max(1, Math.ceil((line.length * charWidth) / textWidth));
  }
  lines = Math.min(lines, GEOMETRY.noteMaxLines);
  return GEOMETRY.noteMargin * 2 + GEOMETRY.notePadY * 2 + GEOMETRY.noteLabel + GEOMETRY.noteGap + lines * GEOMETRY.noteLine;
}

// Every side and line a row touches. Split rows can touch both halves.
function anchorsOf(row, split) {
  if (!split) {
    const anchor = sideLine(row);
    return anchor ? [anchor] : [];
  }
  return [sideLine(row, "left"), sideLine(row, "right")].filter(Boolean);
}

// The map key for one side and line, such as "RIGHT:12".
function keyOf(anchor) {
  return `${anchor.side}:${anchor.line}`;
}

// The index of the last row on the comment's side whose line is above the comment, or -1 when there is
// none. The comment then goes after that row, the nearest one before it.
function lastRowAbove(anchors, comment) {
  let slot = -1;
  anchors.forEach((list, i) => {
    if (list.some((a) => a.side === comment.side && a.line < comment.line)) slot = i;
  });
  return slot;
}

// The drawn list: each row, with the comment box and the notes placed after their rows, and the size of
// every item. `draft` is the open comment box, or null. `lineRows` is the inline rows, used for the
// outdated check; in split mode the split rows have no plain lines, so pass the inline rows there.
export function layoutRows({ rows, split, comments, draft, rowHeight, conflictHeaderHeight = 28, width, codeX, charWidth, lineRows = rows }) {
  const lines = sideLines(lineRows);
  const anchors = rows.map((row) => anchorsOf(row, split));
  const rowOf = new Map();
  anchors.forEach((list, i) => {
    for (const a of list) {
      if (!rowOf.has(keyOf(a))) rowOf.set(keyOf(a), i);
    }
  });

  // Slot -1 is before the first row; slot i is after row i.
  const before = [];
  const after = rows.map(() => []);
  const slotItems = (slot) => (slot < 0 ? before : after[slot]);

  // The comment being edited is shown in the box, not as a note. The sort is stable, so notes on one
  // row keep their save order.
  const editing = draft ? draft.editing : null;
  const notes = comments.filter((c) => c.id !== editing).sort((a, b) => a.at - b.at);
  for (const comment of notes) {
    const slot = rowOf.get(keyOf(comment)) ?? lastRowAbove(anchors, comment);
    slotItems(slot).push({ type: "note", comment, outdated: isOutdated(comment, lines[comment.side]) });
  }

  // The form goes after the notes of its row. No matching row puts it first.
  if (draft) {
    const slot = rowOf.get(keyOf({ side: draft.side, line: Math.max(draft.start, draft.end) })) ?? -1;
    slotItems(slot).push({ type: "form", draft });
  }

  const items = [...before];
  rows.forEach((row, index) => {
    items.push({ type: "row", row, index });
    items.push(...after[index]);
  });

  const sizes = items.map((item) => {
    if (item.type === "row") return item.row.conflictIndex !== undefined ? conflictHeaderHeight : rowHeight;
    if (item.type === "form") return formHeight();
    return noteHeight(item.comment.body, width - codeX - GEOMETRY.padRight, charWidth);
  });
  return { items, sizes };
}

// The item under y, measured from the list's top with scroll included. Null past the end or above it.
export function itemAt(y, sizes) {
  if (y < 0) return null;
  let top = 0;
  for (let index = 0; index < sizes.length; index++) {
    if (y < top + sizes[index]) return { index, top };
    top += sizes[index];
  }
  return null;
}

// The buttons in the form row, in left-to-right order. Not editing: Cancel, Single, Review, on the
// right. Editing: Delete at codeX, then Cancel and Update on the right. Each box is in the form row's
// own coordinates.
export function formButtons(width, codeX, editing) {
  const y = formHeight() - GEOMETRY.boxPadY - GEOMETRY.button;
  const h = GEOMETRY.button;
  const names = editing ? ["update", "cancel"] : ["review", "single", "cancel"];
  const boxes = [];
  let x = width - GEOMETRY.padRight;
  for (const id of names) {
    x -= BUTTON_WIDTHS[id];
    boxes.push({ id, x, y, w: BUTTON_WIDTHS[id], h });
    x -= GEOMETRY.buttonGap;
  }
  boxes.reverse();
  if (editing) boxes.unshift({ id: "delete", x: codeX, y, w: BUTTON_WIDTHS.delete, h });
  return boxes;
}

// The id of the form button under (x, y) in the form row's coordinates, or null.
export function hitButton(x, y, width, codeX, editing) {
  const box = formButtons(width, codeX, editing).find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
  return box ? box.id : null;
}

// The draft grown to cover `line`, on the draft's own side only. A click on the other side returns the
// same draft, so the range stays on one side.
export function extendDraft(draft, side, line) {
  if (side !== draft.side) return draft;
  return {
    ...draft,
    start: Math.min(draft.start, draft.end, line),
    end: Math.max(draft.start, draft.end, line),
  };
}

// Whether the draft's range covers this side and line.
export function inDraft(draft, side, line) {
  return draft.side === side && line >= Math.min(draft.start, draft.end) && line <= Math.max(draft.start, draft.end);
}

// Every "SIDE:line" that a comment covers, from its first line to its last.
export function commentedLines(comments) {
  const set = new Set();
  for (const c of comments) {
    const first = c.start_line ?? c.line;
    for (let line = first; line <= c.line; line++) set.add(keyOf({ side: c.side, line }));
  }
  return set;
}
