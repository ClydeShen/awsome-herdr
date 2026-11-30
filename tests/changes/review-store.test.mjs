import test from "node:test";
import assert from "node:assert/strict";
import {
  commentsForRepo,
  commentsForFile,
  commentCountsByFile,
  addComment,
  updateComment,
  deleteComment,
  removeComments,
  codeForRange,
  pickReviewAgent,
  parseSendResult,
  sentToastTitle,
  parseSavedComments,
} from "../../mods/awsome-changes/review-store.js";

const makeComment = (over = {}) => ({
  id: "1-a",
  root: "/repo",
  on: null,
  path: "src/app.ts",
  side: "RIGHT",
  start_line: 1,
  line: 1,
  body: "Check this",
  code: "const a = 1;",
  at: 1,
  ...over,
});

test("the module exports exactly the agreed names", async () => {
  const store = await import("../../mods/awsome-changes/review-store.js");
  assert.deepEqual(Object.keys(store).sort(), [
    "addComment",
    "codeForRange",
    "commentCountsByFile",
    "commentsForFile",
    "commentsForRepo",
    "deleteComment",
    "parseSavedComments",
    "parseSendResult",
    "pickReviewAgent",
    "removeComments",
    "sentToastTitle",
    "updateComment",
  ]);
});

test("commentsForRepo filters by root and normalized on", () => {
  const c1 = makeComment({ id: "1", root: "/r1", on: null });
  const c2 = makeComment({ id: "2", root: "/r1", on: undefined });
  const c3 = makeComment({ id: "3", root: "/r1", on: "abc" });
  const c4 = makeComment({ id: "4", root: "/r2", on: null });
  const list = [c1, c2, c3, c4];

  assert.deepEqual(
    commentsForRepo(list, "/r1", undefined).map((c) => c.id),
    ["1", "2"],
  );
  assert.deepEqual(
    commentsForRepo(list, "/r1", null).map((c) => c.id),
    ["1", "2"],
  );
  assert.deepEqual(
    commentsForRepo(list, "/r1", "abc").map((c) => c.id),
    ["3"],
  );
  assert.deepEqual(
    commentsForRepo(list, "/r2", null).map((c) => c.id),
    ["4"],
  );
});

test("commentsForFile filters repo comments by path", () => {
  const list = [
    makeComment({ id: "1", root: "/r1", on: null, path: "a.ts" }),
    makeComment({ id: "2", root: "/r1", on: null, path: "b.ts" }),
    makeComment({ id: "3", root: "/r1", on: "c1", path: "a.ts" }),
    makeComment({ id: "4", root: "/r2", on: null, path: "a.ts" }),
  ];
  assert.deepEqual(
    commentsForFile(list, "/r1", null, "a.ts").map((c) => c.id),
    ["1"],
  );
});

test("commentCountsByFile returns a Map of counts per path for the repo", () => {
  const list = [
    makeComment({ id: "1", root: "/r1", on: null, path: "a.ts" }),
    makeComment({ id: "2", root: "/r1", on: null, path: "a.ts" }),
    makeComment({ id: "3", root: "/r1", on: null, path: "b.ts" }),
    makeComment({ id: "4", root: "/r1", on: "other", path: "a.ts" }),
  ];
  const counts = commentCountsByFile(list, "/r1", null);
  assert.ok(counts instanceof Map);
  assert.deepEqual(
    [...counts.entries()],
    [
      ["a.ts", 2],
      ["b.ts", 1],
    ],
  );
  assert.equal(commentCountsByFile(list, "/missing", null).size, 0);
});

test("addComment appends without mutating the original array", () => {
  const first = makeComment({ id: "1" });
  const second = makeComment({ id: "2" });
  const orig = [first];
  const next = addComment(orig, second);
  assert.deepEqual(
    orig.map((c) => c.id),
    ["1"],
  );
  assert.deepEqual(
    next.map((c) => c.id),
    ["1", "2"],
  );
});

test("updateComment trims the body on the matching id without mutating input", () => {
  const c1 = makeComment({ id: "1", body: "old" });
  const c2 = makeComment({ id: "2", body: "keep" });
  const orig = [c1, c2];
  const next = updateComment(orig, "1", "  updated text  ");
  assert.equal(orig[0].body, "old");
  assert.equal(next[0].body, "updated text");
  assert.equal(next[1], c2);
});

test("deleteComment removes the matching id without mutating input", () => {
  const orig = [makeComment({ id: "1" }), makeComment({ id: "2" })];
  const next = deleteComment(orig, "1");
  assert.equal(orig.length, 2);
  assert.deepEqual(
    next.map((c) => c.id),
    ["2"],
  );
});

test("removeComments removes all ids in an array or a Set", () => {
  const orig = [makeComment({ id: "1" }), makeComment({ id: "2" }), makeComment({ id: "3" })];
  assert.deepEqual(
    removeComments(orig, ["1", "3"]).map((c) => c.id),
    ["2"],
  );
  assert.deepEqual(
    removeComments(orig, new Set(["2", "3"])).map((c) => c.id),
    ["1"],
  );
  assert.equal(orig.length, 3);
});

test("codeForRange extracts inclusive 1-based lines in either order and fills sparse gaps", () => {
  const lines = ["one", "two", "three", "four"];
  assert.equal(codeForRange(lines, 2, 3), "two\nthree");
  assert.equal(codeForRange(lines, 4, 2), "two\nthree\nfour");
  assert.equal(codeForRange(lines, 1, 1), "one");

  const sparse = [];
  sparse[2] = "third";
  assert.equal(codeForRange(sparse, 1, 3), "\n\nthird");
});

test("pickReviewAgent selects preferred in space, then focused, then highest seq, or null", () => {
  const a1 = { address: "a1", space: "s1", focused: false, seq: 1 };
  const a2 = { address: "a2", space: "s1", focused: true, seq: 2 };
  const a3 = { address: "a3", space: "s1", focused: false, seq: 5 };
  const other = { address: "b1", space: "s2", focused: true, seq: 99 };

  assert.equal(pickReviewAgent([a1, a2, a3, other], "s1", "a1"), a1);
  assert.equal(pickReviewAgent([a1, a2, a3, other], "s1", "b1"), a2);
  assert.equal(pickReviewAgent([a1, a3, other], "s1", null), a3);
  assert.equal(pickReviewAgent([other], "s1", "b1"), null);
  assert.equal(pickReviewAgent([], "s1", null), null);
});

test("parseSendResult handles non-zero exit codes, invalid JSON, and started flags", () => {
  assert.deepEqual(parseSendResult({ code: 1, stdout: "out", stderr: "  bad err  " }), {
    ok: false,
    started: false,
    error: "bad err",
  });
  assert.deepEqual(parseSendResult({ code: 2, stdout: "  from stdout ", stderr: "" }), {
    ok: false,
    started: false,
    error: "from stdout",
  });
  assert.deepEqual(parseSendResult({ code: 1, stdout: "", stderr: "" }), {
    ok: false,
    started: false,
    error: "Failed to send review",
  });

  assert.deepEqual(parseSendResult({ code: 0, stdout: "{not json", stderr: "" }), {
    ok: false,
    started: false,
    error: "Invalid response from hc send",
  });
  assert.deepEqual(parseSendResult({ code: 0, stdout: "null", stderr: "" }), {
    ok: false,
    started: false,
    error: "Invalid response from hc send",
  });

  assert.deepEqual(parseSendResult({ code: 0, stdout: JSON.stringify({ started: true }), stderr: "" }), {
    ok: true,
    started: true,
    error: null,
  });
  assert.deepEqual(parseSendResult({ code: 0, stdout: JSON.stringify({ started: false, error: "busy" }), stderr: "" }), {
    ok: false,
    started: false,
    error: "busy",
  });
  assert.deepEqual(parseSendResult({ code: 0, stdout: JSON.stringify({ started: false }), stderr: "" }), {
    ok: false,
    started: false,
    error: "Agent did not accept the message",
  });
});

test("sentToastTitle formats singular and plural titles", () => {
  assert.equal(sentToastTitle(1, "Claude"), "Sent a comment to Claude");
  assert.equal(sentToastTitle(3, "Claude"), "Sent 3 comments to Claude");
  assert.equal(sentToastTitle(0, "Codex"), "Sent 0 comments to Codex");
});

test("parseSavedComments validates JSON arrays and filters valid comment entries", () => {
  assert.deepEqual(parseSavedComments(""), []);
  assert.deepEqual(parseSavedComments(null), []);
  assert.deepEqual(parseSavedComments("not-json"), []);
  assert.deepEqual(parseSavedComments('{"id":"1","path":"a"}'), []);

  const raw = JSON.stringify([{ id: "1", path: "a.ts", body: "ok" }, null, { id: 123, path: "b.ts" }, { id: "2" }, { id: "3", path: "c.ts" }]);
  assert.deepEqual(parseSavedComments(raw), [
    { id: "1", path: "a.ts", body: "ok" },
    { id: "3", path: "c.ts" },
  ]);
});
