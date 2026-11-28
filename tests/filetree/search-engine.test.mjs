import test from "node:test";
import assert from "node:assert/strict";
import {
  byteToCharOffsets,
  normalizeRel,
  firstLine,
  takeExit,
  matcherFor,
  rangesIn,
  parseRgJson,
  parseGitGrep,
} from "../../mods/awsome-filetree/search-parse.js";

const bs = String.fromCharCode(92);
// One rg --json "match" event, as rg prints it (one per line).
const rgMatch = (path, line, text, subs, n = line) =>
  JSON.stringify({
    type: "match",
    data: {
      path: { text: path },
      lines: { text: `${text}\n` },
      line_number: n,
      absolute_offset: 0,
      submatches: subs.map(([start, end]) => ({ match: { text: "x" }, start, end })),
    },
  });

test("byteToCharOffsets: Chinese text, UTF-8 bytes to UTF-16 units", () => {
  // 这是一个测试 is 18 bytes + 1 space: "follow" starts at byte 19, char 7.
  assert.deepEqual(byteToCharOffsets("这是一个测试 follow 中文", [19, 25]), [7, 13]);
  assert.equal("这是一个测试 follow 中文".slice(7, 13), "follow");
});

test("byteToCharOffsets: emoji takes four bytes and two UTF-16 units", () => {
  // 😀 is 4 bytes and 2 units; the space is 1 and 1; "follow" starts at byte 5, unit 3.
  assert.deepEqual(byteToCharOffsets("😀 follow", [5, 11]), [3, 9]);
  assert.equal("😀 follow".slice(3, 9), "follow");
});

test("byteToCharOffsets: any order, offsets at the end, and ASCII", () => {
  assert.deepEqual(byteToCharOffsets("a中b", [4, 0, 1, 5]), [2, 0, 1, 3]);
  assert.deepEqual(byteToCharOffsets("abc", [3]), [3]);
  assert.deepEqual(byteToCharOffsets("", []), []);
});

test("normalizeRel strips ./ and turns backslashes into slashes", () => {
  assert.equal(normalizeRel("./src/a.js"), "src/a.js");
  assert.equal(normalizeRel(`.${bs}src${bs}a.js`), "src/a.js");
  assert.equal(normalizeRel("a.js"), "a.js");
});

test("parseRgJson: multiple submatches with Chinese text before them", () => {
  const text = "这是 follow(cx) 和 follow(cx)";
  // bytes: 这是 = 6, space = 1 -> first "follow(cx)" at byte 7, 10 bytes; " 和 " = 5 bytes; second at 22
  const out = parseRgJson(
    `${rgMatch("./a.js", 4, text, [
      [7, 17],
      [22, 32],
    ])}\n`,
  );
  assert.equal(out.count, 1);
  assert.equal(out.truncated, false);
  assert.equal(out.files[0].rel, "a.js");
  const m = out.files[0].matches[0];
  assert.equal(m.line, 4);
  assert.equal(m.text, text);
  assert.deepEqual(m.ranges, [
    [3, 13],
    [16, 26],
  ]);
  assert.equal(text.slice(3, 13), "follow(cx)");
  assert.equal(text.slice(16, 26), "follow(cx)");
});

test("parseRgJson: groups lines by file in first-seen order, skips non-match events", () => {
  const stdout = [
    JSON.stringify({ type: "begin", data: { path: { text: "./b.js" } } }),
    rgMatch("./b.js", 1, "follow", [[0, 6]]),
    rgMatch("./a.js", 2, "follow", [[0, 6]]),
    rgMatch("./b.js", 9, "follow", [[0, 6]]),
    JSON.stringify({ type: "summary", data: {} }),
    "",
  ].join("\n");
  const out = parseRgJson(stdout);
  assert.deepEqual(
    out.files.map((f) => f.rel),
    ["b.js", "a.js"],
  );
  assert.deepEqual(
    out.files[0].matches.map((m) => m.line),
    [1, 9],
  );
  assert.equal(out.count, 3);
});

test("parseRgJson: total cap stops and sets truncated only when a match is left over", () => {
  const three = [1, 2, 3].map((n) => rgMatch("./a.js", n, "follow", [[0, 6]])).join("\n");
  const cut = parseRgJson(three, { total: 2 });
  assert.equal(cut.count, 2);
  assert.equal(cut.truncated, true);
  assert.equal(cut.files[0].matches.length, 2);
  const exact = parseRgJson(three, { total: 3 });
  assert.equal(exact.count, 3);
  assert.equal(exact.truncated, false);
});

test("parseRgJson: perFile caps one file's lines without counting them against total", () => {
  const stdout = [1, 2, 3].map((n) => rgMatch("./a.js", n, "follow", [[0, 6]])).join("\n") + "\n" + rgMatch("./b.js", 1, "follow", [[0, 6]]);
  const out = parseRgJson(stdout, { total: 500, perFile: 2 });
  assert.equal(out.files[0].matches.length, 2);
  assert.equal(out.files[1].rel, "b.js");
  assert.equal(out.count, 3);
  assert.equal(out.truncated, false);
});

test("rg exit 1 (no matches): empty output and status 1 is not an error", () => {
  const { body, code } = takeExit("__RG_EXIT__ 1\n");
  assert.equal(code, 1);
  assert.deepEqual(parseRgJson(body), { files: [], count: 0, truncated: false });
});

test("takeExit: the status line, a cut output (no status), and a marker mid-line", () => {
  const ok = takeExit(`${rgMatch("./a.js", 1, "x", [[0, 1]])}\n__RG_EXIT__ 0\n`);
  assert.equal(ok.code, 0);
  assert.equal(ok.body.endsWith("\n"), true);
  assert.equal(takeExit('{"type":"begin"}\n').code, null);
  assert.equal(takeExit("abc__RG_EXIT__ 0").code, null);
});

test("a bad regex: rg exit 2 gives the first line of stderr", () => {
  assert.equal(firstLine("rg: regex parse error:\n    (?:(\n    ^\nerror: unclosed group\n"), "rg: regex parse error:");
  assert.equal(firstLine(""), "Search failed");
});

test("a bad regex throws in matcherFor, so git and rg report the same", () => {
  assert.throws(() => matcherFor({ query: "(", regex: true }), SyntaxError);
  assert.doesNotThrow(() => matcherFor({ query: "(", regex: false }));
});

test("matcherFor: case, word and literal rules", () => {
  assert.deepEqual(rangesIn("Follow follow", matcherFor({ query: "follow", matchCase: false })), [
    [0, 6],
    [7, 13],
  ]);
  assert.deepEqual(rangesIn("Follow follow", matcherFor({ query: "follow", matchCase: true })), [[7, 13]]);
  assert.deepEqual(rangesIn("follows follow", matcherFor({ query: "follow", word: true })), [[8, 14]]);
  // A Chinese letter next to the word is a letter for -w, as rg counts it.
  assert.deepEqual(rangesIn("中follow", matcherFor({ query: "follow", word: true })), []);
  assert.deepEqual(rangesIn("a.b axb", matcherFor({ query: "a.b" })), [[0, 3]]);
  assert.deepEqual(rangesIn("a1 a22", matcherFor({ query: "a\\d+", regex: true })), [
    [0, 2],
    [3, 6],
  ]);
});

test("matcherFor: an empty match highlights nothing and does not loop", () => {
  assert.deepEqual(rangesIn("abc", matcherFor({ query: "x*", regex: true })), []);
});

test("parseGitGrep: a ':' in the text is kept whole", () => {
  const stdout = `a/b.js\u00003\u00001\u0000const x: number = follow(cx); y: 1\n`;
  const out = parseGitGrep(stdout, { query: "follow", matchCase: false, word: false, regex: false });
  assert.equal(out.count, 1);
  const m = out.files[0].matches[0];
  assert.equal(out.files[0].rel, "a/b.js");
  assert.equal(m.line, 3);
  assert.equal(m.text, "const x: number = follow(cx); y: 1");
  assert.deepEqual(m.ranges, [[18, 24]]);
  assert.equal(m.text.slice(18, 24), "follow");
});

test("parseGitGrep: several matches in one line and Chinese text", () => {
  const out = parseGitGrep(`f.js\u00001\u00001\u0000这是 follow follow\n`, { query: "follow" });
  assert.deepEqual(out.files[0].matches[0].ranges, [
    [3, 9],
    [10, 16],
  ]);
  assert.equal("这是 follow follow".slice(3, 9), "follow");
});

test("parseGitGrep: total and perFile caps (git rejected --max-count)", () => {
  const stdout = ["a.js", "b.js", "a.js", "c.js"].map((f, i) => `${f}\u0000${i + 1}\u00001\u0000follow\n`).join("");
  // a.js's second line is over perFile: skipped, not counted; c.js is the third counted match.
  const out = parseGitGrep(stdout, { query: "follow", total: 3, perFile: 1 });
  assert.deepEqual(
    out.files.map((f) => f.rel),
    ["a.js", "b.js", "c.js"],
  );
  assert.equal(out.count, 3);
  assert.equal(out.truncated, false);
  const capped = parseGitGrep(stdout, { query: "follow", total: 2 });
  assert.equal(capped.count, 2);
  assert.equal(capped.truncated, true);
});

test("parseGitGrep: a line without three NULs is skipped", () => {
  assert.deepEqual(parseGitGrep("junk line\n", { query: "x" }), { files: [], count: 0, truncated: false });
});
