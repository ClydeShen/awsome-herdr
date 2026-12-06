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

export const dirsOf = (paths) => new Set(paths.flatMap(ancestors));

export const isGitStateChange = (rel) => rel === ".git/index" || rel === ".git/HEAD" || (rel.startsWith(".git/refs/") && !rel.endsWith(".lock"));

export const gitDecorOn = (setting, changesInstalled) => (setting === "on" ? true : setting === "off" ? false : Boolean(changesInstalled));

export const nextPoll = (durationMs) => Math.max(10000, durationMs < 500 ? 0 : Math.min(60000, 5 * durationMs));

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

export function hitPaths(index, ids, limit) {
  return [...new Set(ids.map((i) => index.all[i]))].slice(0, limit);
}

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

function sameSpaceFocused(focused, activeSpace) {
  if (!focused) return null;
  if (focused.pane === null || !activeSpace || focused.space === activeSpace.id) return focused;
  return null;
}

function resolveFocusCwd(sameSpaceFocus, tabTerminals, activeSpace) {
  if (sameSpaceFocus?.pane === null) return sameSpaceFocus.cwd || activeSpace?.folder || null;
  const focusPane = sameSpaceFocus?.pane ? tabTerminals.find((p) => p.pane === sameSpaceFocus.pane && p.cwd) : null;
  const fallbackPane = tabTerminals.find((p) => p.focused && p.cwd) ?? tabTerminals.find((p) => p.cwd);
  return focusPane?.cwd ?? fallbackPane?.cwd ?? sameSpaceFocus?.cwd ?? activeSpace?.folder ?? null;
}

function resolveFocusOn(sameSpaceFocus, activeSpace) {
  if (sameSpaceFocus?.pane === null) {
    return sameSpaceFocus.terminal?.includes("/") ? sameSpaceFocus.terminal.split("/")[0] : null;
  }
  return activeSpace?.machine ?? null;
}

export function syncSpacePin(tree, activeId) {
  if (!activeId || activeId === tree.spaceId) return;
  if (tree.spaceId) tree.spacePins.set(tree.spaceId, { follow: tree.follow, pinned: tree.pinned, pinnedOn: tree.pinnedOn });
  const saved = tree.spacePins.get(activeId);
  tree.follow = saved ? saved.follow : true;
  tree.pinned = saved ? saved.pinned : null;
  tree.pinnedOn = saved ? saved.pinnedOn : null;
}

function activeTabTerminals(activeSpace, panes) {
  const activeTab = activeSpace?.tabs?.find((t) => t.active)?.id ?? null;
  return activeTab ? (panes ?? []).filter((p) => p.tab === activeTab && p.terminal) : [];
}

export function resolveFileTreeTarget({ spaces, panes, focused, currentSpace, currentRoot, currentOn, follow, pinned, pinnedOn } = {}) {
  const activeSpace = (spaces ?? []).find((s) => s.active) ?? null;
  const spaceId = activeSpace?.id ?? null;
  const spaceChanged = Boolean(spaceId && spaceId !== currentSpace);
  if (!spaceChanged && !follow && pinned) return { spaceId, root: pinned, on: pinnedOn };
  const sameSpaceFocus = sameSpaceFocused(focused, activeSpace);
  const tabTerminals = activeTabTerminals(activeSpace, panes);
  if (!spaceChanged && currentRoot && (!sameSpaceFocus || (sameSpaceFocus.pane !== null && tabTerminals.length === 0))) {
    return { spaceId, root: currentRoot, on: currentOn };
  }
  return {
    spaceId,
    root: resolveFocusCwd(sameSpaceFocus, tabTerminals, activeSpace),
    on: resolveFocusOn(sameSpaceFocus, activeSpace),
  };
}
