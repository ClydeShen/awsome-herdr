// Bounded instance-level LRU cache for recently viewed files in awsome-viewer.
// Nothing here imports Herdr or gpui-*, so node can test every function directly.
import { createLru } from "../lru.js";

export { createLru };

export function fileCacheKey(file) {
  return `${file?.on ?? ""}\0${file?.path ?? ""}`;
}
