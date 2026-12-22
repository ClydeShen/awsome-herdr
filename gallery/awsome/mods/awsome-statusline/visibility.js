export const RESET_LAYOUT_CHOICE = "__reset_layout__";

export function hiddenOf(value) {
  return Array.isArray(value) ? value : [];
}

export function toggleHidden(list, key) {
  const base = hiddenOf(list);
  return base.includes(key) ? base.filter((k) => k !== key) : [...base, key];
}

export function visibilityChoices(entries, hidden) {
  const off = hiddenOf(hidden);
  return entries.map((e) => ({ id: e.key, label: e.name ?? e.key, checked: !off.includes(e.key) }));
}

export function statusMenuChoices(entries, hidden, customLayout) {
  const base = visibilityChoices(entries, hidden);
  if (!customLayout) return base;
  return [...base, "-", { id: RESET_LAYOUT_CHOICE, label: "Reset layout" }];
}
