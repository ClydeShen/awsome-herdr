export function sameTarget(a, b) {
  if (!a || !b) return !a && !b;
  return a.kind === b.kind && a.id === b.id && a.after === b.after;
}

export function dragAgeMs(at, seen, now) {
  return now - Math.max(at, seen ?? 0);
}
