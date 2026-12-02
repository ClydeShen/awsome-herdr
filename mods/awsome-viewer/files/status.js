export function planStatusWrite(state, items, now, minGapMs = 150) {
  const key = JSON.stringify(items);
  if (key === state.last) {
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

export function flushStatus(state, now) {
  state.armed = false;
  const items = state.pending;
  state.pending = null;
  if (!items) return null;
  state.last = JSON.stringify(items);
  state.lastAt = now;
  return items;
}
