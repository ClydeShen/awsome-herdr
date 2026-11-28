// Pure rules for toolbar-action drags, kept apart from drags.js so node tests can load them.

// Two drop targets name the same place when kind, id and side match. Bounds are left out: they are
// the hit area and move with the layout, not with the pointer.
export function sameTarget(a, b) {
  if (!a || !b) return !a && !b;
  return a.kind === b.kind && a.id === b.id && a.after === b.after;
}

// Milliseconds since a shared drag was last alive. `at` is the record's last write; `seen` is the
// last pointer move this copy handled while the drag was active (moves no longer write the record).
export function dragAgeMs(at, seen, now) {
  return now - Math.max(at, seen ?? 0);
}
