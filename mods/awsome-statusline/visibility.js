// Which status bar items show (docs/REQUIREMENTS.md §4.9 "显示哪些项"). Pure helpers: the bar keeps
// the hidden keys ("<mod>.<id>", natives "machine", "branch", "agents", "palette") in
// shared("awsome-statusline.hidden") and only awsome-statusline writes that key.

// The stored value as a list; anything else (missing, or not an array) is "nothing hidden".
export function hiddenOf(value) {
  return Array.isArray(value) ? value : [];
}

// The list with key added when it is absent and removed when it is present.
export function toggleHidden(list, key) {
  const base = hiddenOf(list);
  return base.includes(key) ? base.filter((k) => k !== key) : [...base, key];
}

// The menu's choices for every item on the bar, in bar order. entries are { key, name }; a
// hidden item is still listed, unchecked. label falls back to the key.
export function visibilityChoices(entries, hidden) {
  const off = hiddenOf(hidden);
  return entries.map((e) => ({ id: e.key, label: e.name ?? e.key, checked: !off.includes(e.key) }));
}
