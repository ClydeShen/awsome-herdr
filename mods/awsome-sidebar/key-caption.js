// Shared byte-identical copy in each mod that uses it (scripts/ui-check.py SHARED).
// How a key binding is written as text: keyFor(action, mac) gives "Ctrl+Alt+Enter", or "⌘⇧G" on macOS.
import { keys as boundKeys } from "herdr";

const WORDS = {
  ctrl: "Ctrl",
  alt: "Alt",
  shift: "Shift",
  cmd: "Win",
  super: "Super",
  option: "Option",
  fn: "Fn",
  enter: "Enter",
  backspace: "Backspace",
  delete: "Delete",
  escape: "Esc",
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

const MAC_WORDS = {
  ctrl: "\u2303",
  alt: "\u2325",
  option: "\u2325",
  shift: "\u21e7",
  cmd: "\u2318",
};

export function keyParts(stroke) {
  if (!stroke) return [];
  if (stroke.endsWith("--")) return [...stroke.slice(0, -2).split("-"), "-"];
  return stroke.split("-");
}

function capWord(part, mac) {
  const lower = part.toLowerCase();
  if (mac && MAC_WORDS[lower]) return MAC_WORDS[lower];
  if (WORDS[lower]) return WORDS[lower];
  if (part.length === 1) return part.toUpperCase();
  return part[0].toUpperCase() + part.slice(1);
}

export function keyCaps(stroke, mac) {
  return keyParts(stroke).map((part) => capWord(part, mac));
}

export function formatKey(stroke, mac) {
  const parts = keyCaps(stroke, mac);
  return mac ? parts.join("") : parts.join("+");
}

// The key bound to an action, as people read it ("Ctrl+Alt+Enter", "⌘⇧G" on macOS).
export function keyFor(action, mac, options = {}) {
  const hit = (boundKeys() ?? []).find((k) => k.action === action && (!options.section || k.section === options.section));
  if (!hit) return null;
  return formatKey(hit.keys, mac);
}
