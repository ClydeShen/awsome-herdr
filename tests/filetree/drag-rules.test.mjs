import test from "node:test";
import assert from "node:assert/strict";
import { rowAt, dropTarget, hoverFolder, topItems, canDrop, destOf, chipLabel, coversTarget } from "../../mods/awsome-filetree/drag-rules.js";

const dir = (rel, open = false) => ({ rel, e: { dir: true }, open });
const file = (rel) => ({ rel, e: { dir: false }, open: false });

test("rowAt maps a local y and a scroll offset to a row, -1 below the rows", () => {
  assert.equal(rowAt(0, 0, 22, 3), 0);
  assert.equal(rowAt(21.9, 0, 22, 3), 0);
  assert.equal(rowAt(22, 0, 22, 3), 1);
  assert.equal(rowAt(10, 44, 22, 3), 2);
  assert.equal(rowAt(66, 0, 22, 3), -1);
  assert.equal(rowAt(-5, 0, 22, 3), -1);
  assert.equal(rowAt(NaN, 0, 22, 3), -1);
});

test("dropTarget: a folder is itself, a file is its folder, blank space is the root", () => {
  assert.equal(dropTarget(dir("src")), "src");
  assert.equal(dropTarget(dir("src/lib")), "src/lib");
  assert.equal(dropTarget(file("src/a.js")), "src");
  assert.equal(dropTarget(file("a.js")), "");
  assert.equal(dropTarget(null), "");
});

test("hoverFolder is only a collapsed folder row", () => {
  assert.equal(hoverFolder(dir("src", false)), "src");
  assert.equal(hoverFolder(dir("src", true)), null);
  assert.equal(hoverFolder(file("a.js")), null);
  assert.equal(hoverFolder(null), null);
});

test("topItems drops items that sit inside another dragged folder", () => {
  assert.deepEqual(topItems(["a", "a/x.txt", "b.txt"]), ["a", "b.txt"]);
  assert.deepEqual(topItems(["a/x", "ab"]), ["a/x", "ab"]);
});

test("canDrop refuses an item, a folder inside a dragged folder, and a drop back where they were", () => {
  assert.equal(canDrop(["a"], "a"), false);
  assert.equal(canDrop(["a"], "a/b"), false);
  assert.equal(canDrop(["a/x.txt"], "a/x.txt"), false);
  assert.equal(canDrop(["src/a.js"], "src"), false);
  assert.equal(canDrop(["src/a.js", "src/b.js"], "src"), false);
  assert.equal(canDrop(["src/a.js", "lib/b.js"], "src"), true);
  assert.equal(canDrop(["a.txt"], "src"), true);
  assert.equal(canDrop(["src/a.js"], ""), true);
  assert.equal(canDrop(["a.txt"], ""), false);
  assert.equal(canDrop(["ab"], "a"), true);
});

test("destOf joins the target and the item's name; the root is no prefix", () => {
  assert.equal(destOf("src/a.js", "lib"), "lib/a.js");
  assert.equal(destOf("src/a.js", ""), "a.js");
  assert.equal(destOf("src", "lib/x"), "lib/x/src");
});

test("chipLabel shows the name for one item and a count for several", () => {
  assert.equal(chipLabel(["src/a.js"]), "a.js");
  assert.equal(chipLabel(["a", "b", "c"]), "3 items");
});

test("coversTarget skips a dropped folder that is the target or an ancestor of it", () => {
  assert.equal(coversTarget(false, "/r/a", "/r/a"), true);
  assert.equal(coversTarget(false, "/r/a", "/r/a/b"), true);
  assert.equal(coversTarget(false, "/r/a", "/r/ab"), false);
  assert.equal(coversTarget(false, "/r/a/", "/r/a/b"), true);
  assert.equal(coversTarget(false, "/r/A", "/r/a/b"), false);
});

test("coversTarget handles Windows separators and ignores case when asked", () => {
  const bs = String.fromCharCode(92);
  assert.equal(coversTarget(true, `D:${bs}R${bs}Src`, "d:/r/src/lib"), true);
  assert.equal(coversTarget(true, `D:${bs}R${bs}Src`, "d:/r/srcx"), false);
});

test("a dropped Windows path keeps its last name whichever separator it uses", async () => {
  const { baseOf } = await import("../../mods/awsome-filetree/util.js");
  const bs = String.fromCharCode(92);
  assert.equal(baseOf(`D:${bs}in${bs}a.txt`), "a.txt");
  assert.equal(baseOf("D:/in/a.txt"), "a.txt");
  assert.equal(baseOf(`D:${bs}in${bs}dir${bs}`), "dir");
});
