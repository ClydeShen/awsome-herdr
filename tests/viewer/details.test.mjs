import test from "node:test";
import assert from "node:assert/strict";
import { markdownBlocks } from "../../mods/awsome-viewer/files/model.js";

test("markdownBlocks parses <details> with <summary> and open attribute", () => {
  const md = [
    "<details>",
    "<summary>Click to expand</summary>",
    "",
    "Hidden **markdown** content.",
    "</details>",
    "",
    "<details open>",
    "<summary><b>Already</b> open</summary>",
    "Visible body.",
    "</details>",
  ].join("\n");

  const blocks = markdownBlocks(md, "/repo");
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, "details");
  assert.equal(blocks[0].open, false);
  assert.equal(blocks[0].summary, "Click to expand");
  assert.match(blocks[0].text, /Hidden \*\*markdown\*\* content\./);

  assert.equal(blocks[1].type, "details");
  assert.equal(blocks[1].open, true);
  assert.equal(blocks[1].summary, "Already open");
  assert.equal(blocks[1].text, "Visible body.");
});

test("markdownBlocks ignores <details> inside fenced code blocks", () => {
  const md = ["```html", "<details><summary>Code</summary>Body</details>", "```"].join("\n");
  const blocks = markdownBlocks(md, "/repo");
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "code");
});
