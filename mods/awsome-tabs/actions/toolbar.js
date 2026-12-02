import { findLayoutNode } from "../layout.js";

export { findLayoutNode };

export function toolbarPreferences(value) {
  const ids = (items) => (Array.isArray(items) ? [...new Set(items.filter((id) => typeof id === "string"))] : []);
  return { hidden: ids(value?.hidden), order: ids(value?.order) };
}

function arrangedActions(entries, preferences) {
  const { order } = toolbarPreferences(preferences);
  const rank = new Map(order.map((id, index) => [id, index]));

  return entries.slice().sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
}

export function toolbarPartition(entries, preferences, limit) {
  const saved = toolbarPreferences(preferences);
  const visible = arrangedActions(entries, saved)
    .filter((entry) => !saved.hidden.includes(entry.id))
    .slice(0, Math.max(0, limit));

  const visibleIDs = new Set(visible.map((entry) => entry.id));
  const overflow = entries
    .filter((entry) => !visibleIDs.has(entry.id))
    .sort(
      (a, b) =>
        String(a.label ?? a.id).localeCompare(String(b.label ?? b.id), undefined, {
          sensitivity: "base",
        }) || a.id.localeCompare(b.id),
    );
  return { visible, overflow };
}

export function hideToolbarAction(preferences, id) {
  const saved = toolbarPreferences(preferences);
  return { ...saved, hidden: [...new Set([...saved.hidden, id])] };
}

export function placeToolbarAction(entries, preferences, id, target = null, after = false) {
  const saved = toolbarPreferences(preferences);
  if (target === id) return { ...saved, hidden: saved.hidden.filter((item) => item !== id) };
  const order = arrangedActions(entries, saved)
    .map((entry) => entry.id)
    .filter((item) => item !== id);
  const index = target ? order.indexOf(target) : 0;
  order.splice(index < 0 ? order.length : index + (target && after ? 1 : 0), 0, id);
  return { hidden: saved.hidden.filter((item) => item !== id), order };
}

export function tabMoveIndex(tabs, sourceID, targetID, after) {
  const from = tabs.findIndex((tab) => tab.id === sourceID);
  const target = tabs.findIndex((tab) => tab.id === targetID);
  if (from < 0 || target < 0) return null;
  const boundary = target + (after ? 1 : 0);

  const destination = boundary - (from < boundary ? 1 : 0);
  return destination === from ? null : destination + 1;
}

export function requiredMod(button, root) {
  if (button?.when?.mod) return button.when.mod;
  if (!button?.when?.node) return null;
  const node = findLayoutNode(root, button.when.node);
  return node?.mod ?? node?.content?.mod ?? null;
}

export function isButtonShown(button, root, installed = null) {
  if (!button?.when) return true;
  if (button.when.node) {
    const node = findLayoutNode(root, button.when.node);
    if (!node || node.hidden) return false;
  }
  const mod = requiredMod(button, root);
  if (mod && mod.startsWith("awsome-") && installed !== null) return installed.has(mod);
  return true;
}

export function sameTarget(a, b) {
  if (!a || !b) return !a && !b;
  return a.kind === b.kind && a.id === b.id && a.after === b.after;
}

export function dragAgeMs(at, seen, now) {
  return now - Math.max(at, seen ?? 0);
}
