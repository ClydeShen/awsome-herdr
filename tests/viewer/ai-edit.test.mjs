import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  HUNK_HEADER_HEIGHT,
  agentSendState,
  buildResolvedText,
  buildReviewRows,
  computeHunks,
  fenceFor,
  formatAiEditPrompt,
  hitHunkButton,
  hunkHeaderButtons,
  itemAt,
  nextHunkIndex,
  parseSendResult,
  pickAgent,
  selectionSpec,
} from "../../mods/awsome-viewer/files/ai-edit.js";

describe("selectionSpec", () => {
  const sample = "alpha\nbeta\ngamma\ndelta";

  it("returns single cursor line when start equals end", () => {
    const spec = selectionSpec(sample, { start: 7, end: 7 });
    assert.equal(spec.startLine, 2);
    assert.equal(spec.endLine, 2);
    assert.equal(spec.hasSelection, false);
    assert.equal(spec.code, "beta");
    assert.equal(spec.label, "Line 2");
  });

  it("excludes trailing newline when selection ends at column 1 of next line", () => {
    const spec = selectionSpec(sample, { start: 6, end: 11 });
    assert.equal(spec.startLine, 2);
    assert.equal(spec.endLine, 2);
    assert.equal(spec.hasSelection, true);
    assert.equal(spec.code, "beta");
    assert.equal(spec.label, "Line 2");
  });

  it("returns multi-line inclusive range for reversed selection", () => {
    const spec = selectionSpec(sample, { start: 18, end: 7 });
    assert.equal(spec.startLine, 2);
    assert.equal(spec.endLine, 4);
    assert.equal(spec.hasSelection, true);
    assert.equal(spec.code, "beta\ngamma\ndelta");
    assert.equal(spec.label, "Lines 2–4");
  });
});

describe("pickAgent & agentSendState", () => {
  const list = [
    { address: "t1", space: "s1", seq: 1, focused: false },
    { address: "t2", space: "s1", seq: 2, focused: true },
    { address: "t3", space: "s2", seq: 3, focused: true },
  ];

  it("prefers explicit address, then focused, then highest seq in space", () => {
    assert.equal(pickAgent(list, "s1", "t1")?.address, "t1");
    assert.equal(pickAgent(list, "s1", "missing")?.address, "t2");
    assert.equal(pickAgent(list, "s2", null)?.address, "t3");
    assert.equal(pickAgent(list, "s3", null), null);
  });

  it("enforces idle/done/working/blocked/unknown rules", () => {
    assert.deepEqual(agentSendState("idle", "Claude"), { can: true, anyway: false, message: null, tone: null });
    assert.deepEqual(agentSendState("done", "Claude"), { can: true, anyway: false, message: null, tone: null });
    assert.equal(agentSendState("working", "Claude").anyway, true);
    assert.equal(agentSendState("blocked", "Claude").can, false);
    assert.equal(agentSendState(null, "Claude").can, false);
    assert.equal(agentSendState(null, null).message, "No agent in this space");
  });
});

describe("parseSendResult & formatAiEditPrompt", () => {
  it("parses hc send --json output", () => {
    assert.deepEqual(parseSendResult({ code: 0, stdout: '{"started":true}' }), { ok: true, started: true, error: null });
    assert.equal(parseSendResult({ code: 0, stdout: '{"started":false,"error":"busy"}' }).error, "busy");
    assert.equal(parseSendResult({ code: 1, stderr: "boom", stdout: "" }).error, "boom");
    assert.equal(parseSendResult({ code: 0, stdout: "not-json" }).ok, false);
  });

  it("escapes fences and strips bracketed-paste end marker", () => {
    assert.equal(fenceFor("plain"), "```");
    assert.equal(fenceFor("```js\ncode\n```"), "````");
    const prompt = formatAiEditPrompt({
      relPath: "src/app.ts",
      startLine: 2,
      endLine: 4,
      hasSelection: true,
      code: "const x = 1;\u001b[201~",
      instruction: "Rename x to count",
    });
    assert.ok(prompt.includes("Please edit `src/app.ts` on disk (focusing on lines 2-4):"));
    assert.ok(prompt.includes("Instruction: Rename x to count"));
    assert.ok(prompt.includes("### src/app.ts:2-4\n```ts\nconst x = 1;\n```"));
    assert.ok(!prompt.includes("\u001b[201~"));
  });
});

describe("computeHunks, buildResolvedText & buildReviewRows", () => {
  const before = ["line1", "line2", "line3", "line4", "line5", "line6", "line7", "line8"].join("\n");
  const after = ["line1", "line2-edited", "line3", "line4", "line5", "line6-edited", "line7", "line8"].join("\n");

  it("computes separate hunks and reconstructs partial keep/revert text", () => {
    const hunks = computeHunks(before, after);
    assert.equal(hunks.length, 2);
    assert.equal(hunks[0].oldStart, 2);
    assert.deepEqual(hunks[0].oldLines, ["line2"]);
    assert.deepEqual(hunks[0].newLines, ["line2-edited"]);
    assert.equal(hunks[1].oldStart, 6);

    const partial = buildResolvedText(before, hunks, { [hunks[0].id]: "revert", [hunks[1].id]: "keep" });
    assert.equal(partial, ["line1", "line2", "line3", "line4", "line5", "line6-edited", "line7", "line8"].join("\n"));

    const allReverted = buildResolvedText(before, hunks, { [hunks[0].id]: "revert", [hunks[1].id]: "revert" });
    assert.equal(allReverted, before);
  });

  it("builds review rows only for pending hunks", () => {
    const hunks = computeHunks(before, after);
    const rowsAll = buildReviewRows(before, hunks, {}, 1);
    assert.equal(rowsAll.filter((r) => r.type === "hunk").length, 2);

    const rowsOneLeft = buildReviewRows(before, hunks, { [hunks[0].id]: "keep" }, 1);
    assert.equal(rowsOneLeft.filter((r) => r.type === "hunk").length, 1);
    assert.equal(rowsOneLeft[0].hunkId, hunks[1].id);
  });
});

describe("hunk layout hit-testing and navigation", () => {
  it("lays out Keep and Revert buttons on the right when wide enough", () => {
    assert.deepEqual(hunkHeaderButtons(300, HUNK_HEADER_HEIGHT), []);
    const boxes = hunkHeaderButtons(500, HUNK_HEADER_HEIGHT);
    assert.equal(boxes.length, 2);
    assert.equal(boxes[0].id, "keep");
    assert.equal(boxes[1].id, "revert");
    assert.equal(hitHunkButton(boxes[0].x + 5, boxes[0].y + 5, 500, HUNK_HEADER_HEIGHT), "keep");
    assert.equal(hitHunkButton(boxes[1].x + 5, boxes[1].y + 5, 500, HUNK_HEADER_HEIGHT), "revert");
    assert.equal(hitHunkButton(10, 10, 500, HUNK_HEADER_HEIGHT), null);
  });

  it("lays out Mine and Disk buttons in conflict mode and resolves merged text", () => {
    const boxes = hunkHeaderButtons(500, HUNK_HEADER_HEIGHT, "conflict");
    assert.equal(boxes.length, 2);
    assert.deepEqual(
      boxes.map((b) => [b.id, b.label]),
      [
        ["keep", "Mine"],
        ["revert", "Disk"],
      ],
    );
    assert.equal(hitHunkButton(boxes[0].x + 5, boxes[0].y + 5, 500, HUNK_HEADER_HEIGHT, "conflict"), "keep");
    assert.equal(hitHunkButton(boxes[1].x + 5, boxes[1].y + 5, 500, HUNK_HEADER_HEIGHT, "conflict"), "revert");

    const disk = ["a", "b-disk", "c", "d", "e-disk"].join("\n");
    const mine = ["a", "b-mine", "c", "d", "e-mine"].join("\n");
    const hunks = computeHunks(disk, mine);
    assert.equal(hunks.length, 2);
    const merged = buildResolvedText(disk, hunks, { [hunks[0].id]: "keep", [hunks[1].id]: "revert" });
    assert.equal(merged, ["a", "b-mine", "c", "d", "e-disk"].join("\n"));
  });

  it("finds itemAt and wraps nextHunkIndex", () => {
    const sizes = [28, 22, 22, 28];
    assert.deepEqual(itemAt(0, sizes), { index: 0, top: 0 });
    assert.deepEqual(itemAt(30, sizes), { index: 1, top: 28 });
    assert.equal(itemAt(150, sizes), null);
    assert.equal(nextHunkIndex(0, 3, -1), 2);
    assert.equal(nextHunkIndex(2, 3, 1), 0);
    assert.equal(nextHunkIndex(0, 0, 1), -1);
  });
});
