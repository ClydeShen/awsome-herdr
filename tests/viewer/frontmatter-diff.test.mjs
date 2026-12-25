import test from "node:test";
import assert from "node:assert/strict";
import { diffLineTone, parseFrontmatterEntries } from "../../mods/awsome-viewer/files/model.js";

test("parseFrontmatterEntries extracts key/value pairs, quoted strings, and lists", () => {
  const yaml = ["# comment", "name: my-skill", 'description: "Helpful skill"', "tags:", "  - alpha", "  - beta"].join("\n");

  assert.deepEqual(parseFrontmatterEntries(yaml), [
    { key: "name", value: "my-skill" },
    { key: "description", value: "Helpful skill" },
    { key: "tags", value: "alpha, beta" },
  ]);
  assert.deepEqual(parseFrontmatterEntries(""), []);
});

test("diffLineTone classifies diff headers, hunks, additions, deletions, and context", () => {
  assert.equal(diffLineTone("diff --git a/a.js b/a.js"), "muted");
  assert.equal(diffLineTone("--- a/a.js"), "muted");
  assert.equal(diffLineTone("+++ b/a.js"), "muted");
  assert.equal(diffLineTone("@@ -1,3 +1,4 @@"), "accent");
  assert.equal(diffLineTone("+added line"), "ansi2");
  assert.equal(diffLineTone("-removed line"), "ansi1");
  assert.equal(diffLineTone(" context line"), null);
});
