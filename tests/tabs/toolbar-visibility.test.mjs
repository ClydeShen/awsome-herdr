import test from "node:test";
import assert from "node:assert/strict";
import { requiredMod, isButtonShown } from "../../mods/awsome-tabs/actions/toolbar.js";

const LAYOUT = {
  id: "root",
  children: [
    { id: "files", content: { mod: "awsome-filetree" } },
    { id: "changes", content: { mod: "awsome-changes" } },
    { id: "native", content: { mod: "files" } },
    { id: "hidden-node", hidden: true, content: { mod: "awsome-viewer" } },
  ],
};

test("requiredMod resolves explicit when.mod or layout node content.mod", () => {
  assert.equal(requiredMod({ when: { node: "files" } }, LAYOUT), "awsome-filetree");
  assert.equal(requiredMod({ when: { node: "changes" } }, LAYOUT), "awsome-changes");
  assert.equal(requiredMod({ when: { node: "native" } }, LAYOUT), "files");
  assert.equal(requiredMod({ when: { mod: "awsome-viewer", node: "native" } }, LAYOUT), "awsome-viewer");
  assert.equal(requiredMod({ when: { node: "missing" } }, LAYOUT), null);
});

test("isButtonShown respects layout visibility and installed awsome-* mods", () => {
  const filesBtn = { id: "files", when: { node: "files" } };
  const changesBtn = { id: "changes", when: { node: "changes" } };
  const nativeBtn = { id: "native", when: { node: "native" } };
  const hiddenBtn = { id: "hidden", when: { node: "hidden-node" } };

  // Before installedMods finishes probing (null), layout-present buttons remain visible.
  assert.equal(isButtonShown(filesBtn, LAYOUT, null), true);
  assert.equal(isButtonShown(changesBtn, LAYOUT, null), true);

  // Once probed, uninstalled awsome-* mods are hidden while installed and built-in mods stay shown.
  const installed = new Set(["awsome-filetree"]);
  assert.equal(isButtonShown(filesBtn, LAYOUT, installed), true);
  assert.equal(isButtonShown(changesBtn, LAYOUT, installed), false);
  assert.equal(isButtonShown(nativeBtn, LAYOUT, installed), true);
  assert.equal(isButtonShown(hiddenBtn, LAYOUT, installed), false);
});
