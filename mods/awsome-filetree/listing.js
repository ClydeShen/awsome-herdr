// The Files tree's folder reads: one folder's entries (sh, or PowerShell on Windows) and the file
// index that search walks. Reads only; the parsing is in util.js.
import { exec, home, window } from "herdr";
import { parsePosixStat, parseNulList, dirsOf, sortEntries, searchIndex } from "./util.js";
import { psQuote } from "./fileops.js";

const NAME = "awsome-filetree";

export const PER_FOLDER = 2000;
const MAX_INDEX = 20000;
// Read-only git flags: reads write nothing under .git (no index refresh or lock, no fsmonitor cookie). The
// folder watch would see such writes, and every refresh would start the next one. Shared with data.js.
export const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
// Used by the fallback walk (walkIndex) only; git, rg and fd follow the ignore rules themselves.
const PRUNE = [".git", "node_modules", "target", ".venv", "__pycache__", "dist", ".next"];
const HOME_PRUNE = ["Library", "AppData", ".Trash"];

export const windows = (on) => !on && window()?.platform === "windows";

// Windows lists with `sh` when it is there (Git for Windows brings it; about 30 ms a call) and with
// PowerShell otherwise (about 200 ms: a PowerShell process takes that long to start).
let shRuns;
export const hasSh = () =>
  (shRuns ??= exec("sh", ["-c", "true"], { timeout: 10000 }).then(
    (r) => r.code === 0,
    () => false,
  ));

export async function listDir(path, on) {
  if (!windows(on)) return listPosix(path, on);
  if (await hasSh()) {
    try {
      return await listPosix(path, on);
    } catch {
      /* a path sh cannot take: PowerShell can */
    }
  }
  return listPowerShell(path);
}

export async function listPowerShell(path) {
  const r = await exec(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      `& { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First ${PER_FOLDER + 1} | ForEach-Object { $rp = [bool]($_.Attributes -band [IO.FileAttributes]::ReparsePoint); @{ name=$_.Name; dir=($_.PSIsContainer -and -not $rp); link=$rp; size=$(if ($_.PSIsContainer) {0} else {$_.Length}); mtime=[DateTimeOffset]::new($_.LastWriteTimeUtc).ToUnixTimeMilliseconds() } }) | ConvertTo-Json -Compress } ${psQuote(path)}`,
    ],
    { timeout: 10000 },
  );
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const raw = JSON.parse(r.stdout || "[]"),
    list = Array.isArray(raw) ? raw : [raw];
  return { entries: sortEntries(list.slice(0, PER_FOLDER)), more: list.length > PER_FOLDER };
}

export async function listPosix(path, on) {
  // One stat call for the folder: GNU's -c, else BSD's -f. "/" can't be in a name, so it splits.
  const script = `cd "$1" 2>/dev/null || exit 3; set --; for p in * .[!.]* ..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; [ "$p" = .git ] && continue; set -- "$@" "$p"; [ $# -gt ${PER_FOLDER} ] && break; done; [ $# -eq 0 ] && exit 0; if stat -c %s . >/dev/null 2>&1; then stat -c '%F/%s/%Y/%n' -- "$@"; else stat -f '%HT/%z/%m/%N' -- "$@"; fi; exit 0`;
  const r = await exec("sh", ["-c", script, NAME, path], { on, timeout: 10000 });
  if (r.code === 3) throw new Error("Cannot open this folder");
  const list = parsePosixStat(r.stdout);
  return { entries: sortEntries(list.slice(0, PER_FOLDER)), more: list.length > PER_FOLDER };
}

// rg and fd are looked up once per target (this machine or a remote one), like hasSh.
const tools = new Map();
export const hasTool = (name, on) => {
  const key = `${on ?? ""} ${name}`;
  if (!tools.has(key))
    tools.set(
      key,
      exec(name, ["--version"], { on, timeout: 10000 }).then(
        (r) => r.code === 0,
        () => false,
      ),
    );
  return tools.get(key);
};

// The file index, root-relative with "/" separators: git first (it follows .gitignore), then rg or fd
// outside a repository, then the walk. Each step returns null when it does not apply.
export async function buildIndex(root, on) {
  const atHome = root === home() || root === "/";
  const depth = atHome ? 5 : 12;
  const files = (await gitFiles(root, on)) ?? (await toolFiles(root, on, depth, [...PRUNE, ...(atHome ? HOME_PRUNE : [])]));
  if (!files) return walkIndex(root, on, atHome, depth);
  const list = files.slice(0, MAX_INDEX);
  return { dirs: dirsOf(list), ...searchIndex(list) };
}

// Tracked and untracked (not ignored) files, minus the tracked ones deleted from the work tree. Null outside
// a repository. Paths come relative to root, also when root is a folder inside the repository.
async function gitFiles(root, on) {
  const git = (args) => exec("git", [...READ, ...args], { cwd: root, on, timeout: 30000 });
  const [files, gone] = await Promise.all([
    git(["-c", "core.quotepath=off", "ls-files", "-z", "--cached", "--others", "--exclude-standard"]),
    git(["ls-files", "-z", "--deleted"]),
  ]);
  if (files.code !== 0) return null;
  const deleted = new Set(parseNulList(gone.stdout));
  return parseNulList(files.stdout).filter((p) => !deleted.has(p));
}

// rg, else fd, outside a repository; null when neither runs. Outside a repository neither reads a
// .gitignore, so the same folders the walk skips (node_modules, build output, the home's system
// folders) are excluded here too, or they would fill the index's cap.
async function toolFiles(root, on, depth, skip) {
  if (await hasTool("rg", on)) {
    const globs = skip.flatMap((n) => ["-g", `!${n}`]);
    const r = await exec("rg", ["--files", "--hidden", ...globs, "--max-depth", String(depth), "--null"], { cwd: root, on, timeout: 30000 });
    return parseNulList(r.stdout);
  }
  if (await hasTool("fd", on)) {
    const excludes = skip.flatMap((n) => ["--exclude", n]);
    const r = await exec("fd", ["--type", "f", "--hidden", ...excludes, "--max-depth", String(depth), "--print0", "."], { cwd: root, on, timeout: 30000 });
    return parseNulList(r.stdout);
  }
  return null;
}

// The fallback walk: PowerShell on Windows without sh, else find. Keeps the PRUNE lists and the depth limit.
async function walkIndex(root, on, atHome, depth) {
  if (windows(on)) {
    const r = await exec(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        `& { param($p) $b = (Resolve-Path -LiteralPath $p).Path.TrimEnd('\\'); Get-ChildItem -LiteralPath $b -Recurse -Force -Depth ${depth} -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '[\\\\/](\\.git|node_modules|target|\\.venv|__pycache__|dist|\\.next)([\\\\/]|$)' } | Select-Object -First 40000 | ForEach-Object { $(if ($_.PSIsContainer) {'d'} else {'f'}) + ($_.FullName.Substring($b.Length + 1) -replace '\\\\', '/') } } ${psQuote(root)}`,
      ],
      { timeout: 30000 },
    );
    const dirs = new Set(),
      all = [];
    for (const line of r.stdout.split(/\r?\n/))
      if (line.length > 1) {
        const rel = line.slice(1);
        all.push(rel);
        if (line[0] === "d") dirs.add(rel);
      }
    return { dirs, ...searchIndex(all) };
  }
  const names = [...PRUNE, ...(atHome ? HOME_PRUNE : [])].map((n) => `-name '${n}'`).join(" -o ");
  const script = `cd "$1" || exit 3; find . -maxdepth ${depth} \\( ${names} \\) -prune -o -type d -print 2>/dev/null | head -n 20000; echo //; find . -maxdepth ${depth} \\( ${names} \\) -prune -o ! -type d -print 2>/dev/null | head -n 40000`;
  const r = await exec("sh", ["-c", script, NAME, root], { on, timeout: 30000 });
  const dirs = new Set(),
    all = [];
  let inDirs = true;
  for (const line of r.stdout.split("\n")) {
    if (line === "//") {
      inDirs = false;
      continue;
    }
    if (!line.startsWith("./")) continue;
    const rel = line.slice(2);
    all.push(rel);
    if (inDirs) dirs.add(rel);
  }
  return { dirs, ...searchIndex(all) };
}
