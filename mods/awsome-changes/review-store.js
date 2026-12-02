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
