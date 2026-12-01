// Bounded, TTL-scoped cross-instance scan cache for awsome-changes.
// Herdr runs each mod source version once and shares module scope across copies
// (docs/RULES.md: "模块代码每个源码版本只运行一次、被所有副本共享"), so module-level
// caches let multiple sidebar copies share one Git scan without touching globalThis.

export function createScanCache({ max = 12, ttlMs = 1500 } = {}) {
  const entries = new Map();
  const inFlight = new Map();

  return {
    getFresh(key, now = Date.now(), minAt = 0) {
      const entry = entries.get(key);
      if (!entry) return null;
      if (now - entry.at > ttlMs || entry.at < minAt) return null;
      // Promote on hit to preserve LRU eviction order.
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },

    set(key, value, now = Date.now()) {
      if (entries.has(key)) entries.delete(key);
      entries.set(key, { value, at: now });
      if (entries.size > max) entries.delete(entries.keys().next().value);
    },

    coalesce(key, fn) {
      const pending = inFlight.get(key);
      if (pending) return pending;
      const promise = Promise.resolve()
        .then(fn)
        .finally(() => {
          inFlight.delete(key);
        });
      inFlight.set(key, promise);
      return promise;
    },

    invalidate(key) {
      if (key === undefined) {
        entries.clear();
        return;
      }
      entries.delete(key);
    },

    size() {
      return entries.size;
    },
  };
}

export const sharedScanCache = createScanCache({ max: 12, ttlMs: 1500 });
export const sharedTopCache = createScanCache({ max: 20, ttlMs: 60000 });
