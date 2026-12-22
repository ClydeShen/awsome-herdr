const STATUS_RANK = { blocked: 0, working: 1, done: 2, idle: 3 };

function statusRank(status) {
  return status in STATUS_RANK ? STATUS_RANK[status] : 4;
}

export function statusLabel(status) {
  if (status === "blocked") return "Needs you";
  if (status === "working") return "Working";
  if (status === "done") return "Done";
  if (status === "idle") return "Idle";
  return "";
}

export function terminalMatchesMachine(address, machine) {
  const addr = String(address ?? "");
  if (!addr) return false;
  const slash = addr.indexOf("/");
  if (!machine) return slash === -1;
  return slash > 0 && addr.slice(0, slash) === machine;
}

function normPath(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw
    .trim()
    .replaceAll("\\", "/")
    .replace(/^\/+\?\//, "");
  let end = s.length;
  while (end > 1 && s[end - 1] === "/") end -= 1;
  s = s.slice(0, end);
  if (s.length >= 2 && s[1] === ":" && /[a-zA-Z]/.test(s[0])) return s.toLowerCase();
  return s;
}

function pathInside(child, parent) {
  const c = normPath(child);
  const p = normPath(parent);
  if (!c || !p) return false;
  return c === p || c.startsWith(`${p}/`);
}

function folderTail(cwd) {
  if (!cwd || typeof cwd !== "string") return "";
  const normalized = cwd.replaceAll("\\", "/");
  let end = normalized.length;
  while (end > 0 && normalized[end - 1] === "/") end -= 1;
  const clean = normalized.slice(0, end);
  const parts = clean.split("/").filter(Boolean);
  return parts.at(-1) ?? clean;
}

function firstCommandName(argv) {
  if (!Array.isArray(argv) || !argv.length) return "";
  return folderTail(String(argv[0] ?? ""));
}

export function terminalDisplayTitle(term) {
  const name = String(term?.name ?? "").trim();
  if (name) return name;
  const prog = String(term?.program?.name ?? "").trim();
  if (prog) return prog;
  const agent = String(term?.agent ?? "").trim();
  if (agent) return agent;
  const cmd = firstCommandName(term?.argv);
  if (cmd) return cmd;
  return String(term?.address ?? "Terminal");
}

export function formatSessionAge(ms, nowMs = Date.now()) {
  if (!ms || ms <= 0) return "";
  const mins = Math.max(0, Math.floor((nowMs - ms) / 60_000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function indexSpaces(spaces) {
  const tabToSpace = new Map();
  const spaceRoots = new Map();
  for (const space of spaces ?? []) {
    if (!space) continue;
    const roots = new Set();
    if (space.folder) roots.add(normPath(space.folder));
    for (const tab of space.tabs ?? []) {
      if (tab?.id) tabToSpace.set(tab.id, space.id);
    }
    spaceRoots.set(space.id, roots);
  }
  return { tabToSpace, spaceRoots };
}

function buildSpaceIndex(spaces, panes) {
  const { tabToSpace, spaceRoots } = indexSpaces(spaces);
  const paneByTerm = new Map();
  for (const pane of panes ?? []) {
    if (!pane) continue;
    if (pane.terminal) paneByTerm.set(pane.terminal, pane);
    const sid = tabToSpace.get(pane.tab);
    if (sid && pane.cwd) spaceRoots.get(sid)?.add(normPath(pane.cwd));
  }
  return { tabToSpace, spaceRoots, paneByTerm };
}

function resolveAncestorPane(term, byAddr, paneByTerm) {
  const seen = new Set();
  let cur = term?.parent ?? null;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const pane = paneByTerm.get(cur);
    if (pane) return pane;
    cur = byAddr.get(cur)?.parent ?? null;
  }
  return null;
}

function matchesSpaceFolder(cwd, spaceId, spaceRoots) {
  if (!cwd) return false;
  const targetRoots = spaceRoots.get(spaceId);
  if (!targetRoots || !targetRoots.size) return false;
  for (const root of targetRoots) {
    if (pathInside(cwd, root)) return true;
  }
  return false;
}

function classifyBackgroundScope(term, index, byAddr, spaceId, tabId) {
  const ancestor = resolveAncestorPane(term, byAddr, index.paneByTerm);
  if (ancestor) {
    const ancestorSpace = index.tabToSpace.get(ancestor.tab) ?? null;
    if (spaceId && ancestorSpace !== spaceId) return null;
    return { sameTab: Boolean(tabId && ancestor.tab === tabId) };
  }
  if (!spaceId) return { sameTab: false };
  if (matchesSpaceFolder(term.cwd, spaceId, index.spaceRoots)) return { sameTab: false };
  return null;
}

function collectBackground(terminals, panes, spaces, machine, spaceId, tabId) {
  const index = buildSpaceIndex(spaces, panes);
  const byAddr = new Map();
  for (const term of terminals ?? []) {
    if (term?.address) byAddr.set(term.address, term);
  }
  const out = [];
  for (const term of terminals ?? []) {
    if (!term || term.state !== "live") continue;
    if (index.paneByTerm.has(term.address)) continue;
    if (!terminalMatchesMachine(term.address, machine)) continue;
    const scope = classifyBackgroundScope(term, index, byAddr, spaceId, tabId);
    if (!scope) continue;
    out.push({
      kind: "background",
      id: `bg:${term.address}`,
      address: term.address,
      title: terminalDisplayTitle(term),
      status: term.status ?? null,
      cwd: term.cwd ?? null,
      folder: folderTail(term.cwd),
      parent: term.parent ?? null,
      isSubagent: Boolean(term.parent),
      sameTab: scope.sameTab,
    });
  }
  return out.sort((a, b) => Number(b.sameTab) - Number(a.sameTab) || statusRank(a.status) - statusRank(b.status) || a.title.localeCompare(b.title));
}

function collectSettled(spaces, machine, spaceId) {
  const out = [];
  for (const space of spaces ?? []) {
    if (!space || (space.machine ?? null) !== (machine ?? null)) continue;
    if (spaceId && space.id !== spaceId) continue;
    for (const tab of space.tabs ?? []) {
      if (!tab?.settled) continue;
      out.push({
        kind: "settled",
        id: `st:${tab.id}`,
        tabId: tab.id,
        spaceId: space.id,
        spaceName: space.name || "Space",
        title: tab.name || String(tab.index ?? "Tab"),
        status: tab.status ?? null,
        panes: tab.panes ?? 1,
        settledAt: tab.settled_at ?? null,
      });
    }
  }
  return out.sort((a, b) => statusRank(a.status) - statusRank(b.status) || (b.settledAt ?? 0) - (a.settledAt ?? 0) || a.title.localeCompare(b.title));
}

export function collectHiddenSessions({ terminals = [], panes = [], spaces = [], machine = null, spaceId = null, tabId = null }) {
  const background = collectBackground(terminals, panes, spaces, machine, spaceId, tabId);
  const settled = collectSettled(spaces, machine, spaceId);
  const total = background.length + settled.length;
  const hasBlocked = background.some((item) => item.status === "blocked") || settled.some((item) => item.status === "blocked");
  return { background, settled, total, hasBlocked };
}

export function formatSessionsChip(data) {
  if (!data || data.total === 0) return null;
  const bg = data.background.length;
  const st = data.settled.length;
  let text = `${data.total} hidden`;
  if (bg > 0 && st === 0) text = `${bg} background`;
  else if (bg === 0 && st > 0) text = `${st} settled`;

  const tipParts = [];
  if (bg > 0) tipParts.push(`${bg} background`);
  if (st > 0) tipParts.push(`${st} settled`);
  if (data.hasBlocked) tipParts.push("needs attention");
  return {
    text,
    active: true,
    pin: data.hasBlocked,
    tone: data.hasBlocked ? "blocked" : null,
    tip: `Hidden sessions · ${tipParts.join(" · ")}`,
  };
}
