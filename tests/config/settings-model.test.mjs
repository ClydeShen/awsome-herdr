import test from "node:test";
import assert from "node:assert/strict";
import { boundKeyFor, changedValues, filterInstalled, isChanged, lostValues, parseInput, problemWith, rebind } from "../../mods/awsome-config/model.js";

test("boundKeyFor reads shortcut from keys.json section or falls back", () => {
  const keysData = {
    global: { "alt-~": "mod.open:awsome-config" },
    "mod:awsome-viewer": {
      "ctrl-s": "awsome-viewer.save",
      "ctrl-k": { command: "awsome-viewer.aiEdit" },
    },
  };
  assert.equal(boundKeyFor(keysData, "awsome-viewer.save", "mod:awsome-viewer", ""), "ctrl-s");
  assert.equal(boundKeyFor(keysData, "awsome-viewer.aiEdit", "mod:awsome-viewer", ""), "ctrl-k");
  assert.equal(boundKeyFor(keysData, "awsome-viewer.deleteLine", "mod:awsome-viewer", ""), "");
  assert.equal(boundKeyFor(keysData, "awsome-tabs.spaceMenu", "missing-section", "alt-m"), "alt-m");
});

test("problemWith allows empty keys, zero durations, and object editor entries", () => {
  assert.equal(problemWith({ type: "key" }, ""), null);
  assert.equal(problemWith({ type: "key" }, "ctrl-s"), null);
  assert.notEqual(problemWith({ type: "key" }, "ctrl s"), null);

  assert.equal(problemWith({ type: "duration" }, 0), null);
  assert.equal(problemWith({ type: "duration" }, "0ms"), null);
  assert.notEqual(problemWith({ type: "duration" }, -1), null);

  assert.equal(problemWith({ type: "list" }, ["code", { name: "VS Code", exe: "Code.exe" }]), null);
  assert.notEqual(problemWith({ type: "list" }, [{ exe: "missing-name.exe" }]), null);
});

test("rebind moves shortcuts, restores displaced bindings, and supports unbinding", () => {
  const initialKeys = {
    global: { "alt-n": "other.action", "alt-x": "my.action" },
    "mod:awsome-filetree": { f2: "awsome-filetree.rename", "ctrl-r": "other.modAction" },
  };

  const step1 = rebind(initialKeys, {}, "my.action", "alt-n", "global");
  assert.equal(step1.keys.global["alt-n"], "my.action");
  assert.equal(step1.keys.global["alt-x"], undefined);
  assert.equal(step1.took, "other.action");
  assert.equal(step1.displaced["alt-n"], "other.action");

  const step2 = rebind(step1.keys, step1.displaced, "my.action", "alt-m", "global");
  assert.equal(step2.keys.global["alt-n"], "other.action");
  assert.equal(step2.keys.global["alt-m"], "my.action");
  assert.equal(step2.displaced["alt-n"], undefined);

  const step3 = rebind(step2.keys, step2.displaced, "awsome-filetree.rename", "ctrl-r", "mod:awsome-filetree");
  assert.equal(step3.keys["mod:awsome-filetree"]["ctrl-r"], "awsome-filetree.rename");
  assert.equal(step3.keys["mod:awsome-filetree"].f2, undefined);
  assert.equal(step3.displaced["mod:awsome-filetree ctrl-r"], "other.modAction");

  const step4 = rebind(step3.keys, step3.displaced, "awsome-filetree.rename", "", "mod:awsome-filetree");
  assert.equal(step4.keys["mod:awsome-filetree"]["ctrl-r"], "other.modAction");
  assert.equal(step4.displaced["mod:awsome-filetree ctrl-r"], undefined);
});

test("isChanged detects modified shortcuts via boundKeyFor and tracks changedValues/lostValues", () => {
  const keyField = { key: "keys.save", type: "key", action: "awsome-viewer.save", section: "mod:awsome-viewer", default: "ctrl-s" };
  const numField = { key: "limits.files", type: "number", default: 200 };
  const keys = { "mod:awsome-viewer": { "ctrl-alt-s": "awsome-viewer.save" } };

  assert.equal(isChanged(keyField, boundKeyFor(keys, keyField.action, keyField.section, keyField.default)), true);
  assert.equal(isChanged(keyField, "ctrl-s"), false);
  assert.deepEqual(changedValues([numField], { limits: { files: 350 } }), { "limits.files": 350 });
  assert.deepEqual(changedValues([numField], { limits: { files: 200 } }), {});

  const lost = lostValues({ version: "1.0.0", values: { "limits.files": 350 } }, [numField], { version: "1.1.0", settings: { limits: { files: 200 } } });
  assert.deepEqual(lost, { "limits.files": 350 });
});

test("parseInput and filterInstalled normalize user inputs and tab filtering", () => {
  assert.deepEqual(parseInput({ type: "number", min: 10, max: 100 }, " 42 "), { value: 42 });
  assert.ok(parseInput({ type: "number", min: 10, max: 100 }, "5").error);
  assert.deepEqual(parseInput({ type: "list" }, "code, cursor, "), { value: ["code", "cursor"] });
  assert.deepEqual(parseInput({ type: "duration" }, "500"), { value: 500 });
  assert.deepEqual(parseInput({ type: "key" }, " Ctrl-S "), { value: "ctrl-s" });

  const rows = [
    { name: "awsome-viewer", title: "Awsome Viewer", herdr: false },
    { name: "pane", title: "Pane", herdr: true },
  ];
  assert.deepEqual(
    filterInstalled(rows, "yours", "view").map((r) => r.name),
    ["awsome-viewer"],
  );
  assert.deepEqual(
    filterInstalled(rows, "herdr", "").map((r) => r.name),
    ["pane"],
  );
});
