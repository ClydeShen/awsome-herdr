export const REQUEST_GRACE_MS = 5000;

export function newRequests(table, handled, startedAt) {
  const fresh = [];
  for (const [from, req] of Object.entries(table ?? {})) {
    const n = Number(req?.n);
    if (!Number.isFinite(n) || n < startedAt - REQUEST_GRACE_MS || n <= (handled[from] ?? 0)) continue;
    handled[from] = n;
    fresh.push(req);
  }
  return fresh;
}

export function withRequest(table, from, body, now = Date.now()) {
  const prev = table ?? {};
  const n = Math.max(now, (prev[from]?.n ?? 0) + 1);
  return { ...prev, [from]: { ...body, n } };
}
