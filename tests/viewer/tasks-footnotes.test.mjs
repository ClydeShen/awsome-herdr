import test from "node:test";
import assert from "node:assert/strict";
import { markdownBlocks } from "../../mods/awsome-viewer/files/model.js";
import { renderMermaidPng } from "../../mods/awsome-viewer/files/mermaid.js";

test("markdownBlocks parses task lists with indentation and checked state", () => {
  const md = ["- [ ] First task", "- [x] Done **task**", "  - [X] Nested done"].join("\n");
  const blocks = markdownBlocks(md, "/repo");
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "tasks");
  assert.deepEqual(blocks[0].items, [
    { indent: 0, checked: false, text: "First task" },
    { indent: 0, checked: true, text: "Done **task**" },
    { indent: 1, checked: true, text: "Nested done" },
  ]);
});

test("markdownBlocks links footnotes and appends a numbered footnotes block", () => {
  const md = ["Here is a claim[^alpha] and another[^2].", "", "[^alpha]: First explanation.", "[^2]: Second explanation", "  with continuation."].join("\n");
  const blocks = markdownBlocks(md, "/repo");
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, "text");
  assert.match(blocks[0].text, /\[1\]\(#fn-alpha\)/);
  assert.match(blocks[0].text, /\[2\]\(#fn-2\)/);
  assert.equal(blocks[1].type, "footnotes");
  assert.deepEqual(blocks[1].items, [
    { id: "alpha", index: 1, text: "First explanation.", backIndex: 0 },
    { id: "2", index: 2, text: "Second explanation with continuation.", backIndex: 0 },
  ]);
});

test("renderMermaidPng prefers local renderer when available", async () => {
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  png[19] = 100;
  png[23] = 50;
  const files = new Map();
  let remoteCalled = false;
  const res = await renderMermaidPng("graph LR\nA-->B", {
    light: false,
    cacheDir: "mock-cache",
    cacheRel: ".cache",
    readFile: async (p) => files.get(p) ?? null,
    renderLocal: async (_code, { outPath }) => {
      files.set(outPath, png);
      return true;
    },
    fetchFile: async () => {
      remoteCalled = true;
      return null;
    },
  });
  assert.equal(remoteCalled, false);
  assert.equal(res.width, 100);
  assert.equal(res.height, 50);
});
