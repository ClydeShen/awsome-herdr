import { svg } from "gpui-kit";
import { layout, settings } from "herdr";
import { fileIcon as packIcon } from "./file-icons.js";

export const NAME = "awsome-filetree";

export const codeFont = () => settings().font_family ?? "JetBrains Mono";

const ICON = (name) => `mods/${NAME}/${name}.svg`;
export const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;
export const ic = (name) => svg(UI(name)).size(14);
export const ROW = 22;
export const MSG = 22;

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

export const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const CHAR = 5.6;

export function summaryFit(parts, totalTexts, avail) {
  const counts = (letters) =>
    parts.reduce((a, [n, , word]) => a + (grouped(n).length + 1 + (letters ? 1 : word.length)) * CHAR, 0) + 10 * Math.max(0, parts.length - 1);
  const sums = totalTexts.length ? 10 + totalTexts.reduce((a, s) => a + s.length * CHAR, 0) + 10 * (totalTexts.length - 1) : 0;
  if (counts(false) + sums <= avail) return { letters: false, totals: true };
  if (counts(true) + sums <= avail) return { letters: true, totals: true };
  return { letters: true, totals: false };
}

export function frameLook() {
  let pane = null;
  const walk = (n) => {
    if (!n || pane) return;
    if (n.content?.tab && n.content.pane) pane = n.content.pane;
    for (const c of n.children ?? []) walk(c);
  };
  walk(layout());
  const radius = Number(pane?.radius ?? 6);
  return { radius: Math.max(0, Math.min(6, Number.isFinite(radius) ? radius : 6)), header: Math.max(26, Math.min(40, Number(pane?.header?.height) || 30)) };
}

export const VIEWS = [
  ["tree", "Tree (1)", "tree-structure"],
  ["search", "Search (2)", "magnifying-glass"],
];

export const iconOf = (table, path, dir, open, dark) => packIcon(table, path, { dir, open, light: !dark }) ?? ICON(dir ? "folder" : "file");

export const SEARCH_KIT = { P, ROW, UI, ic, iconOf, codeFont };
