import { keyParts, keyCaps } from "../key-caption.js";

export { keyParts, keyCaps };
export const CAPTURE = "mod:awsome-config";
export const RESERVED = "ctrl-alt-shift-escape";
export const MODIFIERS = ["ctrl", "alt", "shift", "cmd", "fn", "control", "platform", "function"];
export const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export const bareKey = (stroke) => !keyParts(stroke).some((p) => p === "ctrl" || p === "alt" || p === "cmd");
export const actionName = (a) => (isPlainObject(a) ? a.command : String(a ?? ""));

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

export const INSTALLED = "*installed";
export const USE = { layout: "In this layout", key: "Opens by key" };
export const INSTALLED_TABS = { yours: "Yours", herdr: "Herdr's" };
