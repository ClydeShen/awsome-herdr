import { gitLetter, weightier } from "../git-status.js";

function parseNumstat(text) {
  const stats = Object.create(null);
  for (const entry of text.split("\0")) {
    const [added, deleted, ...pathParts] = entry.split("\t");
    if (!pathParts.length) continue;

    stats[pathParts.join("\t")] = {
      add: Number(added) || 0,
      del: Number(deleted) || 0,
      binary: added === "-",
    };
  }
  return stats;
}

const CONFLICT_KINDS = {
  UU: "both edited",
  AA: "both added",
  DD: "both deleted",
  DU: "deleted by you",
  UD: "deleted incoming",
  AU: "added by you",
  UA: "added incoming",
};

export function changedFiles(status, numstats) {
  const statistics = numstats.map(parseNumstat);
  const emptyStats = { add: 0, del: 0 };

  return status
    .split("\0")
    .filter(Boolean)
    .map((entry) => {
      const xy = entry.slice(0, 2);
      const path = entry.slice(3);
      const fresh = xy === "??";
      const conflict = xy.includes("U") || xy === "AA" || xy === "DD";
      const stagedStats = statistics[0]?.[path] ?? emptyStats;
      const unstagedStats = statistics[1]?.[path] ?? emptyStats;

      return {
        path,
        fresh,
        conflict,
        conflictCode: conflict ? xy : null,
        conflictKind: conflict ? CONFLICT_KINDS[xy] : null,

        staged: !fresh && !conflict && xy[0] !== " " && xy[0] !== "?",
        unstaged: fresh || conflict || xy[1] !== " ",
        status: gitLetter(xy),
        stagedStatus: conflict ? "U" : gitLetter(xy[0]),
        unstagedStatus: fresh ? "A" : conflict ? "U" : gitLetter(xy[1]),
        stagedStats,
        unstagedStats,
        add: stagedStats.add + unstagedStats.add,
        del: stagedStats.del + unstagedStats.del,
        binary: Boolean(stagedStats.binary || unstagedStats.binary),
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

function worstOf(node, statusOf) {
  let worst = null;
  const counts = {};
  const visit = (n) => {
    for (const file of n.files) {
      const s = statusOf(file);
      counts[s] = (counts[s] ?? 0) + 1;
      worst = weightier(worst, s);
    }
    for (const child of n.dirs.values()) visit(child);
  };
  visit(node);
  return { worst, counts };
}

export function fileTree(files, closed = new Set(), statusOf = (file) => file.status) {
  const root = { dirs: new Map(), files: [] };
  for (const file of files) {
    const parts = file.path.split("/");
    parts.pop();
    let node = root;
    let path = "";

    for (const part of parts) {
      path = path ? `${path}/${part}` : part;
      if (!node.dirs.has(part)) {
        node.dirs.set(part, { path, dirs: new Map(), files: [] });
      }
      node = node.dirs.get(part);
    }
    node.files.push(file);
  }

  const rows = [];
  function walk(node, depth) {
    const directories = [...node.dirs].sort(([a], [b]) => a.localeCompare(b));
    for (let [name, directory] of directories) {
      while (!directory.files.length && directory.dirs.size === 1) {
        const [[sub, only]] = [...directory.dirs];
        name = `${name}/${sub}`;
        directory = only;
      }
      const { worst, counts } = worstOf(directory, statusOf);
      rows.push({ kind: "folder", name, path: directory.path, depth, status: worst, counts });
      if (!closed.has(directory.path)) walk(directory, depth + 1);
    }
    for (const file of node.files) {
      rows.push({ kind: "file", file, depth });
    }
  }

  walk(root, 0);
  return rows;
}

export function expandTabs(text) {
  return text.replace(/[^\t]*\t/g, (part) => part.slice(0, -1).padEnd(part.length - 1 - ((part.length - 1) % 4) + 4));
}

export function diffRows(lines) {
  let oldLine = 0;
  let newLine = 0;
  return lines.map((text) => {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      return { kind: "@", text };
    }

    const kind = text[0];
    if (kind === "-") return { kind, old: oldLine++, text: expandTabs(text.slice(1)) };
    if (kind === "+") return { kind, next: newLine++, text: expandTabs(text.slice(1)) };
    if (kind === " ") {
      return { kind, old: oldLine++, next: newLine++, text: expandTabs(text.slice(1)) };
    }
    return { kind: "", text };
  });
}

export function splitDiffRows(rows) {
  const paired = [];
  const removed = [];
  const added = [];

  function flushReplacement() {
    for (let index = 0; index < Math.max(removed.length, added.length); index++) {
      paired.push({
        kind: "pair",
        left: removed[index] ?? null,
        right: added[index] ?? null,
      });
    }
    removed.length = 0;
    added.length = 0;
  }

  for (const row of rows) {
    if (row.kind === "-") removed.push(row);
    else if (row.kind === "+") added.push(row);
    else {
      flushReplacement();

      paired.push(row.kind === " " ? { kind: "pair", left: row, right: row } : row);
    }
  }
  flushReplacement();
  return paired;
}

const CONTEXT_LINES = 3;

function conflictParts(text) {
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((text, index) => ({ text, line: index + 1 }));
  const parts = [];
  let plain = [];
  let i = 0;
  while (i < lines.length) {
    const block = /^<{7}( |$)/.test(lines[i].text) ? readBlock(lines, i) : null;
    if (!block) {
      plain.push(lines[i]);
      i++;
      continue;
    }
    parts.push({ plain }, { block });
    plain = [];
    i = block.end + 1;
  }
  parts.push({ plain });
  return parts;
}

function readBlock(lines, start) {
  const block = { open: lines[start], yours: [], base: [], incoming: [], end: start };
  let section = block.yours;
  for (let i = start + 1; i < lines.length; i++) {
    const { text } = lines[i];
    if (section === block.yours && /^\|{7}( |$)/.test(text)) {
      block.baseMarker = lines[i];
      section = block.base;
    } else if (section !== block.incoming && text === "=======") {
      block.divider = lines[i];
      section = block.incoming;
    } else if (section === block.incoming && /^>{7}( |$)/.test(text)) {
      block.close = lines[i];
      block.end = i;
      return block;
    } else {
      section.push(lines[i]);
    }
  }
  return null;
}

export function conflictRows(text) {
  const parts = conflictParts(text);
  const count = parts.filter((part) => part.block).length;
  if (!count) return null;
  const inline = [];
  const split = [];
  const context = (entry) => ({ kind: " ", old: entry.line, next: entry.line, text: entry.text });
  const marker = (entry) => ({
    kind: "marker",
    old: entry.line,
    next: entry.line,
    text: entry.text,
  });

  let shownUpTo = 0;
  const addContext = (entries) => {
    for (const entry of entries) {
      if (entry.line <= shownUpTo) continue;
      shownUpTo = entry.line;
      inline.push(context(entry));
      split.push({ kind: "pair", left: context(entry), right: context(entry) });
    }
  };
  let number = 0;
  parts.forEach((part, index) => {
    if (!part.block) return;
    number++;
    const { open, yours, baseMarker, base, divider, incoming, close } = part.block;
    const before = parts[index - 1].plain;
    const after = parts[index + 1].plain;
    const heading = { kind: "@", text: `Conflict ${number} of ${count} · line ${open.line}`, conflictIndex: number - 1 };
    inline.push(heading);
    split.push(heading);
    addContext(before.slice(-CONTEXT_LINES));

    inline.push(marker(open));
    for (const entry of yours) inline.push({ kind: "yours", next: entry.line, old: entry.line, text: entry.text });
    if (baseMarker) {
      inline.push(marker(baseMarker));
      for (const entry of base) inline.push({ kind: "base", next: entry.line, old: entry.line, text: entry.text });
    }
    inline.push(marker(divider));
    for (const entry of incoming) inline.push({ kind: "incoming", next: entry.line, old: entry.line, text: entry.text });
    inline.push(marker(close));

    split.push({ kind: "pair", left: marker(open), right: marker(close) });
    for (let i = 0; i < Math.max(yours.length, incoming.length); i++) {
      const left = yours[i] && { kind: "yours", old: yours[i].line, text: yours[i].text };
      const right = incoming[i] && {
        kind: "incoming",
        next: incoming[i].line,
        text: incoming[i].text,
      };
      split.push({ kind: "pair", left: left ?? null, right: right ?? null });
    }
    split.push({ kind: "pair", left: marker(divider), right: marker(divider) });

    shownUpTo = close.line;
    addContext(after.slice(0, CONTEXT_LINES));
  });
  return { inline, split, count };
}

export function parseLog(text) {
  return text
    .split("\x1e")
    .filter((record) => record.includes("\0"))
    .map((record) => {
      const [hash, short, author, email, at, parents, refs, committer, committedAt, subject, body = ""] = record.replace(/^\n/, "").split("\0");
      return {
        hash,
        short,
        author,
        email,
        at: Number(at),
        committer,
        committedAt: Number(committedAt),
        parents: parents ? parents.split(" ") : [],
        refs: parseRefs(refs),
        subject,
        body: body.trim(),
      };
    });
}

const REF_ORDER = { head: 0, current: 0, branch: 1, remote: 2, tag: 3 };

export function parseRefs(text) {
  const refs = [];
  for (const part of (text ?? "").split(", ").filter(Boolean)) {
    if (part === "HEAD") {
      refs.push({ kind: "head", name: "HEAD" });
      continue;
    }
    const current = part.startsWith("HEAD -> ");
    const ref = part.replace(/^HEAD -> /, "").replace(/^tag: /, "");
    if (ref.startsWith("refs/heads/")) refs.push({ kind: current ? "current" : "branch", name: ref.slice(11) });
    else if (ref.startsWith("refs/remotes/") && !ref.endsWith("/HEAD")) refs.push({ kind: "remote", name: ref.slice(13) });
    else if (ref.startsWith("refs/tags/")) refs.push({ kind: "tag", name: ref.slice(10) });
  }
  return refs.sort((a, b) => REF_ORDER[a.kind] - REF_ORDER[b.kind]);
}

export function layoutLanes(commits) {
  const lanes = [];
  const free = () => {
    const i = lanes.indexOf(null);
    return i < 0 ? lanes.length : i;
  };
  let width = 1;
  const rows = commits.map((commit) => {
    const above = lanes.slice();
    const segments = [];
    let lane = above.indexOf(commit.hash);
    if (lane < 0) {
      lane = free();
      lanes[lane] = commit.hash;
    }
    above.forEach((hash, i) => {
      if (hash === null || hash === undefined) return;
      if (hash !== commit.hash) segments.push([i, 0, i, 1, i]);
      else {
        segments.push([i, 0, lane, 0.5, i]);
        if (i !== lane) lanes[i] = null;
      }
    });
    const [first, ...rest] = commit.parents;
    lanes[lane] = first ?? null;
    if (first) segments.push([lane, 0.5, lane, 1, lane]);
    for (const parent of rest) {
      let k = lanes.indexOf(parent);
      if (k < 0) {
        k = free();
        lanes[k] = parent;
      }
      segments.push([lane, 0.5, k, 1, k]);
    }
    width = Math.max(width, above.length, lanes.length);
    while (lanes.length && lanes.at(-1) === null) lanes.pop();
    return { lane, segments };
  });
  return { rows, width };
}

function commitStatusMap(nameStatus) {
  const status = new Map();
  const fields = nameStatus.split("\0");
  for (let i = 0; i < fields.length;) {
    const code = fields[i].trim();
    if (!code) break;
    if (code[0] === "R" || code[0] === "C") {
      status.set(fields[i + 2], { status: gitLetter(code[0]), from: fields[i + 1] });
      i += 3;
    } else {
      status.set(fields[i + 1], { status: gitLetter(code[0]) });
      i += 2;
    }
  }
  return status;
}

export function commitFiles(numstat, nameStatus) {
  const status = commitStatusMap(nameStatus);
  const files = [];
  const parts = numstat.split("\0");
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i].trim()) continue;
    const [add, del, inline] = parts[i].split("\t");
    let path = inline;
    if (!inline) {
      path = parts[i + 2];
      i += 2;
    }
    if (!path) continue;
    const binary = add === "-";
    const named = status.get(path);
    files.push({
      path,
      add: binary ? 0 : Number(add),
      del: binary ? 0 : Number(del),
      binary,
      status: named?.status ?? "M",
      from: named?.from ?? null,
    });
  }
  return files;
}

export function stampFull(at) {
  const d = new Date(at * 1000);
  const two = (n) => String(Math.abs(n)).padStart(2, "0");
  const offset = -d.getTimezoneOffset();
  const zone = `${offset < 0 ? "-" : "+"}${two(Math.trunc(offset / 60))}:${two(offset % 60)}`;
  return `${stamp(at)}:${two(d.getSeconds())} ${zone}`;
}

const UNITS = [
  ["y", 31536000],
  ["mo", 2592000],
  ["w", 604800],
  ["d", 86400],
  ["h", 3600],
  ["m", 60],
];

export function timeAgo(at, now = Date.now() / 1000) {
  const seconds = Math.max(0, now - at);
  for (const [unit, size] of UNITS) if (seconds >= size) return `${Math.floor(seconds / size)}${unit} ago`;
  return "just now";
}

export function shortAgo(at, now = Date.now() / 1000) {
  const seconds = Math.max(0, now - at);
  for (const [unit, size] of UNITS) if (seconds >= size) return `${Math.floor(seconds / size)}${unit}`;
  return "now";
}

export function stamp(at) {
  const d = new Date(at * 1000);
  const two = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export function githubRepo(remote) {
  const match =
    /^(?:(?:https?|git):\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/(?:git@)?github\.com(?::[0-9]+)?\/)([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(
      (remote ?? "").trim(),
    );
  return match && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(match[1]) ? match[1] : null;
}

export function orderSpacesAfter(spaceList, activeId) {
  const list = spaceList ?? [];
  const start = list.findIndex((s) => s.id === activeId);
  const rotated = start >= 0 ? [...list.slice(start + 1), ...list.slice(0, start)] : list.filter((s) => s.id !== activeId);
  const active = start >= 0 ? list[start] : null;
  const seen = new Set();
  if (active?.folder) seen.add(`${active.machine ?? ""}\0${active.folder}`);
  const out = [];
  for (const s of rotated) {
    if (!s?.folder) continue;
    const key = `${s.machine ?? ""}\0${s.folder}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

function diffTabSource(paneList, tab, space, diffTabs) {
  if (!paneList.some((p) => p.tab === tab && p.mod === "awsome-changes")) return null;
  return diffTabs?.[space?.id]?.source ?? null;
}

function focusedSpaceCwd(focused, space) {
  if (!focused) return undefined;
  return focused.pane === null || !space || focused.space === space.id ? focused.cwd : undefined;
}

export function resolveActiveLocation({ spaces, panes, focused, diffTabs } = {}) {
  const paneList = panes ?? [];
  const space = (spaces ?? []).find((s) => s.active);
  const tab = space?.tabs?.find((t) => t.active)?.id;
  const candidates = paneList.filter((p) => p.tab === tab && p.cwd);
  if (!candidates.length) {
    const source = diffTabSource(paneList, tab, space, diffTabs);
    if (source) return source;
  }
  return {
    cwd: candidates.find((p) => p.focused)?.cwd ?? candidates[0]?.cwd ?? focusedSpaceCwd(focused, space) ?? space?.folder,
    on: space?.machine ?? null,
  };
}

export function diffCacheKey({ root, on, path, scope, commit, full }) {
  const ref = commit ? `${commit.hash ?? ""}:${commit.base ?? ""}:${commit.stashRef ?? ""}` : "";
  return [on ?? "", root ?? "", path ?? "", scope ?? "", ref, full ? "1" : "0"].join("\0");
}

export function diffFingerprint(content) {
  if (!content) return "";
  if (content.conflict) {
    const inline = content.conflict.inline ?? [];
    const last = inline[inline.length - 1]?.text ?? "";
    return `c:${content.conflict.count}:${inline.length}:${content.resultRows?.length ?? 0}:${last}`;
  }
  const lines = content.lines ?? [];
  const first = lines[0] ?? "";
  const last = lines[lines.length - 1] ?? "";
  return `l:${lines.length}:${content.freshLines ?? 0}:${first}:${last}`;
}
