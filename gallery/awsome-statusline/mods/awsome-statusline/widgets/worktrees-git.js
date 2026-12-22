import { appHome, exec, home, readTextFile } from "herdr";

const MAX_ENRICH = 12;

function trimDashes(str) {
  let start = 0;
  let end = str.length;
  while (start < end && str[start] === "-") start += 1;
  while (end > start && str[end - 1] === "-") end -= 1;
  return str.slice(start, end);
}

function stripTrailingSlashes(str) {
  let end = str.length;
  while (end > 1 && str[end - 1] === "/") end -= 1;
  if (end === 2 && str[1] === ":" && /[a-zA-Z]/.test(str[0])) return `${str.slice(0, 2)}/`;
  return str.slice(0, end);
}

export function normalizeWorktreePath(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw.trim().replaceAll("\\", "/");
  s = s.replace(/^\/+\?\//, "");
  let out = "";
  let prevSlash = false;
  for (const ch of s) {
    if (ch === "/") {
      if (!prevSlash) out += ch;
      prevSlash = true;
    } else {
      out += ch;
      prevSlash = false;
    }
  }
  return stripTrailingSlashes(out);
}

function isWinDrive(path) {
  return path.length >= 2 && path[1] === ":" && /[a-zA-Z]/.test(path[0]);
}

function pathKey(path) {
  const n = normalizeWorktreePath(path);
  return isWinDrive(n) ? n.toLowerCase() : n;
}

export function pathsEqual(a, b) {
  const ka = pathKey(a);
  const kb = pathKey(b);
  return Boolean(ka) && ka === kb;
}

export function pathInside(child, parent) {
  const kc = pathKey(child);
  const kp = pathKey(parent);
  if (!kc || !kp) return false;
  if (kc === kp) return true;
  if (kp.endsWith("/")) return kc.startsWith(kp);
  return kc.startsWith(`${kp}/`);
}

export function shortenHomePath(path, userHome = "") {
  const p = normalizeWorktreePath(path);
  const h = normalizeWorktreePath(userHome);
  if (!p) return "";
  if (!h) return p;
  if (pathsEqual(p, h)) return "~";
  if (pathInside(p, h)) return `~${p.slice(h.length)}`;
  return p;
}

export function folderBasename(path) {
  const n = normalizeWorktreePath(path);
  const parts = n.split("/").filter(Boolean);
  return parts.at(-1) ?? n;
}

export function branchSlug(branch) {
  const normalized = String(branch ?? "").normalize("NFC");
  const cleaned = trimDashes(normalized.replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-"));
  if (cleaned) return cleaned;
  let hash = 2166136261;
  for (const ch of normalized) hash = Math.imul(hash ^ (ch.codePointAt(0) ?? 0), 16777619);
  return `branch-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function formatRelativeAge(unixSec, nowMs = Date.now()) {
  if (!unixSec || unixSec <= 0) return "";
  const diff = Math.max(0, Math.floor(nowMs / 1000 - unixSec));
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))}m`;
  if (diff < 86400) return `${Math.round(diff / 3600)}h`;
  if (diff < 86400 * 60) return `${Math.round(diff / 86400)}d`;
  return `${Math.round(diff / 86400 / 30)}mo`;
}

export function parseRefDates(stdout) {
  const map = new Map();
  for (const line of String(stdout ?? "").split(/\r?\n/)) {
    const tab = line.indexOf("\t");
    if (tab <= 0) continue;
    const ref = line.slice(0, tab).trim();
    const ts = Number(line.slice(tab + 1).trim());
    if (ref && Number.isFinite(ts) && ts > 0) map.set(ref, ts);
  }
  return map;
}

export function parseStatusV2(stdout) {
  let dirty = 0;
  let ahead = 0;
  let behind = 0;
  for (const raw of String(stdout ?? "").split(/\r?\n/)) {
    if (!raw) continue;
    if (raw.startsWith("# branch.ab ")) {
      const m = /^# branch\.ab \+(\d+) -(\d+)/.exec(raw);
      if (m) {
        ahead = Number(m[1]) || 0;
        behind = Number(m[2]) || 0;
      }
      continue;
    }
    if (!raw.startsWith("#")) dirty += 1;
  }
  return { dirty, ahead, behind };
}

export function parseMergedBranches(stdout) {
  const set = new Set();
  for (const line of String(stdout ?? "").split(/\r?\n/)) {
    const name = line.trim();
    if (name) set.add(name);
  }
  return set;
}

function parsePorcelainBlock(block, index, refDates) {
  const lines = block.split(/\r?\n/).filter(Boolean);
  const wtLine = lines.find((l) => l.startsWith("worktree "));
  if (!wtLine) return null;
  const path = normalizeWorktreePath(wtLine.slice(9));
  const head =
    lines
      .find((l) => l.startsWith("HEAD "))
      ?.slice(5)
      .trim() ?? "";
  const branchLine = lines.find((l) => l.startsWith("branch "));
  const branch = branchLine
    ? branchLine
        .slice(7)
        .trim()
        .replace(/^refs\/heads\//, "")
    : null;
  const bare = lines.includes("bare");
  const detached = lines.includes("detached");
  const lockLine = lines.find((l) => l === "locked" || l.startsWith("locked "));
  const pruneLine = lines.find((l) => l === "prunable" || l.startsWith("prunable "));
  return {
    path,
    head,
    shortHead: head.slice(0, 7),
    branch,
    detached,
    bare,
    locked: Boolean(lockLine),
    lockReason: lockLine && lockLine.length > 7 ? lockLine.slice(7).trim() : "",
    prunable: Boolean(pruneLine),
    prunableReason: pruneLine && pruneLine.length > 9 ? pruneLine.slice(9).trim() : "",
    main: index === 0 && !bare,
    at: branch ? (refDates.get(branch) ?? 0) : 0,
    dirty: null,
    ahead: 0,
    behind: 0,
    merged: false,
  };
}

export function parseWorktreeList(porcelainText, refDates = new Map()) {
  const raw = String(porcelainText ?? "")
    .replaceAll("\r\n", "\n")
    .trim();
  if (!raw) return { active: [], prunable: [] };
  const blocks = raw.split(/\n\n+/);
  const active = [];
  const prunable = [];
  blocks.forEach((block, index) => {
    const entry = parsePorcelainBlock(block, index, refDates);
    if (!entry || entry.bare) return;
    if (entry.prunable) prunable.push(entry);
    else active.push(entry);
  });
  active.sort((a, b) => Number(b.main) - Number(a.main) || b.at - a.at || a.path.localeCompare(b.path));
  return { active, prunable };
}

export function findCurrentWorktree(cwd, activeList) {
  const target = normalizeWorktreePath(cwd);
  if (!target || !Array.isArray(activeList)) return null;
  let best = null;
  for (const item of activeList) {
    if (!pathInside(target, item.path)) continue;
    if (!best || item.path.length > best.path.length) best = item;
  }
  return best;
}

function spaceFolderOf(space, paneList) {
  const tabs = new Set((space.tabs ?? []).map((t) => t.id));
  const pane = (paneList ?? []).find((p) => tabs.has(p.tab) && p.cwd);
  return normalizeWorktreePath(pane?.cwd || space.folder || "");
}

export function findSpaceForWorktree(worktreePath, allWorktrees, machine, spaceList, paneList) {
  const target = normalizeWorktreePath(worktreePath);
  if (!target) return null;
  for (const space of spaceList ?? []) {
    if ((space.machine ?? null) !== (machine ?? null)) continue;
    const at = spaceFolderOf(space, paneList);
    if (!at || !pathInside(at, target)) continue;
    const deeper = (allWorktrees ?? []).some((w) => !pathsEqual(w.path, target) && w.path.length > target.length && pathInside(at, w.path));
    if (!deeper) return space;
  }
  return null;
}

export function worktreeRowTitle(item) {
  if (item.branch) return item.branch;
  const folder = folderBasename(item.path);
  if (item.shortHead) return `${folder} · ${item.shortHead}`;
  return folder || "detached";
}

export function worktreeRole(item, isCurrent, openSpace) {
  if (isCurrent) return { text: "Current", tone: "accent" };
  if (item.locked) return { text: "Locked", tone: "ansi3" };
  if (!item.main && item.merged && !item.dirty) return { text: "Merged", tone: "done" };
  if (openSpace) return { text: "Open", tone: "muted" };
  if (item.main) return { text: "Main", tone: "muted" };
  return null;
}

export function formatSyncDelta(ahead, behind) {
  const parts = [];
  if (ahead > 0) parts.push(`↑${ahead}`);
  if (behind > 0) parts.push(`↓${behind}`);
  return parts.join(" ");
}

function worktreeAttentionRank(item, status, isOpen) {
  if (status === "blocked") return 0;
  if (status === "done") return 1;
  if (status === "working") return 2;
  if (item.main) return 3;
  if (isOpen) return 4;
  return 5;
}

export function sortWorktreesByAttention(activeList, spaceByPath) {
  if (!Array.isArray(activeList)) return [];
  return [...activeList].sort((a, b) => {
    const spaceA = spaceByPath?.get(a.path) ?? null;
    const spaceB = spaceByPath?.get(b.path) ?? null;
    const rankA = worktreeAttentionRank(a, spaceA?.status ?? null, Boolean(spaceA));
    const rankB = worktreeAttentionRank(b, spaceB?.status ?? null, Boolean(spaceB));
    return rankA - rankB || (b.at ?? 0) - (a.at ?? 0) || a.path.localeCompare(b.path);
  });
}

export function findCleanableMergedWorktrees(activeList, currentPath = "") {
  if (!Array.isArray(activeList)) return [];
  return activeList.filter(
    (item) => !item.main && !item.locked && item.merged === true && item.dirty === 0 && !(currentPath && pathsEqual(item.path, currentPath)),
  );
}

export function formatWorktreesChip({ repo, active = [], prunable = [], currentPath = "" }) {
  if (!repo) return null;
  const current = findCurrentWorktree(currentPath, active);
  const count = active.length;
  const stale = prunable.length;
  const label = current?.branch ?? (current?.shortHead ? `detached ${current.shortHead}` : repo.name);
  if (current && !current.main) {
    const text = count > 1 ? `Worktree · ${count}` : "Worktree";
    return {
      text,
      active: true,
      tone: null,
      tip: `Linked worktree (${label}) · ${count} checkouts`,
    };
  }
  if (count > 1) {
    const staleNote = stale > 0 ? ` · ${stale} stale` : "";
    return {
      text: `${count} worktrees`,
      active: true,
      tone: null,
      tip: `${repo.name} · ${count} worktrees${staleNote}`,
    };
  }
  if (stale > 0) {
    return {
      text: `${stale} stale`,
      active: true,
      tone: "ansi3",
      tip: `${stale} stale worktree entries to prune`,
    };
  }
  return {
    text: "Worktrees",
    active: false,
    tone: null,
    tip: `${repo.name} · Manage Git worktrees`,
  };
}

async function runGit(cwd, args, machine, timeout) {
  const res = await exec("git", args, { cwd, on: machine ?? undefined, ...(timeout === undefined ? {} : { timeout }) });
  return {
    ok: res.code === 0,
    out: String(res.stdout ?? "").trim(),
    err: String(res.stderr ?? res.stdout ?? "").trim(),
  };
}

function repoNameFromMain(mainPath) {
  const parts = mainPath.split("/").filter(Boolean);
  const last = parts.at(-1) ?? "";
  if (last === ".bare" && parts.length >= 2) return parts.at(-2) ?? last;
  return last || "repo";
}

export async function loadWorktreesSnapshot(cwd, machine = null) {
  if (!cwd) return null;
  const [top, common] = await Promise.all([
    runGit(cwd, ["rev-parse", "--show-toplevel"], machine, 8000),
    runGit(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"], machine, 8000),
  ]);
  if (!top.ok || !common.ok) return null;
  const topNorm = normalizeWorktreePath(top.out);
  const commonNorm = normalizeWorktreePath(common.out);
  const main = commonNorm.endsWith("/.git") ? commonNorm.slice(0, -5) : commonNorm;
  const repo = {
    top: topNorm,
    main,
    name: repoNameFromMain(main),
    linked: !pathsEqual(main, topNorm),
  };
  const [list, refs] = await Promise.all([
    runGit(repo.main, ["-c", "core.quotePath=false", "worktree", "list", "--porcelain"], machine, 8000),
    runGit(repo.main, ["for-each-ref", "--format=%(refname:short)%09%(committerdate:unix)", "refs/heads"], machine, 8000),
  ]);
  if (!list.ok) return { repo, active: [], prunable: [] };
  const refDates = refs.ok ? parseRefDates(refs.out) : new Map();
  const parsed = parseWorktreeList(list.out, refDates);
  return { repo, active: parsed.active, prunable: parsed.prunable };
}

export async function enrichWorktrees(snapshot, machine = null) {
  if (!snapshot?.repo || !snapshot.active?.length) return snapshot;
  const mainEntry = snapshot.active.find((w) => w.main) ?? snapshot.active[0];
  const baseRef = mainEntry?.branch ?? "HEAD";
  const mergedTask = runGit(snapshot.repo.main, ["branch", "--merged", baseRef, "--format=%(refname:short)"], machine, 6000);
  const targets = snapshot.active.slice(0, MAX_ENRICH);
  const statusTasks = targets.map((item) =>
    runGit(item.path, ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v2", "--branch"], machine, 6000),
  );
  const [mergedRes, ...statusResults] = await Promise.all([mergedTask, ...statusTasks]);
  const mergedSet = mergedRes.ok ? parseMergedBranches(mergedRes.out) : new Set();
  const active = snapshot.active.map((item, idx) => {
    const st = idx < statusResults.length && statusResults[idx].ok ? parseStatusV2(statusResults[idx].out) : null;
    const isMerged = Boolean(!item.main && item.branch && mergedSet.has(item.branch));
    return {
      ...item,
      dirty: st ? st.dirty : item.dirty,
      ahead: st ? st.ahead : item.ahead,
      behind: st ? st.behind : item.behind,
      merged: isMerged,
    };
  });
  return { ...snapshot, active };
}

async function resolveRemoteHome(machine) {
  try {
    const shRes = await exec("sh", ["-c", 'printf %s "$HOME"'], { on: machine, timeout: 8000 });
    if (shRes.code === 0 && shRes.stdout.trim()) return normalizeWorktreePath(shRes.stdout.trim());
  } catch {
    const fallback = null;
    if (fallback) return fallback;
  }
  try {
    const psRes = await exec("powershell.exe", ["-NoProfile", "-Command", "[Console]::Write($HOME)"], { on: machine, timeout: 8000 });
    if (psRes.code === 0 && psRes.stdout.trim()) return normalizeWorktreePath(psRes.stdout.trim());
  } catch {
    return null;
  }
  return null;
}

export async function resolveWorktreeRoot(machine = null) {
  const userHome = machine ? await resolveRemoteHome(machine) : normalizeWorktreePath(home());
  if (!userHome) return { ok: false, error: "Could not resolve home directory." };
  let dir = "~/.herdr/worktrees";
  try {
    const raw = await readTextFile(`${appHome()}/settings.json`);
    const parsed = raw ? JSON.parse(raw) : {};
    if (typeof parsed?.worktrees?.directory === "string" && parsed.worktrees.directory.trim()) {
      dir = parsed.worktrees.directory.trim();
    }
  } catch {
    dir = "~/.herdr/worktrees";
  }
  let expanded = dir.replaceAll("\\", "/");
  if (expanded === "~" || expanded.startsWith("~/")) expanded = `${userHome}${expanded.slice(1)}`;
  const normalized = normalizeWorktreePath(expanded);
  const valid = normalized.startsWith("/") || isWinDrive(normalized);
  if (!valid) return { ok: false, error: "worktrees.directory must be absolute or start with ~/." };
  return { ok: true, root: normalized, userHome };
}

export async function createWorktree({ repo, branch, machine = null }) {
  const name = String(branch ?? "").trim();
  if (!name) return { ok: false, error: "Enter a branch name." };
  const check = await runGit(repo.main, ["check-ref-format", "--branch", name], machine, 8000);
  if (!check.ok) return { ok: false, error: "Invalid branch name." };
  const resolved = await resolveWorktreeRoot(machine);
  if (!resolved.ok) return { ok: false, error: resolved.error };
  const target = `${resolved.root}/${repo.name}/${branchSlug(name)}`;
  const refExists = await runGit(repo.main, ["show-ref", "--verify", "--quiet", `refs/heads/${name}`], machine, 8000);
  const args = refExists.ok ? ["worktree", "add", target, name] : ["worktree", "add", "-b", name, target, "HEAD"];
  const added = await runGit(repo.top, args, machine, 600_000);
  if (!added.ok) return { ok: false, error: added.err || "git worktree add failed." };
  return { ok: true, path: target, branch: name };
}

export async function checkWorktreeDirty(worktreePath, machine = null) {
  const res = await runGit(worktreePath, ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain"], machine, 10_000);
  if (!res.ok) return { ok: false, dirty: false, error: res.err || "git status failed." };
  return { ok: true, dirty: res.out !== "" };
}

export async function removeWorktree({ repo, path, force = false, machine = null }) {
  const args = ["worktree", "remove", ...(force ? ["--force"] : []), path];
  const res = await runGit(repo.main, args, machine, 600_000);
  if (!res.ok) return { ok: false, error: res.err || "git worktree remove failed." };
  return { ok: true };
}

export async function pruneWorktrees({ repo, machine = null }) {
  const res = await runGit(repo.main, ["worktree", "prune"], machine, 30_000);
  if (!res.ok) return { ok: false, error: res.err || "git worktree prune failed." };
  return { ok: true };
}
