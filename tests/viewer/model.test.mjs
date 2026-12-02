import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_CHARS,
  buildRows,
  expandTabs,
  frontMatter,
  headingAnchor,
  hunkKey,
  imageLine,
  joinText,
  markdownBlocks,
  parseHunks,
  resolvePath,
  splitText,
  viewable,
} from "../../mods/awsome-viewer/files/model.js";

test("resolvePath: resolves relative, absolute, encoded, and rejects external schemes", () => {
  assert.equal(resolvePath("/repo/docs", "./img.png"), "/repo/docs/img.png");
  assert.equal(resolvePath("/repo/docs", "../assets/pic%201.png?v=2#top"), "/repo/assets/pic 1.png");
  assert.equal(resolvePath("/repo/docs", "/root/logo.svg"), "/root/logo.svg");
  assert.equal(resolvePath("/repo/docs", "file:///a/b.png"), "/a/b.png");
  assert.equal(resolvePath("/repo/docs", "https://example.com/a.png"), null);
  assert.equal(resolvePath("/repo/docs", "mailto:test@example.com"), null);
  assert.equal(resolvePath("/repo/docs", ""), null);
});

test("frontMatter: parses YAML front matter and rejects thematic breaks or unclosed fences", () => {
  assert.deepEqual(frontMatter(["---", "title: Hello", "tags: [a, b]", "---", "# Body"]), {
    end: 3,
    text: "title: Hello\ntags: [a, b]",
  });
  assert.deepEqual(frontMatter(["\uFEFF---", "# comment", "..."]), {
    end: 2,
    text: "# comment",
  });
  assert.equal(frontMatter(["---", "Just a paragraph", "---"]), null);
  assert.equal(frontMatter(["---", "title: Unclosed"]), null);
});

test("headingAnchor: normalizes headings with markup and Unicode", () => {
  assert.equal(headingAnchor("Hello `World` & [Link](https://a.test)"), "hello-world--link");
  assert.equal(headingAnchor("<b>Café</b> _italic_ snake_case"), "café-italic-snake_case");
});

test("imageLine: parses markdown, reference, linked, bulleted, and HTML images", () => {
  const refs = new Map([
    ["pic", "./shots/pic.png"],
    ["site", "https://example.com"],
  ]);

  assert.deepEqual(imageLine("![alt](a.png)", refs, "/docs"), {
    bullet: false,
    items: [{ alt: "alt", path: "/docs/a.png", href: null }],
  });
  assert.deepEqual(imageLine("- ![r][pic]", refs, "/docs"), {
    bullet: true,
    items: [{ alt: "r", path: "/docs/shots/pic.png", href: null }],
  });
  assert.deepEqual(imageLine("[![b](b.jpg)][site]", refs, "/docs"), {
    bullet: false,
    items: [{ alt: "b", path: "/docs/b.jpg", href: "https://example.com" }],
  });
  assert.deepEqual(imageLine('<a href="https://x.test"><img src="c.webp" alt="c" width="120" height="80"></a>', refs, "/docs"), {
    bullet: false,
    items: [{ alt: "c", path: "/docs/c.webp", href: "https://x.test", width: 120, height: 80 }],
  });
  assert.equal(imageLine("  ![indented](a.png)", refs, "/docs"), null);
  assert.equal(imageLine("not an image", refs, "/docs"), null);
});

test("markdownBlocks: extracts front matter, code fences, heading anchors, images, and refs", () => {
  const md = [
    "---",
    "title: Demo",
    "---",
    "# Intro",
    "",
    "See [ref] below.",
    "",
    "# Intro",
    "",
    "  ```js",
    "  const a = 1;",
    "  ```",
    "",
    "![hero](hero.png)",
    "",
    "Gallery:",
    "",
    "![one](one.png) ![two](two.png)",
    "",
    "[ref]: https://example.com",
  ].join("\n");

  const blocks = markdownBlocks(md, "/docs");
  assert.deepEqual(blocks, [
    { type: "code", lang: "yaml", text: "title: Demo" },
    { type: "text", text: "# Intro\n\nSee [ref] below.\n\n\n[ref]: https://example.com", anchor: "intro" },
    { type: "text", text: "# Intro\n\n\n[ref]: https://example.com", anchor: "intro-1" },
    { type: "code", lang: "js", text: "const a = 1;" },
    { type: "image", alt: "hero", path: "/docs/hero.png" },
    { type: "text", text: "\nGallery:\n\n\n[ref]: https://example.com" },
    {
      type: "images",
      rows: [
        {
          bullet: false,
          items: [
            { alt: "one", path: "/docs/one.png", href: null },
            { alt: "two", path: "/docs/two.png", href: null },
          ],
        },
      ],
    },
  ]);
});

test("parseHunks: parses added, removed, and changed diff hunks", () => {
  const diff = ["@@ -2,0 +3,2 @@", "+new1", "+new2", "@@ -5,2 +7,0 @@", "-old1", "-old2", "@@ -10 +10 @@", "-before", "+after"].join("\n");

  assert.deepEqual(parseHunks(diff), [
    { line: 2, count: 2, kind: "added", oldStart: 2, old: [] },
    { line: 7, count: 0, kind: "removed", oldStart: 5, old: ["old1", "old2"] },
    { line: 9, count: 1, kind: "changed", oldStart: 10, old: ["before"] },
  ]);
});

test("expandTabs: expands tabs to 4-column stops and strips trailing CR", () => {
  assert.equal(expandTabs("\tfoo\r"), "    foo");
  assert.equal(expandTabs("a\tb\tcd\te"), "a   b   cd  e");
});

test("buildRows: emits line, collapsed removed, and expanded old rows", () => {
  const hunks = [
    { line: 1, count: 1, kind: "changed", oldStart: 2, old: ["prev"] },
    { line: 2, count: 0, kind: "removed", oldStart: 4, old: ["gone"] },
  ];

  const collapsed = buildRows(["a", "b"], hunks, new Set());
  assert.deepEqual(
    collapsed.map((r) => ({ key: r.key, type: r.type, number: r.number, text: r.text })),
    [
      { key: "line-0", type: "line", number: 1, text: "a" },
      { key: "line-1", type: "line", number: 2, text: "b" },
      { key: "removed-2", type: "removed", number: undefined, text: undefined },
    ],
  );

  const open = new Set([hunkKey(hunks[0]), hunkKey(hunks[1])]);
  const expanded = buildRows(["a", "b"], hunks, open);
  assert.deepEqual(
    expanded.map((r) => ({ key: r.key, type: r.type, number: r.number, text: r.text })),
    [
      { key: "line-0", type: "line", number: 1, text: "a" },
      { key: "old-2", type: "old", number: 2, text: "prev" },
      { key: "line-1", type: "line", number: 2, text: "b" },
      { key: "old-4", type: "old", number: 4, text: "gone" },
    ],
  );
});

test("viewable: handles null, binary, oversized, and valid text", () => {
  assert.deepEqual(viewable(null), { problem: "This file is no longer available." });
  assert.deepEqual(viewable("abc\0def"), { problem: "This is a binary file, so there's no text to show." });

  const huge = "x".repeat(MAX_CHARS + 5);
  const truncated = viewable(huge);
  assert.equal(truncated.truncated, true);
  assert.equal(truncated.text, `${"x".repeat(MAX_CHARS)}\n… (file truncated)`);

  assert.deepEqual(viewable("hello"), { text: "hello" });
});

test("splitText & joinText: round-trips LF, CRLF, and BOM", () => {
  for (const [raw, expected] of [
    ["a\nb\n", { text: "a\nb\n", eol: "\n", bom: false }],
    ["a\r\nb\r\n", { text: "a\nb\n", eol: "\r\n", bom: false }],
    ["\uFEFFa\nb", { text: "a\nb", eol: "\n", bom: true }],
    ["\uFEFFa\r\nb", { text: "a\nb", eol: "\r\n", bom: true }],
  ]) {
    const split = splitText(raw);
    assert.deepEqual(split, expected);
    assert.equal(joinText(split.text, split.eol, split.bom), raw);
  }
});
