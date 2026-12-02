import { createLru } from "../lru.js";

export { createLru };

export function fileCacheKey(file) {
  return `${file?.on ?? ""}\0${file?.path ?? ""}`;
}
