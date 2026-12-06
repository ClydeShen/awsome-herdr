import { trashPlan, psQuote } from "./trash.js";

export { trashPlan, psQuote };

export const MESSAGES = {
  trashFailed: (name) => `Could not move “${name}” to the Trash`,
  trashDone: (name) => `Moved “${name}” to the Trash`,
  notEmpty: "Not empty; left in place",
  remoteDisabled: "The folder is on another machine",
};

const RESERVED = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "COM5",
  "COM6",
  "COM7",
  "COM8",
  "COM9",
  "LPT1",
  "LPT2",
  "LPT3",
  "LPT4",
  "LPT5",
  "LPT6",
  "LPT7",
  "LPT8",
  "LPT9",
]);

export const casePolicy = (platform) => platform === "macos" || platform === "windows";

const sameName = (platform, a, b) => (casePolicy(platform) ? a.toLowerCase() === b.toLowerCase() : a === b);

const invalidSegment = (seg, platform) => {
  if (seg === "." || seg === "..") return true;
  if (seg.includes("\0")) return true;
  if (platform === "windows") {
    if (/[<>:"|?*]/.test(seg)) return true;
    if (/[ .]$/.test(seg)) return true;
    if (RESERVED.has(seg.split(".")[0].toUpperCase())) return true;
  }
  return false;
};

export function validateName(name, { platform, taken = [] } = {}) {
  const fail = (error) => ({ error, warning: null });
  if (name.trim() === "") return fail("Enter a name");
  if (/^[/\\]/.test(name)) return fail("No leading slash");

  const segments = name.split(/[/\\]/).filter((s) => s !== "");
  const first = segments[0];
  if (taken.some((t) => sameName(platform, t, first))) {
    return fail(`“${first}” already exists`);
  }
  const bad = segments.find((seg) => invalidSegment(seg, platform));
  if (bad !== undefined) {
    return fail(`“${bad}” is not a valid name`);
  }
  const warning = name !== name.trim() ? "Leading or trailing space" : null;
  return { error: null, warning };
}

const splitLeaf = (platform, abs) => {
  const re = platform === "windows" ? /[\\/]/g : /\//g;
  let idx = -1;
  for (const m of abs.matchAll(re)) idx = m.index;
  return { dir: abs.slice(0, idx + 1), leaf: abs.slice(idx + 1) };
};

const POSIX_FILE = 'mkdir -p -- "$(dirname -- "$1")" && { set -C; : > "$1"; }';
const POSIX_FOLDER = 'mkdir -p -- "$(dirname -- "$1")" && mkdir -- "$1"';

const POSIX_COPY = '[ ! -e "$2" ] && [ ! -L "$2" ] && cp -R -- "$1" "$2"';
const WSL_COPY_FROM_WINDOWS = 'f=$(wslpath -u -- "$1") && [ ! -e "$2" ] && [ ! -L "$2" ] && cp -R -- "$f" "$2"';
const windowsPath = (p) => /^([A-Za-z]:|[/\\]{2})/.test(p);
const POSIX_RENAME = '[ ! -e "$2" ] && [ ! -L "$2" ] && mv -n -- "$1" "$2" && { [ ! -e "$1" ] && [ ! -L "$1" ] && { [ -e "$2" ] || [ -L "$2" ]; }; }';

const POSIX_REMOVE_EMPTY_FILE = '[ -f "$1" ] && [ ! -L "$1" ] && [ ! -s "$1" ] && rm -- "$1"';
const POSIX_REMOVE_EMPTY_FOLDER = 'rmdir -- "$1"';

const posix = (script, abs, ...more) => ({ program: "/bin/sh", args: ["-c", script, "sh", abs, ...more] });
const powershell = (script) => ({ program: "powershell", args: ["-NoProfile", "-NonInteractive", "-Command", script] });

export function createPlan(platform, kind, abs) {
  if (platform === "windows") {
    const q = psQuote(abs);
    const guard = `$p = ${q}; if (Test-Path -LiteralPath $p) { throw 'exists' }`;
    if (kind === "folder") return powershell(`${guard}; [void][System.IO.Directory]::CreateDirectory($p)`);
    return powershell(
      `${guard}; [void][System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($p)); [System.IO.File]::Open($p, [System.IO.FileMode]::CreateNew).Dispose()`,
    );
  }
  return posix(kind === "folder" ? POSIX_FOLDER : POSIX_FILE, abs);
}

export function renamePlan(platform, from, to, tag = "0") {
  if (from === to) return [];
  const a = splitLeaf(platform, from);
  const b = splitLeaf(platform, to);
  const caseOnly = sameName(platform, from, to) && casePolicy(platform);

  if (platform === "windows") {
    const step = (src, leafName) => powershell(`Rename-Item -LiteralPath ${psQuote(src)} -NewName ${psQuote(leafName)} -ErrorAction Stop`);
    if (!caseOnly) return [step(from, b.leaf)];
    const temp = `.${a.leaf}.rename-${tag}`;
    return [step(from, temp), step(a.dir + temp, b.leaf)];
  }
  if (caseOnly && casePolicy(platform)) {
    const temp = `${a.dir}.${a.leaf}.rename-${tag}`;
    return [posix(POSIX_RENAME, from, temp), posix(POSIX_RENAME, temp, to)];
  }
  return [posix(POSIX_RENAME, from, to)];
}

export function movePlan(platform, from, to) {
  if (platform === "windows") {
    return [
      powershell(
        `if (Test-Path -LiteralPath ${psQuote(to)}) { exit 1 }; Move-Item -LiteralPath ${psQuote(from)} -Destination ${psQuote(to)} -ErrorAction Stop`,
      ),
    ];
  }
  return [posix(POSIX_RENAME, from, to)];
}

export function copyPlan(platform, from, to) {
  if (platform === "windows") {
    return [
      powershell(
        `if (Test-Path -LiteralPath ${psQuote(to)}) { exit 1 }; Copy-Item -LiteralPath ${psQuote(from)} -Destination ${psQuote(to)} -Recurse -ErrorAction Stop`,
      ),
    ];
  }
  return [posix(windowsPath(from) ? WSL_COPY_FROM_WINDOWS : POSIX_COPY, from, to)];
}

export function removeEmptyPlan(platform, kind, abs) {
  if (platform === "windows") {
    const q = psQuote(abs);
    if (kind === "folder") {
      return powershell(
        `$c = @(Get-ChildItem -LiteralPath ${q} -Force -ErrorAction Stop); if ($c.Count -eq 0) { Remove-Item -LiteralPath ${q} -ErrorAction Stop } else { exit 1 }`,
      );
    }
    return powershell(
      `$i = Get-Item -LiteralPath ${q} -ErrorAction Stop; if ($i.Length -eq 0) { Remove-Item -LiteralPath ${q} -ErrorAction Stop } else { exit 1 }`,
    );
  }
  return posix(kind === "folder" ? POSIX_REMOVE_EMPTY_FOLDER : POSIX_REMOVE_EMPTY_FILE, abs);
}
