import test from "node:test";
import assert from "node:assert/strict";
import { keepSnapshot, pruneSnapshots, KEPT_SNAPSHOTS } from "../../mods/awsome-changes/git/snapshots.js";

// A fake `git` runner holding the snapshot refs, newest first by name.
function fakeGit(refs, { stash = "abc123\n", code = 0 } = {}) {
  const calls = [];
  const git = async (args) => {
    calls.push(args);
    if (args[0] === "stash") return { code, stdout: stash, stderr: code ? "boom" : "" };
    if (args[0] === "update-ref" && args[1] === "-d") refs.splice(refs.indexOf(args[2]), 1);
    else if (args[0] === "update-ref") refs.push(args[1]);
    if (args[0] === "for-each-ref") return { code: 0, stdout: [...refs].sort().reverse().join("\n") + "\n", stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
  return { git, calls };
}

const ref = (n) => `refs/awsome-changes/discard/${1700000000000 + n}`;

test("pruning keeps the newest snapshots and deletes the rest", async () => {
  const refs = Array.from({ length: KEPT_SNAPSHOTS + 3 }, (_, i) => ref(i));
  const { git } = fakeGit(refs);
  await pruneSnapshots(git);
  assert.equal(refs.length, KEPT_SNAPSHOTS);
  assert.ok(!refs.includes(ref(0)) && !refs.includes(ref(2)));
  assert.ok(refs.includes(ref(3)) && refs.includes(ref(KEPT_SNAPSHOTS + 2)));
});

test("pruning under the limit deletes nothing", async () => {
  const refs = [ref(1), ref(2)];
  const { git, calls } = fakeGit(refs);
  await pruneSnapshots(git);
  assert.equal(refs.length, 2);
  assert.ok(!calls.some((args) => args[1] === "-d"));
});

test("keeping a snapshot adds a ref, then prunes", async () => {
  const refs = Array.from({ length: KEPT_SNAPSHOTS }, (_, i) => ref(i));
  const { git } = fakeGit(refs);
  await keepSnapshot(git, 1800000000000);
  assert.equal(refs.length, KEPT_SNAPSHOTS);
  assert.ok(refs.includes("refs/awsome-changes/discard/1800000000000"));
  assert.ok(!refs.includes(ref(0)));
});

test("a clean worktree keeps no ref", async () => {
  const refs = [];
  const { git } = fakeGit(refs, { stash: "" });
  await keepSnapshot(git);
  assert.equal(refs.length, 0);
});

test("a failed stash throws, so nothing is discarded", async () => {
  const { git } = fakeGit([], { code: 1 });
  await assert.rejects(keepSnapshot(git), /boom/);
});
