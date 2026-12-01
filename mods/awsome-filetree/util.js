// Pure helpers of the Files tree: paths, formatting, sorting, parsing. No Herdr API, no I/O.
// Kept apart from main.js so the Node tests can import it (tests/filetree). No imports here.
// Natural order, case-insensitive ("file2" before "file10"); this runtime has no Intl.
export const collator = {
  compare(a, b) {
    const x = a.toLowerCase().match(/\d+|\D+/g) ?? [],
      y = b.toLowerCase().match(/\d+|\D+/g) ?? [];
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      if (x[i] === y[i]) continue;
      const nx = /^\d/.test(x[i]),
        ny = /^\d/.test(y[i]);
      if (nx && ny) return Number(x[i]) - Number(y[i]) || x[i].length - y[i].length;
      return x[i] < y[i] ? -1 : 1;
    }
    return x.length - y.length || (a < b ? -1 : a > b ? 1 : 0);
  },
};
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const dirOf = (rel) => (rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "");
export const baseOf = (path) =>
  path
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop() || path;
export const join = (root, rel) => (rel ? (/[\\/]$/.test(root) ? root + rel : `${root}/${rel}`) : root);
export function ancestors(rel) {
  const out = [];
  for (let d = dirOf(rel); d; d = dirOf(d)) out.push(d);
  return out;
}
export function relTo(root, abs) {
  if (!root || !abs) return null;
  // On Windows the watcher reports paths with the verbatim prefix (\\?\D:\...), and a drive letter may differ in case.
  const norm = (s) => s.replace(/\\/g, "/").replace(/^\/\/\?\//, "");
  let a = norm(abs);
  const r = norm(root).replace(/\/+$/, "");
  if (/^[a-z]:(\/|$)/i.test(a) && /^[a-z]:(\/|$)/i.test(r) && a[0].toLowerCase() === r[0].toLowerCase()) a = r[0] + a.slice(1);
  if (a === r) return "";
  return a.startsWith(r + "/") ? a.slice(r.length + 1) : null;
}

export function formatSize(bytes) {
  if (bytes == null || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["K", "M", "G", "T"];
  let v = bytes / 1024,
    i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 100 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}
// "2026-11-26 14:03": the full time, for a tooltip when the row shows no date.
export function fullStamp(ms) {
  const d = new Date(ms),
    p = (v) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function stamp(ms) {
  if (!ms) return "";
  const d = new Date(ms),
    now = new Date(),
    p = (v) => String(v).padStart(2, "0");
  if (d.toDateString() === now.toDateString()) return `${p(d.getHours())}:${p(d.getMinutes())}`;
  const month = MONTHS[d.getMonth()];
  return d.getFullYear() === now.getFullYear() ? `${month} ${d.getDate()}` : `${month} ${d.getFullYear()}`;
}
export function words(command) {
  const out = [];
  let word = null,
    quote = "";
  for (const ch of command) {
    if (quote) {
      if (ch === quote) quote = "";
      else word = (word ?? "") + ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      word ??= "";
    } else if (/\s/.test(ch)) {
      if (word !== null) out.push(word);
      word = null;
    } else word = (word ?? "") + ch;
  }
  if (word !== null) out.push(word);
  return out;
}

export const sortEntries = (list) => list.sort((a, b) => Number(b.dir) - Number(a.dir) || collator.compare(a.name, b.name));

// One stat line per entry: "<type>/<size>/<mtime in seconds>/<name>", GNU or BSD (see listPosix).
// Lines that do not fit are skipped; the caller sorts and cuts the list.
export function parsePosixStat(stdout) {
  const list = [];
  for (const line of stdout.split("\n")) {
    const m = /^([^/]*)\/(\d+)\/(\d+)\/(.+)$/.exec(line);
    if (!m) continue;
    const kind = m[1].toLowerCase();
    list.push({ name: m[4], dir: kind === "directory", link: kind.includes("link"), size: Number(m[2]), mtime: Number(m[3]) * 1000 });
  }
  return list;
}

// The file list of git, rg or fd (`-z` / `--null` / `--print0`): NUL-separated, relative to the root. Output
// is normalised to "/" separators, with no leading "./" and no empty or repeated entries.
const BACKSLASH = String.fromCharCode(92);
export function parseNulList(stdout) {
  const seen = new Set();
  for (let p of stdout.split("\0")) {
    p = p.split(BACKSLASH).join("/");
    if (p.startsWith("./")) p = p.slice(2);
    if (p) seen.add(p);
  }
  return [...seen];
}
// Every folder above a file of the list, once each: "a/b/c.txt" gives "a" and "a/b".
export const dirsOf = (paths) => new Set(paths.flatMap(ancestors));

// A change inside .git that alters what `git status` says: the index (stage, unstage, commit), HEAD
// (a checkout) and the refs (a branch moved). Lock files, objects and logs change all the time
// during one command and say nothing new. `rel` is relative to the folder that holds .git.
export const isGitStateChange = (rel) => rel === ".git/index" || rel === ".git/HEAD" || (rel.startsWith(".git/refs/") && !rel.endsWith(".lock"));

// The Git decorations setting: "auto" follows whether awsome-changes is installed; any unknown value counts as auto.
export const gitDecorOn = (setting, changesInstalled) => (setting === "on" ? true : setting === "off" ? false : Boolean(changesInstalled));
// Next poll gap after a read that took durationMs (the official Files mod's rule): at least 10 s, and
// 5 times a slow read, capped at 60 s.
export const nextPoll = (durationMs) => Math.max(10000, durationMs < 500 ? 0 : Math.min(60000, 5 * durationMs));
// Search over the file index. searchIndex lowercases every path once (when the index is built); matchIds
// returns the positions in `all` that match a query, names first (the order the view shows); a query that
// extends an earlier one passes that earlier id list as `from`, which holds every match of the shorter query.
export function searchIndex(all) {
  const n = all.length,
    lower = Array.from({ length: n }),
    lowerBase = Array.from({ length: n }),
    dotted = Array.from({ length: n });
  for (let i = 0; i < n; i++) {
    const rel = all[i];
    lower[i] = rel.toLowerCase();
    lowerBase[i] = baseOf(rel).toLowerCase();
    dotted[i] = rel.split("/").some((s) => s.startsWith("."));
  }
  return { all, lower, lowerBase, dotted };
}
export function matchIds(index, q, showHidden, from) {
  const { lower, lowerBase, dotted } = index;
  const named = [],
    other = [];
  const test = (i) => {
    if (!lower[i].includes(q) || (!showHidden && dotted[i])) return;
    if (lowerBase[i].includes(q)) named.push(i);
    else other.push(i);
  };
  if (from) for (const i of from) test(i);
  else for (let i = 0; i < lower.length; i++) test(i);
  return [...named, ...other];
}
// The first `limit` distinct paths of the ids, in order.
export function hitPaths(index, ids, limit) {
  return [...new Set(ids.map((i) => index.all[i]))].slice(0, limit);
}

// Effective row detail display state (§4.3a): collapses cleanly to minimal when panel width is below `detailMinWidth`.
export function rowDisplay({ detail = false, width = 320, detailMinWidth = 300, column = "time", lineDelta = true, recentMinutes = 10 }) {
  const minW = Math.max(100, Number(detailMinWidth) || 300);
  const narrow = width < minW;
  const active = Boolean(detail) && !narrow;
  const col = column === "size" || column === "none" ? column : "time";
  const mins = Math.max(0, Number(recentMinutes) || 0);
  return {
    active,
    narrow,
    showLineDelta: active && lineDelta !== false,
    column: active ? col : "none",
    recentMs: active && mins > 0 ? mins * 60000 : 0,
  };
}

export function isRecentFile(mtime, now, recentMs) {
  return Boolean(mtime && recentMs > 0 && now - mtime >= 0 && now - mtime <= recentMs);
}
