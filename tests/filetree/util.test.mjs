import test from "node:test";
import assert from "node:assert/strict";
import {
  dirOf,
  baseOf,
  join,
  ancestors,
  relTo,
  formatSize,
  words,
  sortEntries,
  parsePosixStat,
  parseNulList,
  dirsOf,
  isGitStateChange,
  gitDecorOn,
  nextPoll,
  rowDisplay,
  isRecentFile,
} from "../../mods/awsome-filetree/util.js";

const bs = String.fromCharCode(92);

test("relTo maps absolute paths under the root to relative ones", () => {
  assert.equal(relTo(`D:${bs}Repos${bs}x`, `${bs}${bs}?${bs}D:${bs}Repos${bs}x${bs}a${bs}b.txt`), "a/b.txt");
  assert.equal(relTo("D:/Repos/x", "d:/Repos/x/a.txt"), "a.txt");
  assert.equal(relTo("D:/Repos/x", `${bs}${bs}?${bs}D:${bs}Repos${bs}x`), "");
  assert.equal(relTo("D:/Repos/x", `${bs}${bs}?${bs}D:${bs}Repos${bs}xy${bs}a`), null);
  assert.equal(relTo("/home/u/p", "/home/u/p/src/a.js"), "src/a.js");
  assert.equal(relTo("/home/u/p", "/home/u/q/a.js"), null);
  assert.equal(relTo("", "x"), null);
});

test("dirOf and baseOf", () => {
  assert.equal(dirOf("a/b/c.txt"), "a/b");
  assert.equal(dirOf("c.txt"), "");
  assert.equal(baseOf("a/b/c.txt"), "c.txt");
  assert.equal(baseOf("a/b/"), "b");
});

test("join", () => {
  assert.equal(join("/r", "a"), "/r/a");
  assert.equal(join("/r/", "a"), "/r/a");
  assert.equal(join("/r", ""), "/r");
});

test("ancestors lists the folders above a path, nearest first", () => {
  assert.deepEqual(ancestors("a/b/c.txt"), ["a/b", "a"]);
  assert.deepEqual(ancestors("x"), []);
});

test("formatSize", () => {
  assert.equal(formatSize(null), "");
  assert.equal(formatSize(0), "0 B");
  assert.equal(formatSize(1023), "1023 B");
  assert.equal(formatSize(1024), "1.0 K");
  assert.equal(formatSize(1536), "1.5 K");
  assert.equal(formatSize(1048576), "1.0 M");
});

test("words splits on spaces and keeps quoted runs together", () => {
  assert.deepEqual(words(`a 'b c' "d e" f`), ["a", "b c", "d e", "f"]);
});

test("sortEntries puts folders first, then natural name order", () => {
  const list = [
    { name: "b.txt", dir: false },
    { name: "a", dir: true },
    { name: "a.txt", dir: false },
    { name: "B", dir: true },
  ];
  assert.deepEqual(
    sortEntries(list).map((e) => e.name),
    ["a", "B", "a.txt", "b.txt"],
  );
});

test("parsePosixStat reads stat lines and skips the rest", () => {
  const out = ["regular file/12/1700000000/a b.txt", "directory/4096/1700000100/src", "symbolic link/3/1700000200/ln", "garbage line"].join("\n");
  const list = parsePosixStat(out);
  assert.equal(list.length, 3);
  assert.deepEqual(list[0], { name: "a b.txt", dir: false, link: false, size: 12, mtime: 1700000000000 });
  assert.equal(list[1].dir, true);
  assert.equal(list[1].name, "src");
  assert.equal(list[2].link, true);
  assert.equal(list[2].dir, false);
  assert.equal(list[2].name, "ln");
});

test("parseNulList splits NUL output and normalises it", () => {
  const nul = "\0";
  assert.deepEqual(parseNulList(`a.txt${nul}src/b.js${nul}`), ["a.txt", "src/b.js"]);
  // Windows-style separators from rg or fd become "/", and a leading "./" goes.
  assert.deepEqual(parseNulList(`.${bs}src${bs}c.js${nul}./d.txt${nul}`), ["src/c.js", "d.txt"]);
  // Empty entries are dropped, repeats kept once.
  assert.deepEqual(parseNulList(`${nul}${nul}x${nul}${nul}./x${nul}`), ["x"]);
  assert.deepEqual(parseNulList(""), []);
  // Names keep their spaces and non-ASCII characters.
  assert.deepEqual(parseNulList(`a b/ç.txt${nul}`), ["a b/ç.txt"]);
});

test("dirsOf lists every folder above the files, once each", () => {
  assert.deepEqual([...dirsOf(["a/b/c.txt", "a/d.txt", "a/b/e.txt", "top.txt"])].sort(), ["a", "a/b"]);
  assert.deepEqual([...dirsOf(["x/y/z/deep.txt"])].sort(), ["x", "x/y", "x/y/z"]);
  assert.equal(dirsOf(["top.txt"]).size, 0);
  assert.equal(dirsOf([]).size, 0);
});

test("isGitStateChange knows what moves `git status` and what is noise", () => {
  for (const rel of [".git/index", ".git/HEAD", ".git/refs/heads/main", ".git/refs/remotes/origin/main"]) assert.equal(isGitStateChange(rel), true, rel);
  for (const rel of [
    ".git",
    ".git/index.lock",
    ".git/HEAD.lock",
    ".git/refs/heads/main.lock",
    ".git/objects/ab/cdef",
    ".git/logs/HEAD",
    ".git/COMMIT_EDITMSG",
    ".git/packed-refs.lock",
    "src/.git/index",
    "index",
  ])
    assert.equal(isGitStateChange(rel), false, rel);
});

test("gitDecorOn: auto follows Awsome Changes, on and off win, unknown values count as auto", () => {
  assert.equal(gitDecorOn("auto", true), true);
  assert.equal(gitDecorOn("auto", false), false);
  assert.equal(gitDecorOn(undefined, true), true);
  assert.equal(gitDecorOn(undefined, false), false);
  assert.equal(gitDecorOn("on", false), true);
  assert.equal(gitDecorOn("off", true), false);
  assert.equal(gitDecorOn("garbage", true), true);
});

test("nextPoll backs the Git and listing poll off after slow reads", () => {
  assert.equal(nextPoll(40), 10000);
  assert.equal(nextPoll(499), 10000);
  assert.equal(nextPoll(3000), 15000);
  assert.equal(nextPoll(20000), 60000);
});

test("rowDisplay respects minimal default, detail settings, and detailMinWidth", () => {
  assert.deepEqual(rowDisplay({ detail: false, width: 350 }), {
    active: false,
    narrow: false,
    showLineDelta: false,
    column: "none",
    recentMs: 0,
  });
  assert.deepEqual(rowDisplay({ detail: true, width: 350, column: "size", lineDelta: true, recentMinutes: 10 }), {
    active: true,
    narrow: false,
    showLineDelta: true,
    column: "size",
    recentMs: 600000,
  });
  assert.deepEqual(rowDisplay({ detail: true, width: 350, column: "none", lineDelta: false, recentMinutes: 0 }), {
    active: true,
    narrow: false,
    showLineDelta: false,
    column: "none",
    recentMs: 0,
  });
  assert.deepEqual(rowDisplay({ detail: true, width: 260, detailMinWidth: 300, column: "time", lineDelta: true, recentMinutes: 5 }), {
    active: false,
    narrow: true,
    showLineDelta: false,
    column: "none",
    recentMs: 0,
  });
});

test("isRecentFile checks modification recency within recentMs", () => {
  const now = 1_000_000;
  assert.equal(isRecentFile(now - 60_000, now, 600_000), true);
  assert.equal(isRecentFile(now - 700_000, now, 600_000), false);
  assert.equal(isRecentFile(now - 10_000, now, 0), false);
  assert.equal(isRecentFile(0, now, 600_000), false);
});
