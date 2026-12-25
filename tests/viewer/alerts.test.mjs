import test from "node:test";
import assert from "node:assert/strict";
import { markdownBlocks } from "../../mods/awsome-viewer/files/model.js";

test("markdownBlocks parses GitHub alert callouts and preserves surrounding blocks", () => {
  const md = [
    "# Title",
    "",
    "> [!NOTE]",
    "> Useful **context** with [link][1].",
    ">",
    "> Second paragraph.",
    "",
    "> [!WARNING]",
    "> Careful here.",
    "",
    "Normal paragraph.",
    "",
    "[1]: https://example.com",
  ].join("\n");

  const blocks = markdownBlocks(md, "/repo");
  const alerts = blocks.filter((b) => b.type === "alert");
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].kind, "note");
  assert.match(alerts[0].text, /Useful \*\*context\*\*/);
  assert.match(alerts[0].text, /Second paragraph\./);
  assert.match(alerts[0].text, /\[1\]: https:\/\/example\.com/);
  assert.equal(alerts[1].kind, "warning");
  assert.match(alerts[1].text, /Careful here\./);
});

test("markdownBlocks does not parse alert syntax inside fenced code blocks", () => {
  const md = ["```md", "> [!CAUTION]", "> Not an alert", "```"].join("\n");
  const blocks = markdownBlocks(md, "/repo");
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "code");
});
