// Shared byte-identical bounded LRU helper (scripts/ui-check.py SHARED).
export function createLru(limit = 20) {
  const map = new Map();
  return {
    get(key) {
      if (!map.has(key)) return null;
      const value = map.get(key);
      map.delete(key);
      map.set(key, value);
      return value;
    },
    set(key, value) {
      if (map.has(key)) map.delete(key);
      map.set(key, value);
      if (map.size > limit) map.delete(map.keys().next().value);
    },
    delete(key) {
      map.delete(key);
    },
    size() {
      return map.size;
    },
  };
}
