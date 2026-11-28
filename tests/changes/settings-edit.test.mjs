import test from "node:test";
import assert from "node:assert/strict";
import { editSettings } from "../../mods/awsome-changes/settings-edit.js";

const manifest = (settings) => `${JSON.stringify({ version: "1", ...(settings ? { settings } : {}) }, null, 2)}\n`;

test("a changed value is written under its dotted key", () => {
  const out = JSON.parse(editSettings(manifest({ default: { diff: "split" } }), [["sync.confirm", false, true]]));
  assert.deepEqual(out.settings, { default: { diff: "split" }, sync: { confirm: false } });
  assert.equal(out.version, "1");
});

test("a value equal to its default is removed, and empty objects with it", () => {
  const out = JSON.parse(editSettings(manifest({ sync: { confirm: false }, default: { diff: "split" } }), [["sync.confirm", true, true]]));
  assert.deepEqual(out.settings, { default: { diff: "split" } });
});

test("no settings left removes the settings key", () => {
  const out = JSON.parse(editSettings(manifest({ commit: { stageAll: "always" } }), [["commit.stageAll", "ask", "ask"]]));
  assert.equal("settings" in out, false);
});

test("several edits, and lists compared by value", () => {
  const list = [{ file: ".github/commit.md" }];
  const out = JSON.parse(
    editSettings(manifest(), [
      ["commit.instructions", list, []],
      ["commit.agent", "auto", "auto"],
    ]),
  );
  assert.deepEqual(out.settings, { commit: { instructions: list } });
  assert.equal(JSON.parse(editSettings(manifest({ commit: { instructions: list } }), [["commit.instructions", [], []]])).settings, undefined);
});

test("the text ends with a newline and keeps the other keys in place", () => {
  const raw = `${JSON.stringify({ $schema: "./mod.schema.json", version: "2", place: "left" }, null, 2)}\n`;
  const text = editSettings(raw, [["fetch.auto", false, true]]);
  assert.ok(text.endsWith("}\n"));
  assert.deepEqual(Object.keys(JSON.parse(text)), ["$schema", "version", "place", "settings"]);
});
