import test from "node:test";
import assert from "node:assert/strict";
import { sortPaths, batchMatters } from "../../mods/awsome-changes/git/watch-filter.js";

const ROOT = "C:/repo";
const BACKSLASH = String.fromCharCode(92);

// A fake `git check-ignore`: prints the given paths that match one of the ignored names.
function fakeGit(ignored) {
  const calls = [];
  const git = async (args) => {
    calls.push(args);
    const paths = args.slice(args.indexOf("--") + 1);
    const hits = paths.filter((p) => ignored.some((name) => p === name || p.startsWith(name)));
    return { code: hits.length ? 0 : 1, stdout: hits.map((p) => `${p}\n`).join(""), stderr: "" };
  };
  return { git, calls };
}

test("the root itself, or a path outside it, means read everything", () => {
  assert.equal(sortPaths([ROOT], ROOT).all, true);
  assert.equal(sortPaths(["D:/other/file"], ROOT).all, true);
});

test("Git's quiet files are dropped; index, HEAD and refs count", () => {
  assert.equal(sortPaths([`${ROOT}/.git/objects/ab/cdef`, `${ROOT}/.git/index.lock`, `${ROOT}/.git/logs/HEAD`], ROOT).git, false);
  assert.equal(sortPaths([`${ROOT}/.git/refs/awsome-changes/discard/1`], ROOT).git, false);
  assert.equal(sortPaths([`${ROOT}/.git/index`], ROOT).git, true);
  assert.equal(sortPaths([`${ROOT}/.git/refs/heads/main`], ROOT).git, true);
  assert.equal(sortPaths([`${ROOT}/.git/HEAD`], ROOT).git, true);
});

test("backslashes and drive-letter case are the same path", () => {
  const sorted = sortPaths([["c:", "repo", "src", "a.js"].join(BACKSLASH)], ROOT);
  assert.equal(sorted.all, false);
  assert.deepEqual(sorted.worktree, ["src/a.js"]);

  const verbatim = sortPaths([`${BACKSLASH}${BACKSLASH}?${BACKSLASH}${["c:", "repo", "src", "b.js"].join(BACKSLASH)}`], ROOT);
  assert.equal(verbatim.all, false);
  assert.deepEqual(verbatim.worktree, ["src/b.js"]);
});

test("a batch only under an ignored top-level folder does not matter, in one check", async () => {
  const { git, calls } = fakeGit(["node_modules/"]);
  const paths = Array.from({ length: 500 }, (_, i) => `${ROOT}/node_modules/pkg/f${i}.js`);
  assert.equal(await batchMatters(git, paths, ROOT), false);
  assert.equal(calls.length, 1);
});

test("an ignored file next to tracked ones is checked by name", async () => {
  const { git } = fakeGit(["src/debug.log"]);
  assert.equal(await batchMatters(git, [`${ROOT}/src/debug.log`], ROOT), false);
  assert.equal(await batchMatters(git, [`${ROOT}/src/debug.log`, `${ROOT}/src/a.js`], ROOT), true);
});

test("many paths left after the top-level check read again without asking", async () => {
  const { git, calls } = fakeGit([]);
  const paths = Array.from({ length: 300 }, (_, i) => `${ROOT}/src/f${i}.js`);
  assert.equal(await batchMatters(git, paths, ROOT), true);
  assert.equal(calls.length, 1);
});

test("an empty batch (a cancelled watch) and a failed check", async () => {
  assert.equal(await batchMatters(fakeGit([]).git, [], ROOT), false);
  const broken = async () => ({ code: 128, stdout: "", stderr: "fatal" });
  assert.equal(await batchMatters(broken, [`${ROOT}/a.js`], ROOT), true);
});

test("a .git change matters without running Git", async () => {
  const { git, calls } = fakeGit([]);
  assert.equal(await batchMatters(git, [`${ROOT}/.git/index`], ROOT), true);
  assert.equal(calls.length, 0);
});
