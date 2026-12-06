import { psQuote } from "./trash.js";

export const CLIPBOARD_MESSAGES = {
  none: "No files on the clipboard",
  noTool: "Install wl-clipboard or xclip",
};

export const MISSING_WAYLAND = 127;
export const MISSING_X11 = 128;

const GNOME_TYPE = "x-special/gnome-copied-files";
const URI_TYPE = "text/uri-list";

const JXA_COPY = `ObjC.import('AppKit');
function run(argv) {
  const urls = argv.map((p) => $.NSURL.fileURLWithPath(p));
  const pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  if (!pb.writeObjects($(urls))) throw new Error('Could not write to the clipboard');
}`;

const JXA_READ = `ObjC.import('AppKit');
function run() {
  const pb = $.NSPasteboard.generalPasteboard;
  const opts = $({ NSPasteboardURLReadingFileURLsOnlyKey: $.NSNumber.numberWithBool(true) });
  const list = ObjC.unwrap(pb.readObjectsForClassesOptions($([$.NSURL]), opts)) || [];
  return list.map((u) => ObjC.unwrap(u.path)).join('\\n');
}`;

const UTF8 = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;";
const psList = (paths) => `@(${paths.map(psQuote).join(", ")})`;
const powershell = (program, script) => ({ program, args: ["-NoProfile", "-NonInteractive", "-Command", script] });
const sh = (script, ...args) => ({ program: "/bin/sh", args: ["-c", script, "sh", ...args] });

const WSL_COPY = [
  "w=",
  'for p in "$@"; do q=$(wslpath -w -- "$p") || exit 1; q=$(printf %s "$q" | sed "s/\'/\'\'/g"); w="$w,\'$q\'"; done',
  'exec powershell.exe -NoProfile -NonInteractive -Command "Set-Clipboard -LiteralPath ${w#,}"',
].join("; ");

const ENCODE = [
  'enc() { printf %s "$1" | LC_ALL=C od -An -v -tu1 | LC_ALL=C awk \'{for(i=1;i<=NF;i++){c=$i;',
  'if((c>=48&&c<=57)||(c>=65&&c<=90)||(c>=97&&c<=122)||c==45||c==46||c==95||c==126||c==47)printf "%c",c;',
  'else printf "%%%02X",c}}\'; }',
].join("");

const LINUX_COPY = [
  ENCODE,
  `body() { printf copy; for p; do printf '\\nfile://'; enc "$p"; done; }`,
  `if [ -n "$WAYLAND_DISPLAY" ]; then command -v wl-copy >/dev/null || exit ${MISSING_WAYLAND}; body "$@" | wl-copy -t ${GNOME_TYPE} >/dev/null 2>&1`,
  `else command -v xclip >/dev/null || exit ${MISSING_X11}; body "$@" | xclip -selection clipboard -t ${GNOME_TYPE} -i >/dev/null 2>&1; fi`,
].join("; ");

const LINUX_READ = [
  `if [ -n "$WAYLAND_DISPLAY" ]; then command -v wl-paste >/dev/null || exit ${MISSING_WAYLAND}; t=$(wl-paste -l 2>/dev/null); get() { wl-paste -n -t "$1" 2>/dev/null; }`,
  `else command -v xclip >/dev/null || exit ${MISSING_X11}; t=$(xclip -selection clipboard -t TARGETS -o 2>/dev/null); get() { xclip -selection clipboard -t "$1" -o 2>/dev/null; }; fi`,
  `case "$t" in *${GNOME_TYPE}*) get ${GNOME_TYPE};; *${URI_TYPE}*) get ${URI_TYPE};; esac`,
  "exit 0",
].join("; ");

const POSIX_DIRS = ['for p; do q=$p; case "$p" in [A-Za-z]:*) q=$(wslpath -u -- "$p");; esac', `[ -d "$q" ] && printf '%s\\n' "$p"; done`, "exit 0"].join("; ");

export function copyFilesPlan({ platform, wsl = false }, paths) {
  if (platform === "windows") return powershell("powershell", `Set-Clipboard -LiteralPath ${psList(paths)}`);
  if (platform === "macos") return { program: "osascript", args: ["-l", "JavaScript", "-e", JXA_COPY, ...paths] };
  if (wsl) return sh(WSL_COPY, ...paths);
  return sh(LINUX_COPY, ...paths);
}

export function readFilesPlan({ platform, wsl = false }) {
  const read = `${UTF8} Get-Clipboard -Format FileDropList | ForEach-Object { $_.FullName }`;
  if (platform === "windows") return powershell("powershell", read);
  if (platform === "macos") return { program: "osascript", args: ["-l", "JavaScript", "-e", JXA_READ] };
  if (wsl) return powershell("powershell.exe", read);
  return sh(LINUX_READ);
}

export function dirsPlan(platform, paths) {
  if (platform === "windows") {
    return powershell("powershell", `${UTF8} foreach ($p in ${psList(paths)}) { if (Test-Path -LiteralPath $p -PathType Container) { $p } }`);
  }
  return sh(POSIX_DIRS, ...paths);
}

export function missingToolMessage(code) {
  return code === MISSING_WAYLAND || code === MISSING_X11 ? CLIPBOARD_MESSAGES.noTool : null;
}

const lines = (text) =>
  String(text ?? "")
    .split("\n")
    .map((l) => l.replace(/\r$/, ""))
    .filter((l) => l.trim() !== "");

export const parsePathLines = (text) => lines(text);

function decodeFileUri(line) {
  const rest = line.replace(/^file:\/\/(localhost)?/i, "");
  try {
    return decodeURIComponent(rest);
  } catch {
    return null;
  }
}

export const parseUriList = (text) =>
  lines(text)
    .filter((l) => /^file:/i.test(l))
    .map(decodeFileUri)
    .filter(Boolean);

export function freeName(name, taken, { fold = false, dir = false } = {}) {
  const key = fold ? (s) => s.toLowerCase() : (s) => s;
  if (!taken.has(key(name))) return name;
  const dot = dir ? -1 : name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 1; ; i++) {
    const count = i > 1 ? " " + i : "";
    const candidate = `${stem} copy${count}${ext}`;
    if (!taken.has(key(candidate))) return candidate;
  }
}

export const parseClipboard = ({ platform, wsl = false }, stdout) => (platform === "linux" && !wsl ? parseUriList(stdout) : parsePathLines(stdout));
