import test from "node:test";
import assert from "node:assert/strict";
import { samePath, folderOf, fileCacheKey } from "../../mods/awsome-viewer/files/paths.js";

const bs = String.fromCharCode(92);

test("samePath treats the Windows verbatim prefix and drive letter case as the same file", () => {
  assert.equal(samePath("D:/a/b.txt", `${bs}${bs}?${bs}D:${bs}a${bs}b.txt`), true);
  assert.equal(samePath("d:/a/b.txt", "D:/a/b.txt"), true);
  assert.equal(samePath(`D:${bs}a${bs}b.txt`, "D:/a/b.txt"), true);
});

test("samePath is false for other files and keeps POSIX paths exact", () => {
  assert.equal(samePath("/home/u/x", "/home/u/x"), true);
  assert.equal(samePath("/a/b", "/a/c"), false);
  assert.equal(samePath("D:/a/b.txt", "D:/a/b.txt.bak"), false);
});

test("folderOf gives the folder without a trailing separator", () => {
  assert.equal(folderOf("D:/a/b.txt"), "D:/a");
  assert.equal(folderOf(`D:${bs}a${bs}b.txt`), `D:${bs}a`);
  assert.equal(folderOf("/home/u/x.md"), "/home/u");
});

test("folderOf keeps a root folder usable: '/x' gives '/', 'D:/x.txt' gives 'D:/', a bare name gives ''", () => {
  assert.equal(folderOf("/x"), "/");
  assert.equal(folderOf("D:/x.txt"), "D:/");
  assert.equal(folderOf("x.txt"), "");
});

test("fileCacheKey separates local and remote files", () => {
  assert.equal(fileCacheKey({ path: "/a/b.js", on: null }), "\0/a/b.js");
  assert.notEqual(fileCacheKey({ path: "/a/b.js", on: null }), fileCacheKey({ path: "/a/b.js", on: "ssh-box" }));
});
