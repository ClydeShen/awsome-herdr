export function createScanCache({ max = 12, ttlMs = 1500, inFlightTtlMs = 15000 } = {}) {
  const entries = new Map();
  const inFlight = new Map();

  return {
    getFresh(key, now = Date.now(), minAt = 0) {
      const entry = entries.get(key);
      if (!entry) return null;
      if (now - entry.at > ttlMs || entry.at < minAt) return null;

      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },

    set(key, value, now = Date.now()) {
      if (entries.has(key)) entries.delete(key);
      entries.set(key, { value, at: now });
      if (entries.size > max) entries.delete(entries.keys().next().value);
    },

    coalesce(key, fn, now = Date.now()) {
      const pending = inFlight.get(key);
      if (pending && now - pending.at <= inFlightTtlMs) return pending.promise;
      const entry = { at: now, promise: null };
      entry.promise = Promise.resolve()
        .then(fn)
        .finally(() => {
          if (inFlight.get(key) === entry) inFlight.delete(key);
        });
      inFlight.set(key, entry);
      return entry.promise;
    },

    invalidate(key) {
      if (key === undefined) {
        entries.clear();
        inFlight.clear();
        return;
      }
      entries.delete(key);
      inFlight.delete(key);
    },

    size() {
      return entries.size;
    },
  };
}

export const sharedScanCache = createScanCache({ max: 12, ttlMs: 1500 });
export const sharedTopCache = createScanCache({ max: 20, ttlMs: 60000 });
