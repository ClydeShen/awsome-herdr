const PASTE_END = "\u001b[201~";

const INTRO = "Please address these review comments:";
const SNAPSHOT_NOTE = "Code and line numbers are snapshots from when each comment was saved; verify them against the current files.";

export const LONG_REVIEW_BYTES = 8192;

const LANGUAGE_BY_EXT = new Map([
  ["ts", "ts"],
  ["tsx", "tsx"],
  ["js", "js"],
  ["jsx", "jsx"],
  ["mjs", "js"],
  ["cjs", "js"],
  ["json", "json"],
  ["md", "md"],
  ["py", "py"],
  ["rs", "rs"],
  ["go", "go"],
  ["java", "java"],
  ["c", "c"],
  ["h", "c"],
  ["cpp", "cpp"],
  ["cs", "cs"],
  ["rb", "rb"],
  ["php", "php"],
  ["sh", "sh"],
  ["css", "css"],
  ["html", "html"],
  ["yml", "yaml"],
  ["yaml", "yaml"],
  ["toml", "toml"],
  ["sql", "sql"],
]);

const SIDE_ORDER = { LEFT: 0, RIGHT: 1 };

export function commentRange(c) {
  const first = c.start_line ?? c.line;
  const where = first === c.line ? `${c.path}:${c.line}` : `${c.path}:${first}-${c.line}`;
  return c.side === "LEFT" ? `${where} (removed lines)` : where;
}

export function fenceFor(code) {
  const runs = code.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  return "`".repeat(Math.max(3, longest + 1));
}

export function languageOf(path) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  if (dot < 0) return "";
  return LANGUAGE_BY_EXT.get(name.slice(dot + 1).toLowerCase()) ?? "";
}

function order(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

export function sortComments(list) {
  return [...list].sort(
    (a, b) => order(a.path, b.path) || (a.start_line ?? a.line) - (b.start_line ?? b.line) || a.line - b.line || SIDE_ORDER[a.side] - SIDE_ORDER[b.side],
  );
}

export function formatReview(list, note = "") {
  const parts = [`${INTRO}\n${SNAPSHOT_NOTE}`];
  const text = note.trim();
  if (text) parts.push(text);
  for (const c of sortComments(list)) {
    const fence = fenceFor(c.code);
    parts.push(`### ${commentRange(c)}\n${fence}${languageOf(c.path)}\n${c.code}\n${fence}\nComment: ${c.body}`);
  }
  return parts.join("\n\n").split(PASTE_END).join("");
}

export function reviewSummary(list) {
  return { count: list.length, files: new Set(list.map((c) => c.path)).size };
}

export function summaryText(list) {
  const { count, files } = reviewSummary(list);
  return `${count} ${count === 1 ? "comment" : "comments"} in ${files} ${files === 1 ? "file" : "files"}`;
}

export function isLongReview(text) {
  let bytes = 0;
  for (const ch of text) bytes += utf8Length(ch.codePointAt(0));
  return bytes > LONG_REVIEW_BYTES;
}

function utf8Length(code) {
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
}

export function sendState(status, name) {
  if (!name) {
    return { can: false, anyway: false, message: "No agent in this space", tone: "blocked" };
  }
  if (status === "idle" || status === "done") {
    return { can: true, anyway: false, message: null, tone: null };
  }
  if (status === "working") {
    return {
      can: true,
      anyway: true,
      message: `${name} is working. It arrives as its next message.`,
      tone: "dim",
    };
  }
  if (status === "blocked") {
    return { can: false, anyway: false, message: `${name} is waiting for you.`, tone: "blocked" };
  }

  return { can: false, anyway: false, message: `${name} is not ready.`, tone: "blocked" };
}

export function isOutdated(c, lines) {
  if (!lines) return true;
  if (c.line > lines.length) return true;
  const first = c.start_line ?? c.line;
  for (let i = first - 1; i < c.line; i++) {
    if (typeof lines[i] !== "string") return true;
  }
  return lines.slice(first - 1, c.line).join("\n") !== c.code;
}

export function newComment({ root, on, path, side, start_line, line, body, code }, now = Date.now()) {
  return {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    root,
    on,
    path,
    side,
    line,
    start_line: start_line ?? line,
    body: body.trim(),
    code,
    at: now,
  };
}

export function canAdd(body) {
  return body.trim() !== "";
}
