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
  const bin = String(argv[0] ?? "");
  return folderTail(bin);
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

function collectBackground(terminals, attached, machine) {
  const out = [];
  for (const term of terminals ?? []) {
    if (!term || term.state !== "live") continue;
    if (attached.has(term.address)) continue;
    if (!terminalMatchesMachine(term.address, machine)) continue;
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
    });
  }
  return out.sort((a, b) => statusRank(a.status) - statusRank(b.status) || a.title.localeCompare(b.title));
}

function collectSettled(spaces, machine) {
  const out = [];
  for (const space of spaces ?? []) {
    if (!space || (space.machine ?? null) !== (machine ?? null)) continue;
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

export function collectHiddenSessions({ terminals = [], panes = [], spaces = [], machine = null }) {
  const attached = new Set();
  for (const pane of panes ?? []) {
    if (pane?.terminal) attached.add(pane.terminal);
  }
  const background = collectBackground(terminals, attached, machine);
  const settled = collectSettled(spaces, machine);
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
