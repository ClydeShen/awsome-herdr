// The content search's parsers, pure: rg --json and git grep -z output, the byte-to-character
// offsets, and the matcher that finds ranges for git's lines. No herdr import, so the node tests can
// load it; search-engine.js runs the commands and calls these.

// rg's submatch offsets are UTF-8 bytes into the line; the editor and the highlight use UTF-16 code
// units. One pass over the text, for any number of offsets (in any order). An offset inside a character
// moves to the next one.
export function byteToCharOffsets(text, byteOffsets) {
  const want = byteOffsets;
  const order = want.map((_, i) => i).sort((x, y) => want[x] - want[y]);
  const out = Array.from({ length: want.length });
  let byte = 0;
  let char = 0;
  let k = 0;
  for (const ch of text) {
    while (k < order.length && want[order[k]] <= byte) out[order[k++]] = char;
    const cp = ch.codePointAt(0);
    byte += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    char += ch.length;
  }
  while (k < order.length) out[order[k++]] = char;
  return out;
}

// rg's paths come with "./" (searching "."), and with backslashes on Windows.
export function normalizeRel(path) {
  let s = path.split(String.fromCharCode(92)).join("/");
  while (s.startsWith("./")) s = s.slice(2);
  return s;
}

// The first line of a command's stderr: what a failed search shows.
export function firstLine(stderr) {
  return (
    String(stderr ?? "")
      .split("\n")
      .find((l) => l.trim())
      ?.trim() ?? "Search failed"
  );
}

// The sh wrapper ends its output with "__RG_EXIT__ <code>" (rg's own status, which the pipe hides).
// Missing: head cut the output before rg finished, so the result is truncated.
export const EXIT_MARK = "__RG_EXIT__ ";
export function takeExit(stdout) {
  const at = stdout.lastIndexOf(EXIT_MARK);
  if (at < 0 || (at > 0 && stdout[at - 1] !== "\n")) return { body: stdout, code: null };
  const code = Number.parseInt(stdout.slice(at + EXIT_MARK.length), 10);
  return { body: stdout.slice(0, at), code: Number.isNaN(code) ? null : code };
}

// The matcher for git's lines (and the ranges of both engines' regex rules). A bad regex throws a
// SyntaxError whose message the caller shows. With `word`, a match must not touch a letter, digit or _
// on either side (Unicode, as rg -w does), so the regex uses the u flag.
export function matcherFor({ query, matchCase = false, word = false, regex = false }) {
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let source = regex ? query : escaped;
  if (word) source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`;
  return new RegExp(source, `g${matchCase ? "" : "i"}${word ? "u" : ""}`);
}

// [start, end] of each match in text, in UTF-16 units. An empty match is skipped (it highlights nothing).
export function rangesIn(text, re) {
  const out = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m[0].length === 0) re.lastIndex += 1;
    else out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

// rg --json: "match" events, one per matching line. Returns the files in first-seen order, the match
// count, and truncated when a match past `total` exists. `perFile` also caps the lines of one file.
export function parseRgJson(stdout, limits = {}) {
  const total = limits.total ?? 500;
  const perFile = limits.perFile ?? Infinity;
  const files = [];
  const byPath = new Map();
  let count = 0;
  let truncated = false;
  for (const line of stdout.split("\n")) {
    if (!line) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type !== "match") continue;
    const data = event.data;
    const rel = normalizeRel(data.path.text);
    let file = byPath.get(rel);
    if (file && file.matches.length >= perFile) continue;
    if (count >= total) {
      truncated = true;
      break;
    }
    const text = (data.lines.text ?? "").replace(/\r?\n$/, "");
    const subs = data.submatches ?? [];
    const chars = byteToCharOffsets(
      text,
      subs.flatMap((s) => [s.start, s.end]),
    );
    const ranges = subs.map((_, i) => [chars[2 * i], chars[2 * i + 1]]);
    if (!file) {
      file = { rel, matches: [] };
      byPath.set(rel, file);
      files.push(file);
    }
    file.matches.push({ line: data.line_number ?? 0, text, ranges });
    count += 1;
  }
  return { files, count, truncated };
}

// git grep -n --column -z: "path\0line\0column\0text" per line, lines split by "\n". The text may hold
// ":" and "\0" is never in it, so only the first three NULs split. Ranges come from the matcher here.
export function parseGitGrep(stdout, opts = {}) {
  const total = opts.total ?? 500;
  const perFile = opts.perFile ?? Infinity;
  const re = matcherFor(opts);
  const files = [];
  const byPath = new Map();
  let count = 0;
  let truncated = false;
  for (const rec of stdout.split("\n")) {
    if (!rec) continue;
    const a = rec.indexOf("\0");
    const b = rec.indexOf("\0", a + 1);
    const c = rec.indexOf("\0", b + 1);
    if (a < 0 || b < 0 || c < 0) continue;
    const rel = normalizeRel(rec.slice(0, a));
    const line = Number.parseInt(rec.slice(a + 1, b), 10) || 0;
    const text = rec.slice(c + 1);
    let file = byPath.get(rel);
    if (file && file.matches.length >= perFile) continue;
    if (count >= total) {
      truncated = true;
      break;
    }
    if (!file) {
      file = { rel, matches: [] };
      byPath.set(rel, file);
      files.push(file);
    }
    file.matches.push({ line, text, ranges: rangesIn(text, re) });
    count += 1;
  }
  return { files, count, truncated };
}
