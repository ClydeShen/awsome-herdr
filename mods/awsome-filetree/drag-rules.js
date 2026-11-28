// Pure rules for dragging files in the Files tree (docs/REQUIREMENTS.md §4.4, "拖拽移动的完整规格").
// No herdr import, so tests/filetree can run them under node. Paths are relative to the root, "/" separated.
import { dirOf, baseOf } from "./util.js";

export const START_PX = 6; // a press must move this far before it is a drag (§2.6)
export const EXPAND_MS = 600; // a collapsed folder under the pointer opens after this long
export const CHIP_OFFSET = 12; // the chip sits this far right and below the pointer
export const CLICK_QUIET_MS = 300; // the click that ends a drag does not count as a click

// The row under a point of the list: `localY` is below the list's top edge, `offsetY` how far the list
// has scrolled, both in layout px. Rows are all `rowHeight` tall. -1 means no row (below the last one).
export function rowAt(localY, offsetY, rowHeight, count) {
  const y = localY + offsetY;
  const inside = y >= 0;
  if (!inside) return -1;
  const i = Math.floor(y / rowHeight);
  return i < count ? i : -1;
}

// The folder a drop lands in: a folder row is itself, a file row is the folder it sits in, and the blank
// space under the rows (`row` null) is the root, "".
export function dropTarget(row) {
  if (!row) return "";
  return row.e?.dir ? row.rel : dirOf(row.rel);
}

// The folder row the pointer is on, when it is collapsed (the one that opens after EXPAND_MS), else null.
export function hoverFolder(row) {
  return row?.e?.dir && !row.open ? row.rel : null;
}

// The dragged items without the ones inside another dragged folder: that folder moves them with it.
export function topItems(items) {
  return items.filter((rel) => !items.some((other) => other !== rel && rel.startsWith(other + "/")));
}

// Whether the dragged items can go into `target`: not onto an item or into a dragged folder, and not when
// every item is already in `target` (a drop back where it was is a cancel, not a move).
export function canDrop(items, target) {
  for (const rel of items) {
    if (target === rel || target.startsWith(rel + "/")) return false;
  }
  return items.some((rel) => dirOf(rel) !== target);
}

// Where an item lands when dropped in `target` (the root is "").
export function destOf(itemRel, targetRel) {
  return targetRel ? `${targetRel}/${baseOf(itemRel)}` : baseOf(itemRel);
}

// The text on the chip that follows the pointer: the name of one item, or "3 items".
export function chipLabel(items) {
  return items.length > 1 ? `${items.length} items` : baseOf(items[0]);
}
