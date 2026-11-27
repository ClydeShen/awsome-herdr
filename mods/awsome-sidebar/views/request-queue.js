// Which requests in a request table are new (docs/REQUIREMENTS.md §4.0). Pure, so tests/ can read it
// without Herdr. `table` is { requester: { n, ...body } }; `handled` is the owner's own record,
// { requester: last n handled }, and is updated here. An entry older than this copy's start (less a
// grace) is left over from an earlier session and is not replayed.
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
