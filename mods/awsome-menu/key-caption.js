// Shared byte-identical copy in each mod that uses it (scripts/ui-check.py SHARED).
// How a key binding is written as text: keyFor(action, mac) gives "Ctrl+Alt+Enter", or "⌘⇧G" on macOS.
import { keys as boundKeys } from "herdr";

// The key bound to an action, as people read it ("Ctrl+Alt+Enter", "⌘⇧G" on macOS).
export function keyFor(action, mac) {
  const hit = (boundKeys() ?? []).find((k) => k.action === action);
  if (!hit) return null;
  const words = {
    ctrl: mac ? "⌃" : "Ctrl",
    alt: mac ? "⌥" : "Alt",
    shift: mac ? "⇧" : "Shift",
    cmd: "⌘",
    super: "Super",
    enter: "Enter",
    backspace: "Backspace",
    delete: "Delete",
    escape: "Esc",
    tab: "Tab",
    space: "Space",
  };
  const parts = hit.keys.split("-").map((p) => words[p] ?? (p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1)));
  return mac ? parts.join("") : parts.join("+");
}
