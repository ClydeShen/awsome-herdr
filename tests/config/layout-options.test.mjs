import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const layout = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "config", "layouts", "awsome.json"), "utf8"));
const ids = new Set();
(function walk(node) {
  ids.add(node.id);
  for (const child of node.children ?? []) walk(child);
})(layout);

test("the layout declares Herdr's four Look options", () => {
  assert.deepEqual(Object.keys(layout.options), ["pane_gaps", "sidebar_button", "space_marks", "helpers"]);
});

test("every option's default is one of its choices", () => {
  for (const [key, option] of Object.entries(layout.options)) {
    assert.ok(
      option.choices.some((c) => c.value === option.default),
      key,
    );
  }
});

test("every set patch names a declared choice and an existing node", () => {
  for (const option of Object.values(layout.options)) {
    for (const [value, patch] of Object.entries(option.set ?? {})) {
      assert.ok(
        option.choices.some((c) => c.value === value),
        value,
      );
      for (const id of Object.keys(patch)) assert.ok(ids.has(id), id);
    }
  }
});

test("the default pane gap leaves the layout as written", () => {
  const gaps = layout.options.pane_gaps;
  assert.equal(gaps.default, "4");
  assert.equal(gaps.set["4"], undefined);
});

test("the pane gap choices move the gap between blocks and between panes together", () => {
  const sets = layout.options.pane_gaps.set;
  for (const [value, patch] of Object.entries(sets)) {
    const px = value === "off" ? 0 : Number(value);
    assert.equal(patch["work-body"].gap, px);
    assert.equal(patch.main.content.pane.gap, px);
  }
});
