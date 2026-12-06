import { codeSize } from "./ui.js";

const CHAR_WIDTH = 0.62;
const LINE_COLUMNS = 6;
const rowHeight = () => Math.round(codeSize() * 1.6);
const REMOVED_ROW = 8;
const COLOR_CHARS = 4000;
const COLOR_TICK_MS = 16;
const DRAFT_MS = 1000;
const CURSOR_MS = 250;

const LINE_BAR = { pad: 10, gap: 8, input: 32, radius: 8, text: 12, label: 11.5, button: 14 };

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
