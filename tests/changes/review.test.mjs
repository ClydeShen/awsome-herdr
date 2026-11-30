import test from "node:test";
import assert from "node:assert/strict";
import {
  commentRange,
  fenceFor,
  languageOf,
  sortComments,
  formatReview,
  reviewSummary,
  summaryText,
  LONG_REVIEW_BYTES,
  isLongReview,
  sendState,
  isOutdated,
  newComment,
  canAdd,
} from "../../mods/awsome-changes/review.js";

const PASTE_END = "\u001b[201~";

const comment = (over = {}) => ({
  id: "1-a",
  root: "/repo",
  on: 1,
  path: "src/app.ts",
  side: "RIGHT",
  line: 18,
  start_line: 12,
  body: "Rename this",
  code: "const x = 1;",
  at: 1,
  ...over,
});

test("the module exports exactly the agreed names", async () => {
  const review = await import("../../mods/awsome-changes/review.js");
  assert.deepEqual(Object.keys(review).sort(), [
    "LONG_REVIEW_BYTES",
    "canAdd",
    "commentRange",
    "fenceFor",
    "formatReview",
    "isLongReview",
    "isOutdated",
    "languageOf",
    "newComment",
    "reviewSummary",
    "sendState",
    "sortComments",
    "summaryText",
  ]);
});

test("a range shows both ends", () => {
  assert.equal(commentRange(comment()), "src/app.ts:12-18");
});

test("one line shows a single number when start_line equals line", () => {
  assert.equal(commentRange(comment({ start_line: 40, line: 40 })), "src/app.ts:40");
});

test("a missing start_line counts as one line", () => {
  assert.equal(commentRange(comment({ start_line: undefined, line: 40 })), "src/app.ts:40");
});

test("removed lines get the LEFT suffix", () => {
  assert.equal(commentRange(comment({ side: "LEFT", start_line: 3, line: 5 })), "src/app.ts:3-5 (removed lines)");
  assert.equal(commentRange(comment({ side: "LEFT", start_line: 7, line: 7 })), "src/app.ts:7 (removed lines)");
});

test("a fence is three backticks when the code has none", () => {
  assert.equal(fenceFor("const x = 1;"), "```");
  assert.equal(fenceFor(""), "```");
});

test("a fence stays at three when the longest run is two backticks", () => {
  assert.equal(fenceFor("a ``b`` c"), "```");
});

test("a fence grows past a run of three backticks", () => {
  assert.equal(fenceFor("use ``` here"), "````");
});

test("a fence grows past a run of four backticks", () => {
  assert.equal(fenceFor("use ```` here and ``` there"), "`````");
});

test("languages come from the extension table", () => {
  const table = {
    "a.ts": "ts",
    "a.tsx": "tsx",
    "a.js": "js",
    "a.jsx": "jsx",
    "a.mjs": "js",
    "a.cjs": "js",
    "a.json": "json",
    "a.md": "md",
    "a.py": "py",
    "a.rs": "rs",
    "a.go": "go",
    "a.java": "java",
    "a.c": "c",
    "a.h": "c",
    "a.cpp": "cpp",
    "a.cs": "cs",
    "a.rb": "rb",
    "a.php": "php",
    "a.sh": "sh",
    "a.css": "css",
    "a.html": "html",
    "a.yml": "yaml",
    "a.yaml": "yaml",
    "a.toml": "toml",
    "a.sql": "sql",
  };
  for (const [path, lang] of Object.entries(table)) {
    assert.equal(languageOf(path), lang, path);
  }
});

test("language uses only the last path segment and ignores case", () => {
  assert.equal(languageOf("src/app.TS"), "ts");
  assert.equal(languageOf("docs.v2/readme"), "");
});

test("an unknown extension, no extension, or a prototype name gives an empty language", () => {
  assert.equal(languageOf("notes.xyz"), "");
  assert.equal(languageOf("Makefile"), "");
  assert.equal(languageOf("x.constructor"), "");
});

test("comments sort by path, then position, then line, then LEFT before RIGHT", () => {
  const b = comment({ path: "b.ts", start_line: 1, line: 1, id: "b" });
  const a1 = comment({ path: "a.ts", start_line: 2, line: 2, side: "RIGHT", id: "a1" });
  const aLeft = comment({ path: "a.ts", start_line: 5, line: 5, side: "LEFT", id: "aL" });
  const aRight = comment({ path: "a.ts", start_line: 5, line: 5, side: "RIGHT", id: "aR" });
  const a2 = comment({ path: "a.ts", start_line: 5, line: 9, side: "RIGHT", id: "a2" });
  const aNoStart = comment({ path: "a.ts", start_line: undefined, line: 7, id: "a7" });
  const sorted = sortComments([b, aRight, a2, aNoStart, aLeft, a1]);
  assert.deepEqual(
    sorted.map((c) => c.id),
    ["a1", "aL", "aR", "a2", "a7", "b"],
  );
});

test("sorting returns a new array and leaves the input alone", () => {
  const first = comment({ path: "z.ts", id: "z" });
  const second = comment({ path: "a.ts", id: "a" });
  const list = [first, second];
  const sorted = sortComments(list);
  assert.notEqual(sorted, list);
  assert.deepEqual(
    list.map((c) => c.id),
    ["z", "a"],
  );
  assert.deepEqual(
    sorted.map((c) => c.id),
    ["a", "z"],
  );
});

test("the review message has the exact layout, with the LEFT suffix and a grown fence", () => {
  const list = [
    comment({ path: "src/b.ts", start_line: 12, line: 18, body: "Rename", code: "const x = 1;" }),
    comment({
      path: "src/a.md",
      side: "LEFT",
      start_line: 3,
      line: 3,
      body: "Why removed?",
      code: "Use ``` here",
    }),
  ];
  const expected = [
    "Please address these review comments:",
    "Code and line numbers are snapshots from when each comment was saved; verify them against the current files.",
    "",
    "### src/a.md:3 (removed lines)",
    "````md",
    "Use ``` here",
    "````",
    "Comment: Why removed?",
    "",
    "### src/b.ts:12-18",
    "```ts",
    "const x = 1;",
    "```",
    "Comment: Rename",
  ].join("\n");
  assert.equal(formatReview(list), expected);
});

test("a note with text goes after the snapshot sentence, trimmed", () => {
  const text = formatReview([comment()], "  Please keep the API  ");
  assert.equal(text.split("\n\n")[1], "Please keep the API", "the note is the second block");
  assert.ok(text.endsWith("Comment: Rename this"));
});

test("a blank note is left out", () => {
  assert.equal(formatReview([comment()], "   \n "), formatReview([comment()]));
});

test("the review message has no trailing blank line", () => {
  assert.ok(!formatReview([comment()]).endsWith("\n"));
});

test("the bracketed-paste end marker is removed from the whole message", () => {
  const text = formatReview([comment({ body: `a${PASTE_END}b`, code: `x${PASTE_END}y` })], `note${PASTE_END}`);
  assert.ok(!text.includes(PASTE_END));
  assert.ok(text.includes("ab"));
  assert.ok(text.includes("xy"));
  assert.ok(text.includes("note"));
});

test("the summary counts comments and distinct files", () => {
  const list = [comment({ path: "a" }), comment({ path: "a" }), comment({ path: "b" })];
  assert.deepEqual(reviewSummary(list), { count: 3, files: 2 });
});

test("summary text uses plural words", () => {
  const five = [1, 2, 3, 4, 5].map((n) => comment({ path: `f${n % 3}` }));
  assert.equal(summaryText(five), "5 comments in 3 files");
});

test("summary text uses singular words for one comment in one file", () => {
  assert.equal(summaryText([comment()]), "1 comment in 1 file");
});

test("summary text uses singular for a file and plural for comments", () => {
  assert.equal(summaryText([comment(), comment()]), "2 comments in 1 file");
  assert.equal(summaryText([comment(), comment({ path: "b" })]), "2 comments in 2 files");
});

test("a review is long only above the byte limit", () => {
  assert.equal(LONG_REVIEW_BYTES, 8192);
  assert.equal(isLongReview("a".repeat(8192)), false);
  assert.equal(isLongReview("a".repeat(8193)), true);
});

test("the limit counts UTF-8 bytes, not characters", () => {
  // "é" is 2 bytes in UTF-8: 4096 of them are 8192 bytes, 4097 are over the limit.
  assert.equal("é".repeat(4096).length, 4096);
  assert.equal(isLongReview("é".repeat(4096)), false);
  assert.equal(isLongReview("é".repeat(4097)), true);
  // A CJK character is 3 bytes, an emoji (outside the BMP) 4.
  assert.equal(isLongReview("中".repeat(2730) + "ab"), false);
  assert.equal(isLongReview("中".repeat(2731)), true);
  assert.equal(isLongReview(String.fromCodePoint(0x1f600).repeat(2048)), false);
  assert.equal(isLongReview(String.fromCodePoint(0x1f600).repeat(2049)), true);
});

test("no agent blocks sending", () => {
  assert.deepEqual(sendState("idle", null), {
    can: false,
    anyway: false,
    message: "No agent in this space",
    tone: "blocked",
  });
});

test("idle and done send directly", () => {
  for (const status of ["idle", "done"]) {
    assert.deepEqual(sendState(status, "Claude"), {
      can: true,
      anyway: false,
      message: null,
      tone: null,
    });
  }
});

test("working sends only anyway, with a dim note", () => {
  assert.deepEqual(sendState("working", "Claude"), {
    can: true,
    anyway: true,
    message: "Claude is working. It arrives as its next message.",
    tone: "dim",
  });
});

test("blocked does not send", () => {
  assert.deepEqual(sendState("blocked", "Claude"), {
    can: false,
    anyway: false,
    message: "Claude is waiting for you.",
    tone: "blocked",
  });
});

test("null or an unknown status is not ready", () => {
  for (const status of [null, undefined, "weird"]) {
    assert.deepEqual(sendState(status, "Claude"), {
      can: false,
      anyway: false,
      message: "Claude is not ready.",
      tone: "blocked",
    });
  }
});

test("a comment whose lines still match its snapshot is current", () => {
  const lines = ["a", "b", "c", "d"];
  assert.equal(isOutdated({ start_line: 2, line: 3, code: "b\nc" }, lines), false);
  assert.equal(isOutdated({ line: 1, code: "a" }, lines), false);
});

test("a comment whose lines changed is outdated", () => {
  const lines = ["a", "b", "X", "d"];
  assert.equal(isOutdated({ start_line: 2, line: 3, code: "b\nc" }, lines), true);
});

test("a comment past the end of the file is outdated", () => {
  assert.equal(isOutdated({ line: 5, code: "e" }, ["a", "b", "c", "d"]), true);
});

test("a file no longer in the diff makes every comment outdated", () => {
  assert.equal(isOutdated({ line: 1, code: "a" }, null), true);
});

test("a comment on an empty-slot gap in a sparse lines array is outdated even when code is empty", () => {
  const lines = [];
  lines[2] = "z";
  assert.equal(isOutdated({ line: 1, code: "" }, lines), true);
  assert.equal(isOutdated({ start_line: 1, line: 3, code: "\n\nz" }, lines), true);
});

test("a new comment takes the time as its id prefix and at, and a trimmed body", () => {
  const c = newComment({ root: "/r", on: 2, path: "p.ts", side: "RIGHT", line: 4, body: "  hi  ", code: "x" }, 1800000000000);
  assert.match(c.id, /^1800000000000-[a-z0-9]+$/);
  assert.equal(c.at, 1800000000000);
  assert.equal(c.body, "hi");
  assert.equal(c.start_line, 4, "start_line defaults to line");
  assert.deepEqual(Object.keys(c).sort(), ["at", "body", "code", "id", "line", "on", "path", "root", "side", "start_line"]);
});

test("two comments saved in the same millisecond get different ids", () => {
  const fields = { root: "/r", on: 1, path: "p", side: "RIGHT", line: 1, body: "x", code: "x" };
  assert.notEqual(newComment(fields, 5).id, newComment(fields, 5).id);
});

test("a comment needs text that is not only whitespace", () => {
  assert.equal(canAdd(""), false);
  assert.equal(canAdd(" \n\t "), false);
  assert.equal(canAdd(" x "), true);
});
