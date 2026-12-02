export const KEEP = 24;
const ELLIPSIS = "…";

export const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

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

export function trimPrefix(text, ranges, keep = KEEP) {
  const lead = text.length - text.trimStart().length;
  const firstAt = ranges.length ? Math.min(...ranges.map((r) => r[0])) : text.length;
  const strip = Math.min(lead, firstAt);
  text = text.slice(strip);
  ranges = ranges.map(([s, e]) => [s - strip, e - strip]);
  if (!ranges.length) return { text, ranges };
  const first = Math.min(...ranges.map((r) => r[0]));

  let cut = first,
    cols = 0;
  while (cut > 0) {
    let at = cut - 1;
    const low = text.charCodeAt(at);
    if (low >= 0xdc00 && low <= 0xdfff && at > 0) at -= 1;
    const w = wide(text.codePointAt(at)) ? 2 : 1;
    if (cols + w > keep) break;
    cols += w;
    cut = at;
  }
  if (cut === 0) return { text, ranges };
  const shift = ELLIPSIS.length - cut;
  return { text: ELLIPSIS + text.slice(cut), ranges: ranges.map(([s, e]) => [s + shift, e + shift]) };
}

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

export function summaryText({ count, files, truncated }, searching = false) {
  const where = files === 1 ? "in 1 file" : `in ${grouped(files)} files`;
  const hits = `${grouped(count)} ${count === 1 ? "result" : "results"} ${where}`;
  const text = truncated ? `${hits} · Results truncated` : hits;
  return searching ? `Searching… · ${text}` : text;
}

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
        tip: `${file.rel}:${m.line}\n${m.text.trim()}`,
      });
    });
  }
  return out;
}
