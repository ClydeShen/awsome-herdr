import test from "node:test";
import assert from "node:assert/strict";
import { hiddenOf, toggleHidden, visibilityChoices } from "../../mods/awsome-statusline/visibility.js";

test("a stored value that is not an array means nothing is hidden", () => {
  assert.deepEqual(hiddenOf(undefined), []);
  assert.deepEqual(hiddenOf(null), []);
  assert.deepEqual(hiddenOf("machine"), []);
  assert.deepEqual(hiddenOf(["machine"]), ["machine"]);
});

test("toggleHidden adds an absent key and removes a present one", () => {
  assert.deepEqual(toggleHidden(["machine"], "agents"), ["machine", "agents"]);
  assert.deepEqual(toggleHidden(["machine", "agents"], "machine"), ["agents"]);
  assert.deepEqual(toggleHidden(undefined, "palette"), ["palette"]);
});

test("toggleHidden does not change the list it was given", () => {
  const list = ["machine"];
  toggleHidden(list, "machine");
  assert.deepEqual(list, ["machine"]);
});

test("toggling twice restores the list", () => {
  assert.deepEqual(toggleHidden(toggleHidden([], "awsome-viewer.pos"), "awsome-viewer.pos"), []);
});

test("visibilityChoices lists every entry in bar order, checked when shown", () => {
  const entries = [
    { key: "machine", name: "Machine" },
    { key: "awsome-viewer.pos", name: "Cursor position" },
    { key: "palette", name: "Command hint" },
  ];
  assert.deepEqual(visibilityChoices(entries, ["awsome-viewer.pos"]), [
    { id: "machine", label: "Machine", checked: true },
    { id: "awsome-viewer.pos", label: "Cursor position", checked: false },
    { id: "palette", label: "Command hint", checked: true },
  ]);
});

test("visibilityChoices falls back to the key when an entry has no name", () => {
  assert.deepEqual(visibilityChoices([{ key: "x.y" }], undefined), [{ id: "x.y", label: "x.y", checked: true }]);
});
