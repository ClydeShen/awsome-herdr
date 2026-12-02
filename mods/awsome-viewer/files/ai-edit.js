import { agentSendState, fenceFor, itemAt, languageTag, nextIndex, parseSendResult as parseAgentSendResult, pickAgent, stripPasteEnd } from "../agent-send.js";

const LCS_CELL_LIMIT = 4_000_000;

export { agentSendState, fenceFor, itemAt, pickAgent };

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

export function selectionSpec(text, range) {
  const lines = text.split("\n");
  const start = Math.max(0, Math.min(range?.start ?? 0, text.length));
  const end = Math.max(0, Math.min(range?.end ?? 0, text.length));
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  const hasSelection = hi > lo;
  const startLine = text.slice(0, lo).split("\n").length;

  const endSlice = hasSelection && hi > lo && text[hi - 1] === "\n" ? hi - 1 : hi;
  const endLine = Math.max(startLine, text.slice(0, endSlice).split("\n").length);
  const code = lines.slice(startLine - 1, endLine).join("\n");
  const label = startLine === endLine ? `Line ${startLine}` : `Lines ${startLine}–${endLine}`;
  return { startLine, endLine, hasSelection, code, label };
}

export function parseSendResult(result) {
  return parseAgentSendResult(result, "Failed to send edit request");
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
  return stripPasteEnd(payload);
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

export function nextHunkIndex(current, count, delta) {
  return nextIndex(current, count, delta);
}
