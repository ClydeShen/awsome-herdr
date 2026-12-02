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
