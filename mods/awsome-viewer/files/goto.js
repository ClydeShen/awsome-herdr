// A line request from another mod (a search result, say) as the editor's selection. Pure, no imports,
// so the tests can load it. Lines are 1-based; the range is [startChar, endChar] inside that line, in
// UTF-16 units, as the editor counts them.

// The request a copy keeps: the file it is for, the line and the range, and the request's number.
export const gotoOf = (req) => ({
  n: req.n,
  path: req.file.path,
  line: Number.isInteger(req.line) && req.line >= 1 ? req.line : null,
  range: Array.isArray(req.range) && req.range.length === 2 ? req.range : null,
});

// The selection for a line of text: the caret at the line's start when there is no range, else the
// range. A line past the end goes to the last line, as the Go to line bar does.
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
