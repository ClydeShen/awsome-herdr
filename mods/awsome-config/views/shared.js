// Names shared by main.js and the views/ mixins: the shortcut recorder's keys and helpers, the
// dialog's sizes and icon paths, and the Installed page's constants.
// ── Shortcut recorder (docs/REQUIREMENTS.md 3, design/conventions.json key-recording) ──
// Press the keys once; they show as keycaps (shadcn Kbd). Keys Herdr already binds never reach a
// focused view, so CAPTURE, a keys.json section that only applies while this dialog has focus,
// hands every bound key to this mod as "cap:<key>"; when not recording, the key's own action runs.
export const CAPTURE = "mod:awsome-config";
export const RESERVED = "ctrl-alt-shift-escape"; // Herdr's emergency reset
export const MODIFIERS = ["ctrl", "alt", "shift", "cmd", "fn", "control", "platform", "function"];
export const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export const keyParts = (stroke) => (!stroke ? [] : stroke.endsWith("--") ? [...stroke.slice(0, -2).split("-"), "-"] : stroke.split("-"));
export const bareKey = (stroke) => !keyParts(stroke).some((p) => p === "ctrl" || p === "alt" || p === "cmd");
const WORDS = {
  ctrl: "Ctrl",
  alt: "Alt",
  shift: "Shift",
  cmd: "Win",
  fn: "Fn",
  enter: "Enter",
  escape: "Esc",
  backspace: "Backspace",
  delete: "Delete",
  tab: "Tab",
  space: "Space",
  up: "\u2191",
  down: "\u2193",
  left: "\u2190",
  right: "\u2192",
  home: "Home",
  end: "End",
  pageup: "PgUp",
  pagedown: "PgDn",
};
const MAC_WORDS = { ctrl: "\u2303", alt: "\u2325", shift: "\u21e7", cmd: "\u2318" };
export function keyCaps(stroke, mac) {
  return keyParts(stroke).map((p) => (mac && MAC_WORDS[p]) || WORDS[p] || (p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1)));
}
export const actionName = (a) => (isPlainObject(a) ? a.command : String(a ?? ""));

// The dialog's look (design/tokens.json settings; docs/REQUIREMENTS.md 3): grouped bordered cards
// after shadcn Item/Field and macOS / Windows 11 Settings, icon buttons, one reset column.
export const S = {
  navWidth: 200,
  navInset: 8,
  navRow: 28,
  navGap: 4,
  navLabel: 32,
  pagePadX: 28,
  pagePadY: 8,
  headerRow: 32,
  headingIndent: 16,
  sectionGap: 24,
  sectionTitle: 11,
  sectionTitleGap: 8,
  cardRadius: 10,
  rowPadY: 12,
  rowPadX: 16,
  rowGap: 16,
  titleText: 13,
  descText: 12,
  descLine: 18,
  titleDescGap: 6,
  iconButton: 24,
  icon: 16,
  iconRadius: 6,
  changedDot: 6,
  resetSlot: 24,
};
export const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;

export const I = (name) => `mods/awsome-config/icons/${name}.svg`;

// The Installed page's place in the list; no mod folder can have this name.
export const INSTALLED = "*installed";
export const USE = { layout: "In this layout", key: "Opens by key" };
export const INSTALLED_TABS = { yours: "Yours", herdr: "Herdr's" };
