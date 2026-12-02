import test from "node:test";
import assert from "node:assert/strict";
import { findLayoutNode, paneHeaderMod } from "../../mods/awsome-tabs/layout.js";

test("findLayoutNode finds root, nested, and returns null when missing", () => {
  const tree = {
    id: "root",
    children: [
      { id: "sidebar", size: { px: 240 } },
      { id: "main", children: [{ id: "preview", hidden: true }] },
    ],
  };
  assert.equal(findLayoutNode(tree, "root")?.id, "root");
  assert.equal(findLayoutNode(tree, "preview")?.hidden, true);
  assert.equal(findLayoutNode(tree, "missing"), null);
  assert.equal(findLayoutNode(null, "root"), null);
});

test("paneHeaderMod locates nested pane header mod or returns null", () => {
  const withHeader = {
    id: "root",
    children: [{ id: "main", content: { pane: { header: { content: { mod: "awsome-changes" } } } } }],
  };
  const withoutHeader = { id: "root", children: [{ id: "sidebar" }] };
  assert.equal(paneHeaderMod(withHeader), "awsome-changes");
  assert.equal(paneHeaderMod(withoutHeader), null);
  assert.equal(paneHeaderMod(null), null);
});
