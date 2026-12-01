// Bounded instance-level LRU cache for parsed diff content in awsome-changes.
// Nothing here imports Herdr or gpui-*, so node can test every function directly.
import { createLru } from "../lru.js";

export { createLru };

export function diffCacheKey({ root, on, path, scope, commit, full }) {
  const ref = commit ? `${commit.hash ?? ""}:${commit.base ?? ""}:${commit.stashRef ?? ""}` : "";
  return [on ?? "", root ?? "", path ?? "", scope ?? "", ref, full ? "1" : "0"].join("\0");
}

export function diffFingerprint(content) {
  if (!content) return "";
  if (content.conflict) {
    const inline = content.conflict.inline ?? [];
    const last = inline[inline.length - 1]?.text ?? "";
    return `c:${content.conflict.count}:${inline.length}:${content.resultRows?.length ?? 0}:${last}`;
  }
  const lines = content.lines ?? [];
  const first = lines[0] ?? "";
  const last = lines[lines.length - 1] ?? "";
  return `l:${lines.length}:${content.freshLines ?? 0}:${first}:${last}`;
}
