import { codeSize } from "./ui.js";

const CHAR_WIDTH = 0.62; // Of the code font's size, to size the sideways scroll.
const LINE_COLUMNS = 6; // The number column and a margin, in the same units.
const rowHeight = () => Math.round(codeSize() * 1.6);
const REMOVED_ROW = 8;
const COLOR_CHARS = 4000;
const COLOR_TICK_MS = 16;
const DRAFT_MS = 1000;
const CURSOR_MS = 250;

// The operation bar: Herdr's changes mod commit bar (p 10, gap 8, 32px input radius 8, text 12), label as its prompt's (11.5 dim); docs/REQUIREMENTS.md section 4.8.
const LINE_BAR = { pad: 10, gap: 8, input: 32, radius: 8, text: 12, label: 11.5, button: 14 };

// The editor's items on the status bar (docs/REQUIREMENTS.md section 4.9). Only the viewer whose
// editor had focus last is active, and only it lists items or handles their clicks.
const ACTIVE = "awsome-viewer.active";
const STATUS = "awsome-statusline.items";
const CLICK = "awsome-statusline.click";
const ITEM_PREFIX = "awsome-viewer.";
const INDENT_ICON = "mods/awsome-viewer/icons/text-indent.svg";
const WRAP_ICON = "mods/awsome-viewer/icons/arrow-u-down-left.svg";
const READ_ONLY_ICON = "mods/awsome-viewer/icons/pencil-simple-slash.svg";

export {
  CHAR_WIDTH,
  LINE_COLUMNS,
  rowHeight,
  REMOVED_ROW,
  COLOR_CHARS,
  COLOR_TICK_MS,
  DRAFT_MS,
  CURSOR_MS,
  LINE_BAR,
  ACTIVE,
  STATUS,
  CLICK,
  ITEM_PREFIX,
  INDENT_ICON,
  WRAP_ICON,
  READ_ONLY_ICON,
};
