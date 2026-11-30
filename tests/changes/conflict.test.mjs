import test from "node:test";
import assert from "node:assert/strict";
import {
  CONFLICT_HEADER_HEIGHT,
  cleanMergeMessage,
  parseInProgressState,
  inProgressLabel,
  inProgressCommands,
  abortConfirmText,
  stageConflictConfirmText,
  parseConflictBlocks,
  resolveBlock,
  wholeFileResolveCommands,
  conflictHeaderButtons,
  hitConflictButton,
  nextConflictIndex,
  resultPreviewRows,
  clampResultHeight,
  fileLineOfDiffRow,
  fileLineAtDiffIndex,
  diffIndexForFileLine,
} from "../../mods/awsome-changes/git/conflict.js";
import { changedFiles, conflictRows } from "../../mods/awsome-changes/git/model.js";

test("parseInProgressState detects priority and step counts", () => {
  assert.equal(parseInProgressState({}), null);

  assert.deepEqual(
    parseInProgressState({
      mergeHead: "abc123\n",
      rebaseMergeHead: "refs/heads/feature\n",
      rebaseMergeNum: "2\n",
      rebaseMergeEnd: "5\n",
    }),
    { kind: "rebase", step: 2, total: 5, branch: "feature" },
  );

  assert.deepEqual(
    parseInProgressState({
      rebaseApplyApplying: "",
      rebaseApplyNext: "1\n",
      rebaseApplyLast: "3\n",
    }),
    { kind: "rebase", step: 1, total: 3, branch: null },
  );

  assert.deepEqual(parseInProgressState({ mergeHead: "abc\n", mergeMsg: "Merge branch 'main'\n# Conflicts:\n#\ta.js\n" }), {
    kind: "merge",
    step: null,
    total: null,
    branch: null,
    mergeHead: "abc",
    mergeMessage: "Merge branch 'main'",
  });
  assert.deepEqual(parseInProgressState({ cherryPickHead: "abc\n" }), { kind: "cherry-pick", step: null, total: null, branch: null });
  assert.deepEqual(parseInProgressState({ revertHead: "abc\n" }), { kind: "revert", step: null, total: null, branch: null });
  assert.equal(cleanMergeMessage("# comment only\n"), "");
});

test("inProgressLabel, inProgressCommands, and abortConfirmText", () => {
  assert.equal(inProgressLabel(null), "");
  assert.equal(inProgressLabel({ kind: "merge" }), "Merging");
  assert.equal(inProgressLabel({ kind: "rebase", step: 2, total: 5 }), "Rebasing (2/5)");
  assert.equal(inProgressLabel({ kind: "rebase", step: null, total: null }), "Rebasing");
  assert.equal(inProgressLabel({ kind: "cherry-pick" }), "Cherry-picking");
  assert.equal(inProgressLabel({ kind: "revert" }), "Reverting");

  assert.deepEqual(inProgressCommands("merge", "continue"), ["-c", "core.editor=true", "merge", "--continue"]);
  assert.deepEqual(inProgressCommands("rebase", "abort"), ["rebase", "--abort"]);
  assert.equal(inProgressCommands("unknown", "continue"), null);

  const confirm = abortConfirmText({ kind: "rebase" });
  assert.equal(confirm.title, "Abort rebase?");
  assert.equal(confirm.danger, true);
  assert.equal(confirm.dontAsk, null);

  const stageConfirm = stageConflictConfirmText("src/app.js");
  assert.equal(stageConfirm.title, "Stage app.js with unresolved conflicts?");
  assert.equal(stageConfirm.action, "Stage anyway");
  assert.equal(stageConfirm.danger, true);
  assert.equal(stageConfirm.dontAsk, null);
});

test("parseConflictBlocks and resolveBlock handle LF, CRLF, diff3, and unclosed markers", () => {
  const sample =
    ["top", "<<<<<<< HEAD", "ours 1", "||||||| parent", "base 1", "=======", "theirs 1", ">>>>>>> branch", "bottom", "<<<<<<< HEAD", "unclosed"].join("\n") +
    "\n";

  const parsed = parseConflictBlocks(sample);
  assert.equal(parsed.eol, "\n");
  assert.equal(parsed.trailingNewline, true);
  assert.equal(parsed.blocks.length, 1);
  assert.deepEqual(parsed.blocks[0].yours, ["ours 1"]);
  assert.deepEqual(parsed.blocks[0].base, ["base 1"]);

  // Second well-formed block when unclosed marker is not present
  const two = ["a", "<<<<<<< HEAD", "one", "=======", "two", ">>>>>>> b", "mid", "<<<<<<< HEAD", "three", "=======", "four", ">>>>>>> b", "z"].join("\r\n");

  const parsedTwo = parseConflictBlocks(two);
  assert.equal(parsedTwo.eol, "\r\n");
  assert.equal(parsedTwo.trailingNewline, false);
  assert.equal(parsedTwo.blocks.length, 2);

  assert.equal(resolveBlock(two, 1, "both"), ["a", "<<<<<<< HEAD", "one", "=======", "two", ">>>>>>> b", "mid", "three", "four", "z"].join("\r\n"));
  assert.equal(resolveBlock(two, 0, "current"), ["a", "one", "mid", "<<<<<<< HEAD", "three", "=======", "four", ">>>>>>> b", "z"].join("\r\n"));
  assert.equal(resolveBlock(two, 0, "incoming"), ["a", "two", "mid", "<<<<<<< HEAD", "three", "=======", "four", ">>>>>>> b", "z"].join("\r\n"));
  assert.equal(resolveBlock(two, 5, "current"), null);
  assert.equal(resolveBlock(two, 0, "invalid"), null);
});

test("wholeFileResolveCommands handles content and delete/modify conflicts", () => {
  assert.deepEqual(wholeFileResolveCommands("UU", "current", "a.js"), [
    ["--literal-pathspecs", "checkout", "--ours", "--", "a.js"],
    ["--literal-pathspecs", "add", "--", "a.js"],
  ]);
  assert.deepEqual(wholeFileResolveCommands("AA", "incoming", "a.js"), [
    ["--literal-pathspecs", "checkout", "--theirs", "--", "a.js"],
    ["--literal-pathspecs", "add", "--", "a.js"],
  ]);
  assert.deepEqual(wholeFileResolveCommands("DU", "current", "a.js"), [["--literal-pathspecs", "rm", "-f", "--", "a.js"]]);
  assert.deepEqual(wholeFileResolveCommands("UD", "incoming", "a.js"), [["--literal-pathspecs", "rm", "-f", "--", "a.js"]]);
  assert.deepEqual(wholeFileResolveCommands("DU", "incoming", "a.js"), [
    ["--literal-pathspecs", "checkout", "--theirs", "--", "a.js"],
    ["--literal-pathspecs", "add", "--", "a.js"],
  ]);
  assert.deepEqual(wholeFileResolveCommands("DD", "current", "a.js"), [["--literal-pathspecs", "rm", "-f", "--", "a.js"]]);
});

test("conflictHeaderButtons, hitConflictButton, and nextConflictIndex", () => {
  assert.equal(CONFLICT_HEADER_HEIGHT, 28);
  assert.deepEqual(conflictHeaderButtons(360, 28), []);
  const buttons = conflictHeaderButtons(600, 28);
  assert.equal(buttons.length, 3);
  assert.deepEqual(
    buttons.map((b) => b.id),
    ["current", "incoming", "both"],
  );
  assert.equal(buttons[1].x - (buttons[0].x + buttons[0].w), 8);
  for (const b of buttons) {
    assert.equal(hitConflictButton(b.x + 2, b.y + 2, 600, 28), b.id);
  }
  assert.equal(hitConflictButton(10, 5, 600, 28), null);

  assert.equal(nextConflictIndex(-1, 0, 1), -1);
  assert.equal(nextConflictIndex(-1, 3, 1), 0);
  assert.equal(nextConflictIndex(-1, 3, -1), 2);
  assert.equal(nextConflictIndex(0, 3, -1), 2);
  assert.equal(nextConflictIndex(2, 3, 1), 0);
  assert.equal(nextConflictIndex(1, 3, 1), 2);
});

test("model exposes conflictCode and conflictIndex", () => {
  const [file] = changedFiles("DU deleted-by-us.txt\0", ["", ""]);
  assert.equal(file.conflict, true);
  assert.equal(file.conflictCode, "DU");

  const rows = conflictRows("<<<<<<< HEAD\r\na\r\n=======\r\nb\r\n>>>>>>> c\r\n");
  assert.equal(rows.count, 1);
  assert.equal(rows.inline[0].conflictIndex, 0);
  assert.equal(rows.split[0].conflictIndex, 0);
});

test("resultPreviewRows classifies plain, marker, conflict, and resolved lines", () => {
  assert.deepEqual(resultPreviewRows(""), []);
  const text = ["top", "<<<<<<< HEAD", "\tours", "=======", "theirs", ">>>>>>> b", "end"].join("\r\n");
  const preview = resultPreviewRows(text);
  assert.equal(preview.length, 7);
  assert.deepEqual(preview[0], { line: 1, kind: "plain", text: "top" });
  assert.deepEqual(preview[1], { line: 2, kind: "marker", text: "<<<<<<< HEAD", conflictIndex: 0 });
  assert.deepEqual(preview[2], { line: 3, kind: "conflict", text: "    ours" });
  assert.deepEqual(preview[3], { line: 4, kind: "marker", text: "=======" });
  assert.deepEqual(preview[4], { line: 5, kind: "conflict", text: "theirs" });
  assert.deepEqual(preview[5], { line: 6, kind: "marker", text: ">>>>>>> b" });
  assert.deepEqual(preview[6], { line: 7, kind: "plain", text: "end" });

  const resolved = resolveBlock(text, 0, "incoming");
  const cleanPreview = resultPreviewRows(resolved);
  assert.deepEqual(
    cleanPreview.map((r) => r.kind),
    ["plain", "plain", "plain"],
  );
  assert.equal(cleanPreview[1].text, "theirs");
});

test("clampResultHeight and bidirectional diff/result line mapping", () => {
  assert.equal(clampResultHeight(50, 600), 120);
  assert.equal(clampResultHeight(500, 600), 440);
  assert.equal(clampResultHeight(260.4, 600), 260);
  assert.equal(clampResultHeight(200, 220), 120);

  const inlineRows = [
    { kind: "@", text: "Conflict 1 of 1 · line 10", conflictIndex: 0 },
    { kind: " ", old: 8, next: 8, text: "ctx" },
    { kind: "yours", old: 11, next: 11, text: "ours" },
    { kind: "incoming", old: 13, next: 13, text: "theirs" },
  ];
  assert.equal(fileLineOfDiffRow(inlineRows[0]), null);
  assert.equal(fileLineOfDiffRow(inlineRows[1]), 8);
  assert.equal(fileLineAtDiffIndex(inlineRows, 0), 8);
  assert.equal(diffIndexForFileLine(inlineRows, 11), 2);
  assert.equal(diffIndexForFileLine(inlineRows, 99), 3);

  const splitRows = [
    { kind: "@", text: "Conflict 1 of 1 · line 10", conflictIndex: 0 },
    { kind: "pair", left: { kind: "yours", old: 11, text: "a" }, right: { kind: "incoming", next: 13, text: "b" } },
    { kind: "pair", left: null, right: { kind: "incoming", next: 14, text: "c" } },
  ];
  assert.equal(fileLineOfDiffRow(splitRows[1]), 11);
  assert.equal(fileLineOfDiffRow(splitRows[2]), 14);
  assert.equal(diffIndexForFileLine(splitRows, 14), 2);
});
