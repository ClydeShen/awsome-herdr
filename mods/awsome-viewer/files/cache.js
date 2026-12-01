// Bounded instance-level LRU cache for recently viewed files in awsome-viewer.
// Nothing here imports Herdr or gpui-*, so node can test every function directly.

export function fileCacheKey(file) {
  return `${file?.on ?? ""}\0${file?.path ?? ""}`;
}

export function createLru(limit = 12) {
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
