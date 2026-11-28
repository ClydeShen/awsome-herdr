// The Search view's rows and highlights, pure (docs/REQUIREMENTS.md §4.7 3): no herdr import, so the
// node tests load it. search-view.js builds the rows once per result and draws them.

// Columns kept before the first match of a line (a wide character such as Chinese counts 2, as it takes
// two columns in the monospace font); more is cut from the left, with a leading "…".
export const KEEP = 24;
const ELLIPSIS = "…";

// "1,015": the runtime's toLocaleString adds no separators.
export const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

// East Asian wide and fullwidth characters (CJK, Hangul, kana, fullwidth forms) and emoji take two columns.
const wide = (cp) =>
  (cp >= 0x1100 && cp <= 0x115f) ||
  (cp >= 0x2e80 && cp <= 0xa4cf) ||
  (cp >= 0xac00 && cp <= 0xd7a3) ||
  (cp >= 0xf900 && cp <= 0xfaff) ||
  (cp >= 0xfe30 && cp <= 0xfe4f) ||
  (cp >= 0xff00 && cp <= 0xff60) ||
  (cp >= 0xffe0 && cp <= 0xffe6) ||
  (cp >= 0x1f300 && cp <= 0x1faff) ||
  (cp >= 0x20000 && cp <= 0x3fffd);

// The line's text without its leading whitespace (VS Code's search results do the same), and the part
// before its first match cut to KEEP columns. The ranges move with the text.
export function trimPrefix(text, ranges, keep = KEEP) {
  const lead = text.length - text.trimStart().length;
  const firstAt = ranges.length ? Math.min(...ranges.map((r) => r[0])) : text.length;
  const strip = Math.min(lead, firstAt);
  text = text.slice(strip);
  ranges = ranges.map(([s, e]) => [s - strip, e - strip]);
  if (!ranges.length) return { text, ranges };
  const first = Math.min(...ranges.map((r) => r[0]));
  // Walk back from the match, adding up columns, to the first unit that still fits.
  let cut = first,
    cols = 0;
  while (cut > 0) {
    let at = cut - 1;
    const low = text.charCodeAt(at);
    if (low >= 0xdc00 && low <= 0xdfff && at > 0) at -= 1; // the whole surrogate pair, never half
    const w = wide(text.codePointAt(at)) ? 2 : 1;
    if (cols + w > keep) break;
    cols += w;
    cut = at;
  }
  if (cut === 0) return { text, ranges };
  const shift = ELLIPSIS.length - cut;
  return { text: ELLIPSIS + text.slice(cut), ranges: ranges.map(([s, e]) => [s + shift, e + shift]) };
}

// The text in pieces, each marked when it is a match: the highlight draws the marked ones. Empty ranges
// and ranges that overlap an earlier one are skipped.
export function segmentsOf(text, ranges) {
  const out = [];
  let at = 0;
  const sorted = ranges.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  for (const [s, e] of sorted) {
    if (s < at) continue;
    if (s > at) out.push({ text: text.slice(at, s), hit: false });
    out.push({ text: text.slice(s, e), hit: true });
    at = e;
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false });
  return out;
}

// The summary line: "12 results in 4 files", singular for one; " · Results truncated" after it when cut.
export function summaryText({ count, files, truncated }, searching = false) {
  const where = files === 1 ? "in 1 file" : `in ${grouped(files)} files`;
  const hits = `${grouped(count)} ${count === 1 ? "result" : "results"} ${where}`;
  const text = truncated ? `${hits} · Results truncated` : hits;
  return searching ? `Searching… · ${text}` : text;
}

// The flat list the view draws: the summary (when there are results), then each file, then its matches
// unless the file is collapsed. Keys are unique: "s:summary", "f:<rel>", "m:<rel>:<line>:<index>".
// A file row's name and folder are split at the last "/"; a match row carries the first match's range
// (the viewer's line request) and its highlight segments, built here, not while drawing.
export function buildRows(res, collapsed = new Set()) {
  const out = [];
  if (!res || !res.count) return out;
  out.push({ key: "s:summary", kind: "summary", count: res.count, files: res.files.length, truncated: res.truncated });
  for (const file of res.files) {
    const open = !collapsed.has(file.rel);
    const cut = file.rel.lastIndexOf("/");
    out.push({
      key: `f:${file.rel}`,
      kind: "file",
      rel: file.rel,
      name: file.rel.slice(cut + 1),
      folder: cut < 0 ? "" : file.rel.slice(0, cut),
      count: file.matches.length,
      open,
    });
    if (!open) continue;
    file.matches.forEach((m, i) => {
      const shown = trimPrefix(m.text, m.ranges);
      out.push({
        key: `m:${file.rel}:${m.line}:${i}`,
        kind: "match",
        rel: file.rel,
        line: m.line,
        range: m.ranges[0] ?? null,
        segments: segmentsOf(shown.text, shown.ranges),
        tip: `${file.rel}:${m.line}`,
      });
    });
  }
  return out;
}
