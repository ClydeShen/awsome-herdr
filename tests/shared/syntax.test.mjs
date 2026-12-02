import test from "node:test";
import assert from "node:assert/strict";
import { languageOf, fenceLanguage, syntaxColors, tokenizeLine, highlightLines } from "../../mods/awsome-viewer/syntax.js";

function assertLineCoverage(lines, highlighted) {
  assert.equal(highlighted.length, lines.length);
  for (let i = 0; i < lines.length; i++) {
    const runs = highlighted[i];
    assert.ok(Array.isArray(runs) && runs.length > 0);
    assert.equal(runs.map((r) => r.text).join(""), lines[i]);
    for (const run of runs) {
      assert.equal(typeof run.text, "string");
      assert.ok(run.kind === null || typeof run.kind === "string");
    }
  }
}

test("languageOf resolves extensions, special filenames, env files, and jsonc paths", () => {
  assert.equal(languageOf("src/app.js"), "js");
  assert.equal(languageOf("src/types.TS"), "ts");
  assert.equal(languageOf("README"), "txt");
  assert.equal(languageOf(""), "txt");
  assert.equal(languageOf(null), "txt");
  assert.equal(languageOf("deploy/Dockerfile"), "dockerfile");
  assert.equal(languageOf("Makefile"), "makefile");
  assert.equal(languageOf("Gemfile"), "rb");
  assert.equal(languageOf(".prettierrc"), "jsonc");
  assert.equal(languageOf(".env"), "env");
  assert.equal(languageOf(".env.local"), "env");
  assert.equal(languageOf("tsconfig.json"), "jsonc");
  assert.equal(languageOf(".vscode/settings.json"), "jsonc");
});

test("fenceLanguage normalizes common fence names and falls back cleanly", () => {
  assert.equal(fenceLanguage("javascript"), "js");
  assert.equal(fenceLanguage("TypeScript"), "ts");
  assert.equal(fenceLanguage("python3"), "py");
  assert.equal(fenceLanguage("c++"), "c");
  assert.equal(fenceLanguage("bash"), "sh");
  assert.equal(fenceLanguage("markdown"), "md");
  assert.equal(fenceLanguage(""), "txt");
  assert.equal(fenceLanguage(null), "txt");
  assert.equal(fenceLanguage("zig"), "zig");
});

test("syntaxColors maps theme tokens to syntax highlight kinds", () => {
  const colors = syntaxColors({
    ansi1: "#1",
    ansi2: "#2",
    ansi3: "#3",
    ansi4: "#4",
    ansi5: "#5",
    ansi6: "#6",
    dim: "#dim",
  });
  assert.deepEqual(colors, {
    keyword: "#5",
    string: "#2",
    comment: "#dim",
    number: "#1",
    constant: "#6",
    function: "#4",
    type: "#3",
    tag: "#1",
    attribute: "#3",
    property: "#1",
  });
});

test("JS/TS highlights keywords, template strings across lines, and multiline block comments", () => {
  const lines = ["const msg = `hello", "world ${name}`;", "/* block start", "block end */ return 42; // trailing"];
  const highlighted = highlightLines(lines, "js");
  assertLineCoverage(lines, highlighted);

  assert.ok(highlighted[0].some((r) => r.text === "const" && r.kind === "keyword"));
  assert.ok(highlighted[0].some((r) => r.text === "`hello" && r.kind === "string"));
  assert.ok(highlighted[1].some((r) => r.text === "world ${name}`" && r.kind === "string"));
  assert.deepEqual(highlighted[2], [{ text: "/* block start", kind: "comment" }]);
  assert.ok(highlighted[3].some((r) => r.text === "block end */" && r.kind === "comment"));
  assert.ok(highlighted[3].some((r) => r.text === "return" && r.kind === "keyword"));
  assert.ok(highlighted[3].some((r) => r.text === "42" && r.kind === "number"));
  assert.ok(highlighted[3].some((r) => r.text === "// trailing" && r.kind === "comment"));

  const tsSingle = tokenizeLine("const re = /abc/gi;", "ts");
  assertLineCoverage(["const re = /abc/gi;"], [tsSingle.runs]);
  assert.ok(tsSingle.runs.some((r) => r.text === "/abc/gi" && r.kind === "string"));
});

test("Python highlights triple-quoted strings, hash comments, keywords, and constants", () => {
  const lines = ["def greet(): # header", '    doc = """line one', 'line two"""', "    return True"];
  const highlighted = highlightLines(lines, "py");
  assertLineCoverage(lines, highlighted);

  assert.ok(highlighted[0].some((r) => r.text === "def" && r.kind === "keyword"));
  assert.ok(highlighted[0].some((r) => r.text === "greet" && r.kind === "function"));
  assert.ok(highlighted[0].some((r) => r.text === "# header" && r.kind === "comment"));
  assert.ok(highlighted[1].some((r) => r.text === '"""line one' && r.kind === "string"));
  assert.deepEqual(highlighted[2], [{ text: 'line two"""', kind: "string" }]);
  assert.ok(highlighted[3].some((r) => r.text === "return" && r.kind === "keyword"));
  assert.ok(highlighted[3].some((r) => r.text === "True" && r.kind === "constant"));
});

test("JSON highlights property keys, strings, numbers, and constants", () => {
  const lines = ['{ "name": "herdr", "count": 3, "ok": true }'];
  const highlighted = highlightLines(lines, "json");
  assertLineCoverage(lines, highlighted);

  assert.ok(highlighted[0].some((r) => r.text === '"name"' && r.kind === "property"));
  assert.ok(highlighted[0].some((r) => r.text === '"herdr"' && r.kind === "string"));
  assert.ok(highlighted[0].some((r) => r.text === "3" && r.kind === "number"));
  assert.ok(highlighted[0].some((r) => r.text === "true" && r.kind === "constant"));
});

test("Rust, Go, CSS, HTML, SQL, and Markdown reconstruct lines with expected token kinds", () => {
  const rs = ["fn main() { let n: u32 = 10; }"];
  const rsOut = highlightLines(rs, "rs");
  assertLineCoverage(rs, rsOut);
  assert.ok(rsOut[0].some((r) => r.text === "fn" && r.kind === "keyword"));
  assert.ok(rsOut[0].some((r) => r.text === "main" && r.kind === "function"));
  assert.ok(rsOut[0].some((r) => r.text === "u32" && r.kind === "type"));
  assert.ok(rsOut[0].some((r) => r.text === "10" && r.kind === "number"));

  const go = ["func run(s string) { return `raw` }"];
  const goOut = highlightLines(go, "go");
  assertLineCoverage(go, goOut);
  assert.ok(goOut[0].some((r) => r.text === "func" && r.kind === "keyword"));
  assert.ok(goOut[0].some((r) => r.text === "string" && r.kind === "type"));
  assert.ok(goOut[0].some((r) => r.text === "`raw`" && r.kind === "string"));

  const css = ["/* style */", "  color: red;"];
  const cssOut = highlightLines(css, "css");
  assertLineCoverage(css, cssOut);
  assert.deepEqual(cssOut[0], [{ text: "/* style */", kind: "comment" }]);
  assert.ok(cssOut[1].some((r) => r.text === "color" && r.kind === "property"));

  const html = ['<div class="box"><!-- note --></div>'];
  const htmlOut = highlightLines(html, "html");
  assertLineCoverage(html, htmlOut);
  assert.ok(htmlOut[0].some((r) => r.text === "<div" && r.kind === "tag"));
  assert.ok(htmlOut[0].some((r) => r.text === "class" && r.kind === "attribute"));
  assert.ok(htmlOut[0].some((r) => r.text === '"box"' && r.kind === "string"));
  assert.ok(htmlOut[0].some((r) => r.text === "<!-- note -->" && r.kind === "comment"));

  const sql = ["SELECT id FROM items -- all"];
  const sqlOut = highlightLines(sql, "sql");
  assertLineCoverage(sql, sqlOut);
  assert.ok(sqlOut[0].some((r) => r.text === "SELECT" && r.kind === "keyword"));
  assert.ok(sqlOut[0].some((r) => r.text === "FROM" && r.kind === "keyword"));
  assert.ok(sqlOut[0].some((r) => r.text === "-- all" && r.kind === "comment"));

  const md = ["# Title", "Use `npm test` now"];
  const mdOut = highlightLines(md, "md");
  assertLineCoverage(md, mdOut);
  assert.deepEqual(mdOut[0], [{ text: "# Title", kind: "keyword" }]);
  assert.ok(mdOut[1].some((r) => r.text === "`npm test`" && r.kind === "string"));
});

test("tokenizeLine returns plain unhighlighted run for txt and oversized lines", () => {
  const plain = tokenizeLine("const x = 1;", "txt");
  assert.deepEqual(plain, { runs: [{ text: "const x = 1;", kind: null }], state: null });

  const longLine = "a".repeat(2005);
  const prevState = { open: null, inTag: false, braces: 0 };
  const skipped = tokenizeLine(longLine, "js", prevState);
  assert.deepEqual(skipped, { runs: [{ text: longLine, kind: null }], state: prevState });
});
