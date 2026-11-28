import test from "node:test";
import assert from "node:assert/strict";
import { KEEP, grouped, trimPrefix, segmentsOf, summaryText, buildRows } from "../../mods/awsome-filetree/search-rows.js";

// The text of each highlight-or-not piece, joined back: must equal the input text.
const joined = (segs) => segs.map((s) => s.text).join("");
const hits = (segs) => segs.filter((s) => s.hit).map((s) => s.text);

test("trimPrefix: a short prefix is left alone", () => {
  const out = trimPrefix("let x = follow();", [[8, 14]]);
  assert.equal(out.text, "let x = follow();");
  assert.deepEqual(out.ranges, [[8, 14]]);
});

test("trimPrefix: keeps KEEP characters before the first match, with a leading ellipsis", () => {
  const text = "a".repeat(100) + "needle" + "b".repeat(10);
  const out = trimPrefix(text, [[100, 106]]);
  assert.equal(out.text, "…" + "a".repeat(KEEP) + "needle" + "b".repeat(10));
  // The match is still the same characters after the shift.
  const [s, e] = out.ranges[0];
  assert.equal(out.text.slice(s, e), "needle");
  assert.equal(out.text.slice(s - 1, s), "a");
});

test("trimPrefix: a match far right in a long line keeps its highlight", () => {
  const text = "x".repeat(480) + "MATCH" + "y".repeat(20);
  const out = trimPrefix(text, [[480, 485]]);
  const [s, e] = out.ranges[0];
  assert.equal(out.text.slice(s, e), "MATCH");
  assert.ok(s <= KEEP + 1, `match starts at ${s}, which is past the kept prefix`);
});

test("trimPrefix: Chinese text, the ranges follow the cut", () => {
  const text = "这是一个很长的中文注释用来测试裁剪的位置是否正确 follow 结束";
  const at = text.indexOf("follow");
  const out = trimPrefix(text, [[at, at + 6]]);
  const [s, e] = out.ranges[0];
  assert.equal(out.text.slice(s, e), "follow");
  assert.equal(out.text.slice(0, 1), "…");
});

test("trimPrefix: a cut never splits an emoji (surrogate pair)", () => {
  // 30 emoji then the match: the naive cut lands between the two halves of an emoji.
  const text = "😀".repeat(30) + "hit";
  const out = trimPrefix(text, [[60, 63]]);
  const [s, e] = out.ranges[0];
  assert.equal(out.text.slice(s, e), "hit");
  assert.ok(!/[\uD800-\uDBFF]$/.test(out.text.slice(0, s)), "a lone high surrogate at the cut");
  assert.ok(!out.text.slice(1).startsWith("\uDE00"), "a lone low surrogate at the start");
});

test("trimPrefix: no ranges returns the text", () => {
  assert.deepEqual(trimPrefix("abc", []), { text: "abc", ranges: [] });
});

test("segmentsOf: pieces join back to the text, matches are marked", () => {
  const text = "a follow b follow c";
  const segs = segmentsOf(text, [
    [2, 8],
    [11, 17],
  ]);
  assert.equal(joined(segs), text);
  assert.deepEqual(hits(segs), ["follow", "follow"]);
});

test("segmentsOf: a match at the start and at the end, no empty pieces", () => {
  const segs = segmentsOf("xy", [
    [0, 1],
    [1, 2],
  ]);
  assert.deepEqual(segs, [
    { text: "x", hit: true },
    { text: "y", hit: true },
  ]);
});

test("segmentsOf: empty and overlapping ranges are skipped", () => {
  const segs = segmentsOf("abcdef", [
    [1, 1],
    [2, 5],
    [3, 4],
  ]);
  assert.equal(joined(segs), "abcdef");
  assert.deepEqual(hits(segs), ["cde"]);
});

test("segmentsOf: Chinese text with a match", () => {
  const text = "这是测试 hit 中文";
  const segs = segmentsOf(text, [[5, 8]]);
  assert.equal(joined(segs), text);
  assert.deepEqual(hits(segs), ["hit"]);
});

test("summaryText: plural, singular and truncated", () => {
  assert.equal(summaryText({ count: 12, files: 4, truncated: false }), "12 results in 4 files");
  assert.equal(summaryText({ count: 1, files: 1, truncated: false }), "1 result in 1 file");
  assert.equal(summaryText({ count: 1, files: 3, truncated: false }), "1 result in 3 files");
  assert.equal(summaryText({ count: 500, files: 40, truncated: true }), "500 results in 40 files · Results truncated");
});

test("summaryText: the Searching prefix while a search runs", () => {
  assert.equal(summaryText({ count: 2, files: 1, truncated: false }, true), "Searching… · 2 results in 1 file");
});

test("grouped: thousands separators", () => {
  assert.equal(grouped(999), "999");
  assert.equal(grouped(1015), "1,015");
  assert.equal(grouped(1234567), "1,234,567");
});

const res = {
  count: 3,
  truncated: false,
  files: [
    {
      rel: "src/app/main.js",
      matches: [
        { line: 4, text: "x follow", ranges: [[2, 8]] },
        { line: 9, text: "follow", ranges: [[0, 6]] },
      ],
    },
    { rel: "README.md", matches: [{ line: 1, text: "无 follow", ranges: [[2, 8]] }] },
  ],
};

test("buildRows: summary, file rows with name and folder, match rows", () => {
  const rows = buildRows(res, new Set());
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["summary", "file", "match", "match", "file", "match"],
  );
  const file = rows[1];
  assert.equal(file.name, "main.js");
  assert.equal(file.folder, "src/app");
  assert.equal(file.count, 2);
  assert.equal(rows[4].folder, "");
  assert.equal(rows[2].tip, "src/app/main.js:4");
  assert.deepEqual(rows[2].range, [2, 8]);
});

test("buildRows: keys are unique and follow the pattern", () => {
  const keys = buildRows(res, new Set()).map((r) => r.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(keys[0], "s:summary");
  assert.equal(keys[1], "f:src/app/main.js");
  assert.equal(keys[2], "m:src/app/main.js:4:0");
});

test("buildRows: a collapsed file hides its matches", () => {
  const rows = buildRows(res, new Set(["src/app/main.js"]));
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["summary", "file", "file", "match"],
  );
  assert.equal(rows[1].open, false);
});

test("buildRows: no results, no rows", () => {
  assert.deepEqual(buildRows({ count: 0, files: [], truncated: false }), []);
  assert.deepEqual(buildRows(null), []);
});

test("buildRows: a match row carries its highlight segments, trimmed", () => {
  const long = "p".repeat(60) + "hit";
  const rows = buildRows({ count: 1, truncated: false, files: [{ rel: "a.txt", matches: [{ line: 2, text: long, ranges: [[60, 63]] }] }] }, new Set());
  const row = rows[2];
  assert.equal(joined(row.segments), "…" + "p".repeat(KEEP) + "hit");
  assert.deepEqual(hits(row.segments), ["hit"]);
  // The line request keeps the range of the full text, not the trimmed one.
  assert.deepEqual(row.range, [60, 63]);
});

test("buildRows: a Chinese match line keeps its characters", () => {
  const rows = buildRows(
    { count: 1, truncated: false, files: [{ rel: "中文.md", matches: [{ line: 1, text: "测试 follow 结束", ranges: [[3, 9]] }] }] },
    new Set(),
  );
  assert.deepEqual(hits(rows[2].segments), ["follow"]);
  assert.equal(rows[1].name, "中文.md");
});

test("trimPrefix: leading whitespace goes, the ranges move with it", () => {
  const out = trimPrefix("    this.follow(cx);", [[9, 15]]);
  assert.equal(out.text, "this.follow(cx);");
  assert.deepEqual(out.ranges, [[5, 11]]);
  assert.equal(out.text.slice(...out.ranges[0]), "follow");
});

test("trimPrefix: Chinese counts two columns, so at most 12 of them stay before the match", () => {
  const text = "这是一段很长很长很长很长很长很长的中文说明然后才是 follow";
  const at = text.indexOf("follow");
  const out = trimPrefix(text, [[at, at + 6]]);
  assert.ok(out.text.startsWith("…"));
  const before = out.text.slice(1, out.ranges[0][0]);
  const cols = [...before].reduce((n, ch) => n + (ch.codePointAt(0) > 0x2e80 ? 2 : 1), 0);
  assert.ok(cols <= KEEP, `kept ${cols} columns`);
  assert.equal(out.text.slice(...out.ranges[0]), "follow");
});
