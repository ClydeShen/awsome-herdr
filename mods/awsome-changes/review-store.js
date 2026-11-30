// Pure state, persistence, and agent-selection helpers for diff review comments (docs/REQUIREMENTS.md 4.10).
// Nothing here imports Herdr, so node can test every function directly.

// Comments belonging to one repo (and optional commit/target `on`, normalized with null).
export function commentsForRepo(comments, root, on) {
  const targetOn = on ?? null;
  return comments.filter((c) => c.root === root && (c.on ?? null) === targetOn);
}

// Comments belonging to one file in a repo.
export function commentsForFile(comments, root, on, path) {
  return commentsForRepo(comments, root, on).filter((c) => c.path === path);
}

// Count of comments per file path for one repo.
export function commentCountsByFile(comments, root, on) {
  const counts = new Map();
  for (const c of commentsForRepo(comments, root, on)) {
    counts.set(c.path, (counts.get(c.path) ?? 0) + 1);
  }
  return counts;
}

// Append a comment without mutating the input array.
export function addComment(comments, comment) {
  return [...comments, comment];
}

// Return a new array where the comment matching `id` has its trimmed `body`.
export function updateComment(comments, id, body) {
  const trimmed = body.trim();
  return comments.map((c) => (c.id === id ? { ...c, body: trimmed } : c));
}

// Return a new array without the comment matching `id`.
export function deleteComment(comments, id) {
  return comments.filter((c) => c.id !== id);
}

// Return a new array without any comments whose id is in `ids` (Array or Set).
export function removeComments(comments, ids) {
  const idSet = ids instanceof Set ? ids : new Set(ids);
  return comments.filter((c) => !idSet.has(c.id));
}

// Extract the joined source lines for a 1-based inclusive range [start, end].
export function codeForRange(lines, start, end) {
  const first = Math.min(start, end);
  const last = Math.max(start, end);
  return Array.from({ length: last - first + 1 }, (_, i) => lines[first - 1 + i] ?? "").join("\n");
}

// Pick the target agent in `spaceId`: preferred address first, then focused, then highest `seq`.
export function pickReviewAgent(agents, spaceId, preferredAddress) {
  const inSpace = agents.filter((a) => a.space === spaceId);
  if (inSpace.length === 0) return null;
  if (preferredAddress) {
    const preferred = inSpace.find((a) => a.address === preferredAddress);
    if (preferred) return preferred;
  }
  const focused = inSpace.find((a) => a.focused);
  if (focused) return focused;
  return inSpace.reduce((best, a) => (a.seq > best.seq ? a : best));
}

// Parse the `{ code, stdout, stderr }` result of `hc send --json`.
export function parseSendResult(result) {
  if (result.code !== 0) {
    return {
      ok: false,
      started: false,
      error: (result.stderr || result.stdout || "Failed to send review").trim(),
    };
  }
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch {
    return { ok: false, started: false, error: "Invalid response from hc send" };
  }
  if (!data || typeof data !== "object") {
    return { ok: false, started: false, error: "Invalid response from hc send" };
  }
  const started = Boolean(data.started);
  return {
    ok: started,
    started,
    error: started ? null : data.error || "Agent did not accept the message",
  };
}

// Toast title after sending one or more review comments to an agent.
export function sentToastTitle(count, name) {
  return count === 1 ? `Sent a comment to ${name}` : `Sent ${count} comments to ${name}`;
}

// Parse persisted JSON comments, discarding malformed payloads or invalid entries.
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
