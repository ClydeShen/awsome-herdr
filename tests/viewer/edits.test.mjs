import test from "node:test";
import assert from "node:assert/strict";
import { commentTokens } from "../../mods/awsome-viewer/files/comments.js";
import {
  deleteLines,
  duplicateLines,
  indentLines,
  insertLine,
  joinLines,
  matchBracket,
  moveLines,
  selectLine,
  toggleBlockComment,
  toggleComment,
  touchedLines,
  trimTrailing,
  withFinalNewline,
} from "../../mods/awsome-viewer/files/edits.js";

const applyEdit = (text, edit) => (edit ? text.slice(0, edit.start) + edit.replacement + text.slice(edit.end) : text);

test("commentTokens: resolves JS/TS, Python, CSS, HTML, Rust, and unknown extensions", () => {
  assert.deepEqual(commentTokens("/src/app.js"), { line: "//", block: ["/*", "*/"] });
  assert.deepEqual(commentTokens("C:\\repo\\index.tsx"), { line: "//", block: ["/*", "*/"] });
  assert.deepEqual(commentTokens("script.py"), { line: "#" });
  assert.deepEqual(commentTokens("styles.css"), { block: ["/*", "*/"] });
  assert.deepEqual(commentTokens("page.html"), { block: ["<!--", "-->"] });
  assert.deepEqual(commentTokens("main.rs"), { line: "//", block: ["/*", "*/"] });
  assert.deepEqual(commentTokens("Dockerfile"), { line: "#" });
  assert.equal(commentTokens("file.unknown"), null);
  assert.equal(commentTokens("noext"), null);
});

test("touchedLines: computes line indices and byte bounds, excluding trailing newline boundary", () => {
  const text = "one\ntwo\nthree";
  assert.deepEqual(touchedLines(text, { start: 1, end: 1 }), { first: 0, last: 0, from: 0, to: 3 });
  assert.deepEqual(touchedLines(text, { start: 0, end: 4 }), { first: 0, last: 0, from: 0, to: 3 });
  assert.deepEqual(touchedLines(text, { start: 0, end: 5 }), { first: 0, last: 1, from: 0, to: 7 });
});

test("toggleComment: single-line, multi-line, uncomment, indented, and UTF-16 emoji", () => {
  const js = commentTokens("a.js");
  assert.equal(toggleComment("abc", { start: 0, end: 0 }, null), null);

  const single = toggleComment("const x = 1;", { start: 6, end: 6 }, js);
  assert.equal(applyEdit("const x = 1;", single), "// const x = 1;");
  assert.deepEqual(single.select, { start: 9, end: 9 });

  const uncommentSingle = toggleComment("// const x = 1;", { start: 9, end: 9 }, js);
  assert.equal(applyEdit("// const x = 1;", uncommentSingle), "const x = 1;");
  assert.deepEqual(uncommentSingle.select, { start: 6, end: 6 });

  const multi = "  alpha\n\n    beta";
  const commented = toggleComment(multi, { start: 2, end: multi.length }, js);
  assert.equal(applyEdit(multi, commented), "  // alpha\n\n  //   beta");

  const uncommented = toggleComment("  // alpha\n\n  //   beta", { start: 2, end: 23 }, js);
  assert.equal(applyEdit("  // alpha\n\n  //   beta", uncommented), multi);

  const emoji = "  😀 hello";
  const emojiEdit = toggleComment(emoji, { start: 5, end: 10 }, js);
  assert.equal(applyEdit(emoji, emojiEdit), "  // 😀 hello");
  assert.equal(applyEdit(emoji, emojiEdit).slice(emojiEdit.select.start, emojiEdit.select.end), "hello");

  const cssEdit = toggleComment("  color: red;", { start: 2, end: 2 }, commentTokens("a.css"));
  assert.equal(applyEdit("  color: red;", cssEdit), "  /* color: red; */");
});

test("toggleBlockComment: wraps and unwraps selections and inserts empty pair", () => {
  const block = ["/*", "*/"];
  assert.equal(toggleBlockComment("abc", { start: 0, end: 3 }, null), null);

  const wrapped = toggleBlockComment("let x = 1;", { start: 4, end: 5 }, block);
  assert.equal(applyEdit("let x = 1;", wrapped), "let /* x */ = 1;");
  assert.deepEqual(wrapped.select, { start: 4, end: 11 });

  const unwrapped = toggleBlockComment("let /* x */ = 1;", { start: 4, end: 11 }, block);
  assert.equal(applyEdit("let /* x */ = 1;", unwrapped), "let x = 1;");
  assert.deepEqual(unwrapped.select, { start: 4, end: 5 });

  const empty = toggleBlockComment("ab", { start: 1, end: 1 }, block);
  assert.equal(applyEdit("ab", empty), "a/*  */b");
  assert.deepEqual(empty.select, { start: 4, end: 4 });
});

test("moveLines: moves lines up/down and clamps at boundaries", () => {
  const text = "one\ntwo\nthree";
  assert.equal(moveLines(text, { start: 1, end: 1 }, -1), null);
  assert.equal(moveLines(text, { start: 9, end: 9 }, 1), null);

  const up = moveLines(text, { start: 5, end: 6 }, -1);
  assert.equal(applyEdit(text, up), "two\none\nthree");
  assert.deepEqual(up.select, { start: 1, end: 2 });

  const down = moveLines(text, { start: 0, end: 5 }, 1);
  assert.equal(applyEdit(text, down), "three\none\ntwo");
  assert.deepEqual(down.select, { start: 6, end: 11 });
});

test("duplicateLines: duplicates touched lines below and shifts selection", () => {
  const text = "alpha\nbeta";
  const dup = duplicateLines(text, { start: 1, end: 3 });
  assert.equal(applyEdit(text, dup), "alpha\nalpha\nbeta");
  assert.deepEqual(dup.select, { start: 7, end: 9 });
});

test("deleteLines: removes middle, trailing, and single lines", () => {
  const text = "one\ntwo\nthree";
  const mid = deleteLines(text, { start: 5, end: 5 });
  assert.equal(applyEdit(text, mid), "one\nthree");
  assert.deepEqual(mid.select, { start: 5, end: 5 });

  const last = deleteLines(text, { start: 12, end: 12 });
  assert.equal(applyEdit(text, last), "one\ntwo");
  assert.deepEqual(last.select, { start: 7, end: 7 });

  const only = deleteLines("sole", { start: 2, end: 2 });
  assert.equal(applyEdit("sole", only), "");
  assert.deepEqual(only.select, { start: 0, end: 0 });
});

test("insertLine: inserts above and below while preserving indentation", () => {
  const text = "  first\n\tsecond";
  const above = insertLine(text, { start: 4, end: 4 }, -1);
  assert.equal(applyEdit(text, above), "  \n  first\n\tsecond");
  assert.deepEqual(above.select, { start: 2, end: 2 });

  const below = insertLine(text, { start: 10, end: 10 }, 1);
  assert.equal(applyEdit(text, below), "  first\n\tsecond\n\t");
  assert.deepEqual(below.select, { start: 17, end: 17 });
});

test("selectLine: selects current line and expands across subsequent lines", () => {
  const text = "one\ntwo\nthree";
  const first = selectLine(text, { start: 1, end: 1 });
  assert.deepEqual(first.select, { start: 0, end: 4 });

  const second = selectLine(text, first.select);
  assert.deepEqual(second.select, { start: 0, end: 8 });

  const third = selectLine(text, second.select);
  assert.deepEqual(third.select, { start: 0, end: 13 });

  assert.equal(selectLine(text, third.select), null);
});

test("indentLines: indents and outdents with spaces and tabs", () => {
  const text = "a\n\nb";
  const indentedSpaces = indentLines(text, { start: 0, end: 4 }, "  ", 1);
  assert.equal(applyEdit(text, indentedSpaces), "  a\n\n  b");
  assert.deepEqual(indentedSpaces.select, { start: 0, end: 8 });

  const outdentedSpaces = indentLines("  a\n\n  b", { start: 0, end: 8 }, "  ", -1);
  assert.equal(applyEdit("  a\n\n  b", outdentedSpaces), text);

  const indentedTabs = indentLines("x", { start: 1, end: 1 }, "\t", 1);
  assert.equal(applyEdit("x", indentedTabs), "\tx");
  assert.deepEqual(indentedTabs.select, { start: 2, end: 2 });

  const outdentedTabs = indentLines("\tx", { start: 2, end: 2 }, "\t", -1);
  assert.equal(applyEdit("\tx", outdentedTabs), "x");
  assert.equal(indentLines("x", { start: 0, end: 0 }, "  ", -1), null);
});

test("matchBracket: matches nested brackets and returns null when unmatched", () => {
  const text = "fn(a, [b, {c}])";
  assert.deepEqual(matchBracket(text, { start: 2, end: 2 }).select, { start: 14, end: 14 });
  assert.deepEqual(matchBracket(text, { start: 15, end: 15 }).select, { start: 2, end: 2 });
  assert.deepEqual(matchBracket(text, { start: 8, end: 8 }).select, { start: 13, end: 13 });
  assert.equal(matchBracket("abc", { start: 1, end: 1 }), null);
  assert.equal(matchBracket("(abc", { start: 0, end: 0 }), null);
});

test("joinLines: joins selected lines or next line and trims leading indentation", () => {
  const text = "one\n  two\n  three";
  const single = joinLines(text, { start: 1, end: 1 });
  assert.equal(applyEdit(text, single), "one two\n  three");
  assert.deepEqual(single.select, { start: 4, end: 4 });

  const multi = joinLines(text, { start: 0, end: text.length });
  assert.equal(applyEdit(text, multi), "one two three");
  assert.deepEqual(multi.select, { start: 8, end: 8 });

  assert.equal(joinLines("last", { start: 1, end: 1 }), null);
});

test("trimTrailing: strips trailing spaces and tabs on each line", () => {
  assert.equal(trimTrailing("one   \ntwo\t \n  three\t"), "one\ntwo\n  three");
});

test("withFinalNewline: ensures a single trailing newline for non-empty text", () => {
  assert.equal(withFinalNewline(""), "");
  assert.equal(withFinalNewline("abc"), "abc\n");
  assert.equal(withFinalNewline("abc\n"), "abc\n");
});
