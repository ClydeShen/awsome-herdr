// Pure logic for AI-assisted code editing and hunk-by-hunk review (docs/REQUIREMENTS.md §4.8b).
// Nothing here imports Herdr or gpui-*, so node can test every function directly.

const PASTE_END = "\u001b[201~";
const LCS_CELL_LIMIT = 4_000_000;

export const HUNK_HEADER_HEIGHT = 28;

const HUNK_BUTTONS = [
  { id: "keep", label: "Keep", w: 62 },
  { id: "revert", label: "Revert", w: 70 },
];
const CONFLICT_HUNK_BUTTONS = [
  { id: "keep", label: "Mine", w: 62 },
  { id: "revert", label: "Disk", w: 62 },
];
const BTN_GAP = 8;
const BTN_RIGHT_PAD = 12;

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

function languageTag(path) {
  const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
  const dot = name.lastIndexOf(".");
  if (dot < 0) return "";
  return LANGUAGE_BY_EXT.get(name.slice(dot + 1).toLowerCase()) ?? "";
}

export function fenceFor(code) {
  const runs = code.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  return "`".repeat(Math.max(3, longest + 1));
}

// Converts UTF-16 editor selection offsets into a 1-based inclusive whole-line scope.
export function selectionSpec(text, range) {
  const lines = text.split("\n");
  const start = Math.max(0, Math.min(range?.start ?? 0, text.length));
  const end = Math.max(0, Math.min(range?.end ?? 0, text.length));
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  const hasSelection = hi > lo;
  const startLine = text.slice(0, lo).split("\n").length;
  // If selection ends right at column 1 of the next line, exclude that trailing empty slice.
  const endSlice = hasSelection && hi > lo && text[hi - 1] === "\n" ? hi - 1 : hi;
  const endLine = Math.max(startLine, text.slice(0, endSlice).split("\n").length);
  const code = lines.slice(startLine - 1, endLine).join("\n");
  const label = startLine === endLine ? `Line ${startLine}` : `Lines ${startLine}–${endLine}`;
  return { startLine, endLine, hasSelection, code, label };
}

// Pick the target agent in `spaceId`: preferred address first, then focused, then highest `seq`.
export function pickAgent(agents, spaceId, preferredAddress) {
  const inSpace = agents.filter((a) => a.space === spaceId);
  if (inSpace.length === 0) return null;
  if (preferredAddress) {
    const preferred = inSpace.find((a) => a.address === preferredAddress);
    if (preferred) return preferred;
  }
  const focused = inSpace.find((a) => a.focused);
  if (focused) return focused;
  return inSpace.reduce((best, a) => (a.seq > best.seq ? a : best));
}

export function agentSendState(status, name) {
  if (!name) return { can: false, anyway: false, message: "No agent in this space", tone: "blocked" };
  if (status === "idle" || status === "done") return { can: true, anyway: false, message: null, tone: null };
  if (status === "working") {
    return { can: true, anyway: true, message: `${name} is working. It arrives as its next message.`, tone: "dim" };
  }
  if (status === "blocked") return { can: false, anyway: false, message: `${name} is waiting for you.`, tone: "blocked" };
  return { can: false, anyway: false, message: `${name} is not ready.`, tone: "blocked" };
}

export function parseSendResult(result) {
  if (result.code !== 0) {
    return { ok: false, started: false, error: (result.stderr || result.stdout || "Failed to send edit request").trim() };
  }
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch {
    return { ok: false, started: false, error: "Invalid response from hc send" };
  }
  if (!data || typeof data !== "object") {
    return { ok: false, started: false, error: "Invalid response from hc send" };
  }
  const started = Boolean(data.started);
  return { ok: started, started, error: started ? null : data.error || "Agent did not accept the message" };
}

export function formatAiEditPrompt({ relPath, startLine, endLine, hasSelection, code, instruction }) {
  const where = startLine === endLine ? `${relPath}:${startLine}` : `${relPath}:${startLine}-${endLine}`;
  const scopeNote = hasSelection
    ? `Please edit \`${relPath}\` on disk (focusing on lines ${startLine}-${endLine}):`
    : `Please edit \`${relPath}\` on disk (cursor at line ${startLine}):`;
  const fence = fenceFor(code);
  const lang = languageTag(relPath);
  const cleanInstruction = instruction.trim();
  const payload = `${scopeNote}\n\nInstruction: ${cleanInstruction}\n\n### ${where}\n${fence}${lang}\n${code}\n${fence}`;
  return payload.split(PASTE_END).join("");
}

function trimCommonLines(a, b) {
  let prefix = 0;
  const minLen = Math.min(a.length, b.length);
  while (prefix < minLen && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < minLen - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  return {
    prefix,
    aMid: a.slice(prefix, a.length - suffix),
    bMid: b.slice(prefix, b.length - suffix),
  };
}

function lcsOps(aMid, bMid) {
  const m = aMid.length;
  const n = bMid.length;
  if (m * n > LCS_CELL_LIMIT) {
    return [...aMid.map((line, i) => ({ type: "del", aIdx: i, text: line })), ...bMid.map((line, j) => ({ type: "add", bIdx: j, text: line }))];
  }
  const width = n + 1;
  const dp = new Int32Array((m + 1) * width);
  for (let i = m - 1; i >= 0; i--) {
    const row = i * width;
    const nextRow = (i + 1) * width;
    for (let j = n - 1; j >= 0; j--) {
      dp[row + j] = aMid[i] === bMid[j] ? dp[nextRow + j + 1] + 1 : Math.max(dp[nextRow + j], dp[row + j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (aMid[i] === bMid[j]) {
      ops.push({ type: "eq", aIdx: i, bIdx: j, text: aMid[i] });
      i++;
      j++;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      ops.push({ type: "del", aIdx: i, text: aMid[i] });
      i++;
    } else {
      ops.push({ type: "add", bIdx: j, text: bMid[j] });
      j++;
    }
  }
  while (i < m) ops.push({ type: "del", aIdx: i, text: aMid[i++] });
  while (j < n) ops.push({ type: "add", bIdx: j, text: bMid[j++] });
  return ops;
}

// Compute line-based hunks between `beforeText` and `afterText`.
// Each hunk stores 1-based `oldStart` / `newStart`, line counts, and `oldLines` / `newLines`.
export function computeHunks(beforeText, afterText) {
  if (beforeText === afterText) return [];
  const a = beforeText.split("\n");
  const b = afterText.split("\n");
  const { prefix, aMid, bMid } = trimCommonLines(a, b);
  const ops = lcsOps(aMid, bMid);
  const hunks = [];
  let cur = null;
  let oldCursor = prefix;
  let newCursor = prefix;

  const flush = () => {
    if (!cur) return;
    const index = hunks.length;
    hunks.push({
      id: `hunk-${index}-${cur.oldStart}-${cur.newStart}`,
      index,
      oldStart: cur.oldStart,
      oldCount: cur.oldLines.length,
      newStart: cur.newStart,
      newCount: cur.newLines.length,
      oldLines: cur.oldLines,
      newLines: cur.newLines,
    });
    cur = null;
  };

  for (const op of ops) {
    if (op.type === "eq") {
      flush();
      oldCursor++;
      newCursor++;
      continue;
    }
    if (!cur) cur = { oldStart: oldCursor + 1, newStart: newCursor + 1, oldLines: [], newLines: [] };
    if (op.type === "del") {
      cur.oldLines.push(op.text);
      oldCursor++;
    } else {
      cur.newLines.push(op.text);
      newCursor++;
    }
  }
  flush();
  return hunks;
}

// Reconstruct file text from `beforeText`, `hunks`, and per-hunk decisions ("keep" | "revert" | undefined).
export function buildResolvedText(beforeText, hunks, decisions) {
  const beforeLines = beforeText.split("\n");
  const out = [];
  let cursor = 0;
  for (const hunk of hunks) {
    const startIdx = hunk.oldStart - 1;
    while (cursor < startIdx) out.push(beforeLines[cursor++]);
    const decision = decisions[hunk.id];
    const chosen = decision === "revert" ? hunk.oldLines : hunk.newLines;
    out.push(...chosen);
    cursor += hunk.oldCount;
  }
  while (cursor < beforeLines.length) out.push(beforeLines[cursor++]);
  return out.join("\n");
}

// Build virtual-list rows for all unresolved (pending) hunks with surrounding context lines.
export function buildReviewRows(beforeText, hunks, decisions, contextLines = 3) {
  const beforeLines = beforeText.split("\n");
  const pending = hunks.filter((h) => !decisions[h.id]);
  const rows = [];
  for (let i = 0; i < pending.length; i++) {
    const hunk = pending[i];
    const startIdx = hunk.oldStart - 1;
    const preStart = Math.max(0, startIdx - contextLines);
    const postStart = startIdx + hunk.oldCount;
    const postEnd = Math.min(beforeLines.length, postStart + contextLines);
    const summary = `@@ -${hunk.oldStart},${hunk.oldCount} +${hunk.newStart},${hunk.newCount} @@`;
    rows.push({
      type: "hunk",
      key: `hdr-${hunk.id}`,
      hunkId: hunk.id,
      hunkIndex: i,
      text: summary,
    });
    for (let l = preStart; l < startIdx; l++) {
      rows.push({ type: "ctx", key: `pre-${hunk.id}-${l}`, line: l + 1, text: beforeLines[l] });
    }
    for (let k = 0; k < hunk.oldLines.length; k++) {
      rows.push({ type: "del", key: `del-${hunk.id}-${k}`, line: hunk.oldStart + k, text: hunk.oldLines[k] });
    }
    for (let k = 0; k < hunk.newLines.length; k++) {
      rows.push({ type: "add", key: `add-${hunk.id}-${k}`, line: hunk.newStart + k, text: hunk.newLines[k] });
    }
    for (let l = postStart; l < postEnd; l++) {
      rows.push({ type: "ctx", key: `post-${hunk.id}-${l}`, line: l + 1, text: beforeLines[l] });
    }
  }
  return rows;
}

export function hunkHeaderButtons(layoutWidth, rowHeight, mode = "ai") {
  if (layoutWidth < 320) return [];
  const defs = mode === "conflict" ? CONFLICT_HUNK_BUTTONS : HUNK_BUTTONS;
  const h = Math.min(20, rowHeight - 6);
  const y = Math.floor((rowHeight - h) / 2);
  const boxes = [];
  let x = layoutWidth - BTN_RIGHT_PAD;
  for (let i = defs.length - 1; i >= 0; i--) {
    const btn = defs[i];
    x -= btn.w;
    boxes.push({ id: btn.id, label: btn.label, x, y, w: btn.w, h });
    x -= BTN_GAP;
  }
  boxes.reverse();
  return boxes;
}

export function hitHunkButton(x, y, layoutWidth, rowHeight, mode = "ai") {
  const box = hunkHeaderButtons(layoutWidth, rowHeight, mode).find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
  return box ? box.id : null;
}

export function itemAt(y, sizes) {
  let top = 0;
  for (let i = 0; i < sizes.length; i++) {
    const h = sizes[i];
    if (y >= top && y < top + h) return { index: i, top };
    top += h;
  }
  return null;
}

export function nextHunkIndex(current, count, delta) {
  if (count <= 0) return -1;
  if (current < 0 || current >= count) return delta >= 0 ? 0 : count - 1;
  return (((current + delta) % count) + count) % count;
}
