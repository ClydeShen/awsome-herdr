import { parseSendResult as parseAgentSendResult, pickAgent } from "./agent-send.js";

export function commentsForRepo(comments, root, on) {
  const targetOn = on ?? null;
  return comments.filter((c) => c.root === root && (c.on ?? null) === targetOn);
}

export function commentsForFile(comments, root, on, path) {
  return commentsForRepo(comments, root, on).filter((c) => c.path === path);
}

export function commentCountsByFile(comments, root, on) {
  const counts = new Map();
  for (const c of commentsForRepo(comments, root, on)) {
    counts.set(c.path, (counts.get(c.path) ?? 0) + 1);
  }
  return counts;
}

export function addComment(comments, comment) {
  return [...comments, comment];
}

export function updateComment(comments, id, body) {
  const trimmed = body.trim();
  return comments.map((c) => (c.id === id ? { ...c, body: trimmed } : c));
}

export function deleteComment(comments, id) {
  return comments.filter((c) => c.id !== id);
}

export function removeComments(comments, ids) {
  const idSet = ids instanceof Set ? ids : new Set(ids);
  return comments.filter((c) => !idSet.has(c.id));
}

export function codeForRange(lines, start, end) {
  const first = Math.min(start, end);
  const last = Math.max(start, end);
  return Array.from({ length: last - first + 1 }, (_, i) => lines[first - 1 + i] ?? "").join("\n");
}

export function pickReviewAgent(agents, spaceId, preferredAddress) {
  return pickAgent(agents, spaceId, preferredAddress);
}

export function parseSendResult(result) {
  return parseAgentSendResult(result, "Failed to send review");
}

export function sentToastTitle(count, name) {
  return count === 1 ? `Sent a comment to ${name}` : `Sent ${count} comments to ${name}`;
}

export function parseSavedComments(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((c) => c && typeof c.id === "string" && typeof c.path === "string");
  } catch {
    return [];
  }
}
