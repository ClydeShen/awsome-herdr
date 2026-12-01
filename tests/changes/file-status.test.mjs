import test from "node:test";
import assert from "node:assert/strict";
import { readFileStatus } from "../../mods/awsome-changes/git/reads.js";
import { commitFiles } from "../../mods/awsome-changes/git/model.js";

// A fake `git` runner: answers each call by what the arguments ask for, and records the calls.
function fakeGit({ status = "", cached = "", unstaged = "", code = 0, stderr = "" }) {
  const calls = [];
  const git = async (args) => {
    calls.push(args);
    if (args.includes("status")) return { code, stdout: status, stderr };
    if (args.includes("--cached")) return { code: 0, stdout: cached, stderr: "" };
    return { code: 0, stdout: unstaged, stderr: "" };
  };
  return { git, calls };
}

test("a staged file: status and its index numstat, and nothing for the worktree", async () => {
  const { git, calls } = fakeGit({ status: "M  a.js\0", cached: "3\t1\ta.js\0" });
  const file = await readFileStatus(git, "a.js", "staged");
  assert.equal(file.staged, true);
  assert.equal(file.unstaged, false);
  assert.deepEqual([file.add, file.del], [3, 1]);
  assert.equal(calls.length, 2);
  assert.ok(calls[1].includes("--cached"));
});

test("a staged file shown as unstaged: one status call, and the file is not unstaged", async () => {
  const { git, calls } = fakeGit({ status: "M  a.js\0", cached: "3\t1\ta.js\0" });
  const file = await readFileStatus(git, "a.js", "unstaged");
  assert.equal(file.unstaged, false);
  assert.equal(calls.length, 1);
});

test("an unstaged file reads the worktree numstat, not the index", async () => {
  const { git, calls } = fakeGit({ status: " M a.js\0", unstaged: "2\t0\ta.js\0" });
  const file = await readFileStatus(git, "a.js", "unstaged");
  assert.equal(file.staged, false);
  assert.equal(file.unstaged, true);
  assert.deepEqual([file.add, file.del], [2, 0]);
  assert.equal(calls.length, 2);
  assert.ok(!calls[1].includes("--cached"));
});

test("a file staged and edited again: each scope counts its own side", async () => {
  const cached = "1\t0\ta.js\0";
  const unstaged = "4\t2\ta.js\0";
  const forStaged = await readFileStatus(fakeGit({ status: "MM a.js\0", cached, unstaged }).git, "a.js", "staged");
  assert.equal(forStaged.staged, true);
  assert.equal(forStaged.unstaged, true);
  assert.deepEqual([forStaged.add, forStaged.del], [1, 0]);

  const forUnstaged = await readFileStatus(fakeGit({ status: "MM a.js\0", cached, unstaged }).git, "a.js", "unstaged");
  assert.deepEqual([forUnstaged.add, forUnstaged.del], [4, 2]);
});

test("an untracked file: one status call, unstaged, nothing to count", async () => {
  const { git, calls } = fakeGit({ status: "?? new.txt\0" });
  const file = await readFileStatus(git, "new.txt", "unstaged");
  assert.equal(file.fresh, true);
  assert.equal(file.staged, false);
  assert.equal(file.unstaged, true);
  assert.equal(calls.length, 1);
});

test("a conflicted file: one status call, marked as a conflict, not staged", async () => {
  const { git, calls } = fakeGit({ status: "UU a.js\0" });
  const file = await readFileStatus(git, "a.js", "conflict");
  assert.equal(file.conflict, true);
  assert.equal(file.conflictKind, "both edited");
  assert.equal(file.staged, false);
  assert.equal(file.unstaged, true);
  assert.equal(calls.length, 1);
});

test("a file with no changes: null, and only the status call", async () => {
  const { git, calls } = fakeGit({ status: "" });
  assert.equal(await readFileStatus(git, "a.js", "staged"), null);
  assert.equal(calls.length, 1);
});

test("the path is literal and last, so names with brackets are not patterns", async () => {
  const { git, calls } = fakeGit({ status: "?? [a].txt\0" });
  await readFileStatus(git, "[a].txt", "unstaged");
  assert.deepEqual(calls[0].slice(0, 2), ["--literal-pathspecs", "status"]);
  assert.equal(calls[0].at(-1), "[a].txt");
});

test("a failed status read throws its message", async () => {
  const { git } = fakeGit({ code: 128, stderr: "fatal: boom" });
  await assert.rejects(readFileStatus(git, "a.js", "staged"), /fatal: boom/);
});

test("commitFiles ignores trailing CRLF emitted by git stash show -z", () => {
  const files = commitFiles("2\t0\tstash-demo.txt\0\r\n", "A\0stash-demo.txt\0\r\n");
  assert.deepEqual(files, [{ path: "stash-demo.txt", add: 2, del: 0, binary: false, status: "A", from: null }]);
});
