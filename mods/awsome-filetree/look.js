// Shared look of the Files tree: names, drawing constants, icon helpers and the small pure helpers that several parts draw with.
// The mixins and main.js import from here; nothing in this file is mixed into FileTree.prototype.
import { svg } from "gpui-kit";
import { layout, settings } from "herdr";
import { fileIcon as packIcon } from "./file-icons.js";

export const NAME = "awsome-filetree";

// Names, paths and branches are set in the terminal font so O/0 and I/l/1 stay apart (docs/REQUIREMENTS.md §2.2).
export const codeFont = () => settings().font_family ?? "JetBrains Mono";

const ICON = (name) => `mods/${NAME}/${name}.svg`;
export const UI = (name) => `mods/awsome-icons/ui/${name}.svg`; // Phosphor, shared by every awsome-* mod
export const ic = (name) => svg(UI(name)).size(14);
export const ROW = 22; // VS Code's explorer row height
export const MSG = 22;

// docs/REQUIREMENTS.md §2.9: the frame Files and Changes share (design/tokens.json `panel`; C9).
export const PANEL = {
  header: 30,
  px: 10,
  gap: 8,
  text: 12,
  icon: 14,
  pad: 3,
  radius: 4,
  groupGap: 2,
  separator: 12,
  inset: 4,
  rowPx: 6,
  tree: 22,
  indent: 12,
  chevron: 12,
  fileIcon: 16,
  treeGap: 4,
  list: 28,
  title: 28,
  titleText: 11,
  body: 13,
  secondary: 11,
  delta: 64,
  half: 32,
  box: 84,
  boxPx: 10,
  boxPy: 7,
  button: 32,
  buttonRadius: 8,
  trigger: 30,
  end: 12,
  section: 12,
  line: 20,
};
const P = PANEL;

// "1,015": the runtime's toLocaleString adds no separators.
export const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
// A character of 11px interface text, estimated: measured about 5.4 (2026-11-27), 5.6 to be safe.
export const CHAR = 5.6;
// §2.9: the summary stays on one line, units 10 apart: the words, then git letters, then
// letters without the +N −N totals.
export function summaryFit(parts, totalTexts, avail) {
  const counts = (letters) =>
    parts.reduce((a, [n, , word]) => a + (grouped(n).length + 1 + (letters ? 1 : word.length)) * CHAR, 0) + 10 * Math.max(0, parts.length - 1);
  const sums = totalTexts.length ? 10 + totalTexts.reduce((a, s) => a + s.length * CHAR, 0) + 10 * (totalTexts.length - 1) : 0;
  if (counts(false) + sums <= avail) return { letters: false, totals: true };
  if (counts(true) + sums <= avail) return { letters: true, totals: true };
  return { letters: true, totals: false };
}

// ── the active setup's look ────────────────────────────────────────────────────────────
// Corners and header height follow the shown layout's pane frame, so the tree sits in
// whatever layout it is put in: square in a flush layout, rounded in a card layout.
export function frameLook() {
  let pane = null;
  const walk = (n) => {
    if (!n || pane) return;
    if (n.content?.tab && n.content.pane) pane = n.content.pane;
    for (const c of n.children ?? []) walk(c);
  };
  try {
    walk(layout());
  } catch {}
  const radius = Number(pane?.radius ?? 6);
  return { radius: Math.max(0, Math.min(6, Number.isFinite(radius) ? radius : 6)), header: Math.max(26, Math.min(40, Number(pane?.header?.height) || 30)) };
}

// The title row's view buttons (§2.9): the id, the tooltip (with its key, 1 and 2) and the icon. The
// group shows from two views on. Recent is gone (it showed only what Claude Code's hook reported).
export const VIEWS = [
  ["tree", "Tree (1)", "tree-structure"],
  ["search", "Search (2)", "magnifying-glass"],
];

// File and folder icons: Material Icon Theme, read from the awsome-icons mod by file-icons.js
// (the same matching VS Code uses). Without that mod, the plain file and folder pictures here.
export const iconOf = (table, path, dir, open, dark) => packIcon(table, path, { dir, open, light: !dark }) ?? ICON(dir ? "folder" : "file");
// What the Search view draws with (search-view.js takes it as H, as editrow.js does).
export const SEARCH_KIT = { P, ROW, UI, ic, iconOf, codeFont };
