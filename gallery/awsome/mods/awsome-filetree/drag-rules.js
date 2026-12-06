import { dirOf, baseOf } from "./util.js";

export const START_PX = 6;
export const EXPAND_MS = 600;
export const CHIP_OFFSET = 12;

export function rowAt(localY, offsetY, rowHeight, count) {
  const y = localY + offsetY;
  const inside = y >= 0;
  if (!inside) return -1;
  const i = Math.floor(y / rowHeight);
  return i < count ? i : -1;
}

export function dropTarget(row) {
  if (!row) return "";
  return row.e?.dir ? row.rel : dirOf(row.rel);
}

export function hoverFolder(row) {
  return row?.e?.dir && !row.open ? row.rel : null;
}

export function topItems(items) {
  return items.filter((rel) => !items.some((other) => other !== rel && rel.startsWith(other + "/")));
}

export function canDrop(items, target) {
  for (const rel of items) {
    if (target === rel || target.startsWith(rel + "/")) return false;
  }
  return items.some((rel) => dirOf(rel) !== target);
}

export function destOf(itemRel, targetRel) {
  return targetRel ? `${targetRel}/${baseOf(itemRel)}` : baseOf(itemRel);
}

export function coversTarget(fold, path, targetAbs) {
  const norm = (s) => {
    const n = s.replaceAll("\\", "/");
    const cut = n.endsWith("/") ? n.slice(0, -1) : n;
    return fold ? cut.toLowerCase() : cut;
  };
  const p = norm(path),
    t = norm(targetAbs);
  return t === p || t.startsWith(p + "/");
}

export function chipLabel(items) {
  return items.length > 1 ? `${items.length} items` : baseOf(items[0]);
}
