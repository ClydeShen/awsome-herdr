export const gotoOf = (req) => ({
  n: req.n,
  path: req.file.path,
  line: Number.isInteger(req.line) && req.line >= 1 ? req.line : null,
  range: Array.isArray(req.range) && req.range.length === 2 ? req.range : null,
});

export function gotoSelection(text, line, range) {
  if (!Number.isInteger(line) || line < 1) return null;
  const lines = text.split("\n");
  const n = Math.min(line, lines.length);
  const start = lines.slice(0, n - 1).reduce((sum, l) => sum + l.length + 1, 0);
  const length = lines[n - 1].length;
  if (!range) return { start, end: start };
  const clamp = (x) => Math.min(Math.max(Number(x) || 0, 0), length);
  return { start: start + clamp(range[0]), end: start + clamp(range[1]) };
}

export function planGoto({ entry, currentPath, viewerPath, previewing, hasCode, text }) {
  const g = entry?.goto;
  if (!g || g.n <= (entry.gotoDone ?? 0)) return { action: "idle" };
  if ((entry.file ?? viewerPath)?.path !== g.path) return { action: "drop", done: g.n };
  if (currentPath !== g.path || (!previewing && (!hasCode || text === undefined))) return { action: "wait" };
  if (!previewing && g.line) return { action: "select", done: g.n, selection: gotoSelection(text, g.line, g.range) };
  return { action: "done", done: g.n };
}
