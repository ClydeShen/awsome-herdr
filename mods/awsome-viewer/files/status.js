// The status bar's write rule, kept apart from the view so it can be tested. Writing the items
// re-draws every mod (docs/REQUIREMENTS.md section 4.0, rule 2), so a burst of key presses is
// written as one write per gap, and an unchanged list is not written at all.
//
// state: { last, lastAt, pending, armed }. `last` is the JSON of the items last written.

// Returns what to write now (or null) and how long until a one-shot timer should write the pending
// items (or null when no timer needs arming). Clearing ([]) is always written at once and drops a
// pending write.
export function planStatusWrite(state, items, now, minGapMs = 150) {
  const key = JSON.stringify(items);
  if (key === state.last) {
    // The newest items are the ones already shown, so an older pending write must not overwrite them.
    state.pending = null;
    return { write: null, armMs: null };
  }
  if (items.length === 0 || state.lastAt + minGapMs <= now) {
    state.last = key;
    state.lastAt = now;
    state.pending = null;
    return { write: items, armMs: null };
  }
  state.pending = items;
  if (state.armed) return { write: null, armMs: null };
  state.armed = true;
  return { write: null, armMs: state.lastAt + minGapMs - now };
}

// Called when the armed timer fires: the pending items to write now, or null when nothing is pending.
export function flushStatus(state, now) {
  state.armed = false;
  const items = state.pending;
  state.pending = null;
  if (!items) return null;
  state.last = JSON.stringify(items);
  state.lastAt = now;
  return items;
}
