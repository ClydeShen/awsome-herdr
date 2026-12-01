import test from "node:test";
import assert from "node:assert/strict";
import { boundKeyFor, problemWith } from "../../mods/awsome-config/model.js";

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
