import { DEFAULT_LAYOUT } from "./layout-config.js";

const CHAR_PX = 6.6;
const ICON_PX = 13;
const DOT_PX = 6;
const GAP_PX = 6;
const CHIP_PAD = 6;

export const BAR_PAD = 14;

export function gapBetween(a, b) {
  return a.native && b.native ? 10 : 4;
}

export function widthOf(entry, mode) {
  if (mode === "full" && Number.isFinite(entry.customWidth) && entry.customWidth > 0) {
    return entry.customWidth + CHIP_PAD * 2;
  }
  const text = mode === "icon" ? 0 : (entry.text ?? "").length * CHAR_PX;
  let icon = 0;
  if (entry.dot) icon = DOT_PX;
  else if (entry.icon) icon = ICON_PX;
  return icon + (icon && text ? GAP_PX : 0) + text + CHIP_PAD * 2;
}

export function normalizeArrangement(raw) {
  if (!raw || typeof raw !== "object") return null;
  const seen = new Set();
  const clean = (list) => {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const key of list) {
      if (typeof key !== "string" || !key || seen.has(key)) continue;
      seen.add(key);
      out.push(key);
    }
    return out;
  };
  const left = clean(raw.left);
  const right = clean(raw.right);
  return left.length || right.length ? { left, right } : null;
}

export function hasCustomArrangement(raw) {
  return normalizeArrangement(raw) !== null;
}

function resolveMeta(entry, defaults) {
  const spec = defaults[entry.key] ?? {};
  return {
    ...entry,
    side: spec.side ?? (entry.side === "right" ? "right" : "left"),
    order: spec.order ?? entry.order ?? 50,
    keep: spec.keep ?? entry.keep ?? 50,
    pin: spec.pin ?? Boolean(entry.pin),
  };
}

function sortSide(list, savedOrder) {
  const rank = new Map((savedOrder ?? []).map((key, index) => [key, index]));
  return list.slice().sort((a, b) => {
    const ra = rank.has(a.key) ? rank.get(a.key) : Infinity;
    const rb = rank.has(b.key) ? rank.get(b.key) : Infinity;
    if (ra !== rb) return ra - rb;
    return a.order - b.order || a.key.localeCompare(b.key);
  });
}

export function arrangeEntries(entries, arrangement, defaults = DEFAULT_LAYOUT) {
  const saved = normalizeArrangement(arrangement);
  const leftSet = new Set(saved?.left ?? []);
  const rightSet = new Set(saved?.right ?? []);
  const left = [];
  const right = [];
  for (const raw of entries) {
    const entry = resolveMeta(raw, defaults);
    let side = entry.side;
    if (leftSet.has(entry.key)) side = "left";
    else if (rightSet.has(entry.key)) side = "right";
    const placed = { ...entry, side };
    if (side === "right") right.push(placed);
    else left.push(placed);
  }
  const orderedLeft = sortSide(left, saved?.left);
  const orderedRight = sortSide(right, saved?.right);
  return { left: orderedLeft, right: orderedRight, all: [...orderedLeft, ...orderedRight] };
}

function mergedKeys(arrangedSide, savedSide) {
  const out = [...(savedSide ?? [])];
  const seen = new Set(out);
  for (const entry of arrangedSide) {
    if (seen.has(entry.key)) continue;
    seen.add(entry.key);
    out.push(entry.key);
  }
  return out;
}

export function moveEntry(entries, arrangement, sourceKey, target, defaults = DEFAULT_LAYOUT) {
  if (!sourceKey || !target || (target.side !== "left" && target.side !== "right")) return normalizeArrangement(arrangement);
  if (target.key === sourceKey) return normalizeArrangement(arrangement);
  const saved = normalizeArrangement(arrangement);
  const arranged = arrangeEntries(entries, saved, defaults);
  const left = mergedKeys(arranged.left, saved?.left).filter((k) => k !== sourceKey);
  const right = mergedKeys(arranged.right, saved?.right).filter((k) => k !== sourceKey);
  const dest = target.side === "right" ? right : left;
  if (target.key) {
    const index = dest.indexOf(target.key);
    if (index >= 0) dest.splice(index + (target.after ? 1 : 0), 0, sourceKey);
    else dest.push(sourceKey);
  } else if (target.after) {
    dest.push(sourceKey);
  } else {
    dest.unshift(sourceKey);
  }
  return { left, right };
}

export function resolveMagneticTarget({ leftKeys, rightKeys, dragKey, hoveredKey, hoveredSide, ratio, currentTarget }) {
  if (!dragKey || !hoveredKey || dragKey === hoveredKey) return currentTarget ?? null;
  const sideKeys = hoveredSide === "right" ? rightKeys : leftKeys;
  const dragIdx = sideKeys.indexOf(dragKey);
  const hoverIdx = sideKeys.indexOf(hoveredKey);
  if (dragIdx >= 0 && hoverIdx >= 0) {
    if (dragIdx < hoverIdx) {
      return ratio > 0.42 ? { side: hoveredSide, key: hoveredKey, after: true } : (currentTarget ?? null);
    }
    return ratio < 0.58 ? { side: hoveredSide, key: hoveredKey, after: false } : (currentTarget ?? null);
  }
  return { side: hoveredSide, key: hoveredKey, after: ratio > 0.5 };
}

export function shrink(left, right, avail) {
  const modes = new Map();
  const modeOf = (e) => modes.get(e.key) ?? "full";
  const shown = (list) => list.filter((e) => modeOf(e) !== "hidden");
  const sized = (list) => shown(list).reduce((sum, e, i, a) => sum + (i ? gapBetween(a[i - 1], e) : 0) + widthOf(e, modeOf(e)), 0);
  const fits = () => sized(left) + sized(right) <= avail;
  const byKeep = (list) => [...list].sort((a, b) => a.keep - b.keep);
  const compactable = (list) => byKeep(list.filter((e) => !e.pin));
  const steps = [];
  for (const e of compactable(right)) steps.push([e.key, e.icon ? "icon" : "hidden"]);
  for (const e of compactable(left)) steps.push([e.key, e.icon ? "icon" : "hidden"]);
  for (const e of compactable([...right, ...left]).filter((e) => e.icon)) steps.push([e.key, "hidden"]);
  for (const [key, to] of steps) {
    if (fits()) break;
    modes.set(key, to);
  }
  return modeOf;
}
