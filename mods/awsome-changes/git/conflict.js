// Pure conflict resolution and in-progress Git operation logic (docs/REQUIREMENTS.md §4.12).
// No Herdr APIs or filesystem access belong here, so node can test every rule.
import { expandTabs } from "./model.js";

const POSITIVE_INT = /^\d+$/;

function positiveInt(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!POSITIVE_INT.test(trimmed)) return null;
  const value = Number(trimmed);
  return value > 0 ? value : null;
}

function cleanBranchRef(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim().replace(/^refs\/heads\//, "");
  return trimmed || null;
}

function parseRebaseState(files) {
  const isMerge = files.rebaseMergeHead != null;
  if (!isMerge && files.rebaseApplyApplying == null) return null;
  const step = positiveInt(isMerge ? files.rebaseMergeNum : files.rebaseApplyNext);
  const total = positiveInt(isMerge ? files.rebaseMergeEnd : files.rebaseApplyLast);
  return {
    kind: "rebase",
    step,
    total: step && total && total >= step ? total : null,
    branch: isMerge ? cleanBranchRef(files.rebaseMergeHead) : null,
  };
}

/** Strip `#` comment lines and surrounding blank lines from `.git/MERGE_MSG`. */
export function cleanMergeMessage(raw) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .join("\n")
    .trim();
}

/**
 * Determine the active in-progress Git operation from `.git` state files.
 * Missing files must be passed as `null`. Priority: rebase > merge > cherry-pick > revert.
 */
export function parseInProgressState(files) {
  const rebase = parseRebaseState(files);
  if (rebase) return rebase;
  if (files.mergeHead != null) {
    const mergeHead = typeof files.mergeHead === "string" ? files.mergeHead.trim() || null : null;
    const mergeMessage = cleanMergeMessage(files.mergeMsg);
    return { kind: "merge", step: null, total: null, branch: null, mergeHead, mergeMessage: mergeMessage || null };
  }
  if (files.cherryPickHead != null) return { kind: "cherry-pick", step: null, total: null, branch: null };
  if (files.revertHead != null) return { kind: "revert", step: null, total: null, branch: null };
  return null;
}

const IN_PROGRESS_TITLE = {
  merge: "Merging",
  rebase: "Rebasing",
  "cherry-pick": "Cherry-picking",
  revert: "Reverting",
};

/** Short heading shown in the Changes sidebar banner. */
export function inProgressLabel(state) {
  if (!state) return "";
  const base = IN_PROGRESS_TITLE[state.kind] ?? "";
  if (state.kind === "rebase" && state.step && state.total) {
    return `${base} (${state.step}/${state.total})`;
  }
  return base;
}

/** Git CLI arguments for continuing or aborting an in-progress operation. */
export function inProgressCommands(kind, action) {
  if (!IN_PROGRESS_TITLE[kind]) return null;
  if (action === "continue") return ["-c", "core.editor=true", kind, "--continue"];
  if (action === "abort") return [kind, "--abort"];
  return null;
}

const ABORT_CONFIRM = {
  merge: {
    title: "Abort merge?",
    note: "Merge resolution changes will be lost.",
    action: "Abort merge",
  },
  rebase: {
    title: "Abort rebase?",
    note: "Rebase progress will be discarded.",
    action: "Abort rebase",
  },
  "cherry-pick": {
    title: "Abort cherry-pick?",
    note: "Cherry-pick changes will be discarded.",
    action: "Abort cherry-pick",
  },
  revert: {
    title: "Abort revert?",
    note: "Revert changes will be discarded.",
    action: "Abort revert",
  },
};

/** Confirmation dialog payload for `confirm.js`. */
export function abortConfirmText(state) {
  const copy = ABORT_CONFIRM[state?.kind] ?? ABORT_CONFIRM.merge;
  return { ...copy, danger: true, dontAsk: null };
}

/** Confirmation dialog when staging a file that still has conflict markers. */
export function stageConflictConfirmText(path) {
  const name = (path ?? "").split("/").pop() || "file";
  return {
    title: `Stage ${name} with unresolved conflicts?`,
    note: "Conflict markers remain.",
    action: "Stage anyway",
    danger: true,
    dontAsk: null,
  };
}

function readConflictBlock(lines, start, index) {
  const openMatch = /^<{7}(?: (.*))?$/.exec(lines[start]);
  const openLabel = openMatch?.[1] ?? "";
  const yours = [];
  const base = [];
  const incoming = [];
  let section = "yours";
  let baseMarker = -1;
  let divider = -1;

  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (section === "yours" && /^\|{7}( |$)/.test(line)) {
      baseMarker = i;
      section = "base";
    } else if (section !== "incoming" && line === "=======") {
      divider = i;
      section = "incoming";
    } else if (section === "incoming" && /^>{7}(?: (.*))?$/.test(line)) {
      const closeMatch = /^>{7}(?: (.*))?$/.exec(line);
      return {
        index,
        start,
        baseMarker,
        divider,
        end: i,
        openLabel,
        closeLabel: closeMatch?.[1] ?? "",
        yours,
        base,
        incoming,
      };
    } else if (section === "yours") {
      yours.push(line);
    } else if (section === "base") {
      base.push(line);
    } else {
      incoming.push(line);
    }
  }
  return null;
}

/**
 * Parse Git conflict markers from file text, preserving EOL and trailing newline info.
 * Unclosed markers are left as plain text.
 */
export function parseConflictBlocks(text) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const normalized = text.replace(/\r\n/g, "\n");
  const trailingNewline = normalized.endsWith("\n");
  const body = trailingNewline ? normalized.slice(0, -1) : normalized;
  const lines = body === "" && !trailingNewline ? [] : body.split("\n");
  const blocks = [];

  for (let i = 0; i < lines.length;) {
    const block = /^<{7}( |$)/.test(lines[i]) ? readConflictBlock(lines, i, blocks.length) : null;
    if (!block) {
      i++;
      continue;
    }
    blocks.push(block);
    i = block.end + 1;
  }

  return { eol, trailingNewline, lines, blocks };
}

function pickReplacement(block, choice) {
  if (choice === "current") return block.yours;
  if (choice === "incoming") return block.incoming;
  return [...block.yours, ...block.incoming];
}

/**
 * Replace one conflict block (`blockIndex`) with `"current"`, `"incoming"`, or `"both"`.
 * Returns `null` when `blockIndex` or `choice` is invalid.
 */
export function resolveBlock(text, blockIndex, choice) {
  if (!Number.isInteger(blockIndex) || blockIndex < 0) return null;
  if (choice !== "current" && choice !== "incoming" && choice !== "both") return null;
  const parsed = parseConflictBlocks(text);
  const block = parsed.blocks[blockIndex];
  if (!block) return null;

  const replacement = pickReplacement(block, choice);
  const nextLines = [...parsed.lines.slice(0, block.start), ...replacement, ...parsed.lines.slice(block.end + 1)];
  if (!nextLines.length) return "";
  return `${nextLines.join(parsed.eol)}${parsed.trailingNewline ? parsed.eol : ""}`;
}

/**
 * Git commands to accept one whole side of a conflicted file and stage it.
 * Handles delete/modify (`DU`/`UD`/`DD`) via `git rm -f`.
 */
export function wholeFileResolveCommands(conflictCode, side, path) {
  if (side !== "current" && side !== "incoming") return [];
  const remove =
    (side === "current" && (conflictCode === "DU" || conflictCode === "DD")) || (side === "incoming" && (conflictCode === "UD" || conflictCode === "DD"));
  if (remove) {
    return [["--literal-pathspecs", "rm", "-f", "--", path]];
  }
  const flag = side === "current" ? "--ours" : "--theirs";
  return [
    ["--literal-pathspecs", "checkout", flag, "--", path],
    ["--literal-pathspecs", "add", "--", path],
  ];
}

export const CONFLICT_HEADER_HEIGHT = 28;

const CONFLICT_BUTTONS = [
  { id: "current", label: "Current", w: 70 },
  { id: "incoming", label: "Incoming", w: 78 },
  { id: "both", label: "Both", w: 46 },
];
const BTN_GAP = 8;
const BTN_RIGHT_PAD = 12;

/**
 * Right-aligned compact button boxes inside a conflict heading row.
 * Returns `[]` when the viewport is narrower than 380px.
 */
export function conflictHeaderButtons(layoutWidth, rowHeight) {
  if (layoutWidth < 380) return [];
  const h = Math.min(20, rowHeight - 6);
  const y = Math.floor((rowHeight - h) / 2);
  const boxes = [];
  let x = layoutWidth - BTN_RIGHT_PAD;
  for (let i = CONFLICT_BUTTONS.length - 1; i >= 0; i--) {
    const btn = CONFLICT_BUTTONS[i];
    x -= btn.w;
    boxes.push({ id: btn.id, label: btn.label, x, y, w: btn.w, h });
    x -= BTN_GAP;
  }
  boxes.reverse();
  return boxes;
}

/** Hit-test (x, y) in conflict heading row coordinates; returns button id or null. */
export function hitConflictButton(x, y, layoutWidth, rowHeight) {
  const box = conflictHeaderButtons(layoutWidth, rowHeight).find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
  return box ? box.id : null;
}

/** Wrapped 0-based conflict index for Prev/Next navigation, or -1 when `count <= 0`. */
export function nextConflictIndex(current, count, delta) {
  if (count <= 0) return -1;
  if (current < 0 || current >= count) return delta >= 0 ? 0 : count - 1;
  return (((current + delta) % count) + count) % count;
}

function classifyBlockLine(block, index, text) {
  if (index === block.start) return { kind: "marker", text, conflictIndex: block.index };
  if (index === block.baseMarker || index === block.divider || index === block.end) return { kind: "marker", text };
  return { kind: "conflict", text };
}

/**
 * Full-file rows for the live bottom Result preview pane on a conflicted file.
 * Highlights unresolved conflict blocks and keeps line numbers aligned with disk.
 */
export function resultPreviewRows(text) {
  if (typeof text !== "string" || text === "") return [];
  const { lines, blocks } = parseConflictBlocks(text);
  const rows = [];
  let blockIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    while (blockIdx < blocks.length && i > blocks[blockIdx].end) blockIdx++;
    const block = blocks[blockIdx];
    const expanded = expandTabs(lines[i]);
    if (block && i >= block.start && i <= block.end) {
      rows.push({ line: i + 1, ...classifyBlockLine(block, i, expanded) });
    } else {
      rows.push({ line: i + 1, kind: "plain", text: expanded });
    }
  }
  return rows;
}

/** Clamp the bottom Result pane height to `[120, max(120, totalHeight - 160)]`. */
export function clampResultHeight(height, totalHeight) {
  const max = Math.max(120, Math.round(totalHeight) - 160);
  return Math.max(120, Math.min(max, Math.round(height)));
}

/** 1-based file line number for an inline or split conflict diff row, or null. */
export function fileLineOfDiffRow(row) {
  if (!row) return null;
  if (row.kind === "pair") {
    return row.left?.old ?? row.right?.next ?? null;
  }
  if (typeof row.next === "number") return row.next;
  if (typeof row.old === "number") return row.old;
  return null;
}

/** Nearest 1-based file line number around `index` (forward then backward), or 1. */
export function fileLineAtDiffIndex(rows, index) {
  if (!rows?.length) return 1;
  const start = Math.max(0, Math.min(rows.length - 1, index));
  for (let i = start; i < rows.length; i++) {
    const line = fileLineOfDiffRow(rows[i]);
    if (line !== null) return line;
  }
  for (let i = start - 1; i >= 0; i--) {
    const line = fileLineOfDiffRow(rows[i]);
    if (line !== null) return line;
  }
  return 1;
}

/** First diff row index whose file line is >= `fileLine`, or last lined row if past end. */
export function diffIndexForFileLine(rows, fileLine) {
  if (!rows?.length) return 0;
  let last = 0;
  for (let i = 0; i < rows.length; i++) {
    const line = fileLineOfDiffRow(rows[i]);
    if (line === null) continue;
    last = i;
    if (line >= fileLine) return i;
  }
  return last;
}
