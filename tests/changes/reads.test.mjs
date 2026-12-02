import test from "node:test";
import assert from "node:assert/strict";
import {
  readRemotes,
  readStatus,
  readFileStatus,
  readBranchAndRepo,
  readCommitted,
  readRemoteHead,
  readBehind,
  readLog,
  readStashes,
  readCommitFiles,
} from "../../mods/awsome-changes/git/reads.js";

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const fail = (stderr = "err") => ({ code: 1, stdout: "", stderr });

function fakeGit(handlers) {
  const calls = [];
  const git = async (args) => {
    calls.push(args);
    for (const [match, reply] of handlers) {
      if (match(args)) return typeof reply === "function" ? reply(args) : reply;
    }
    return fail(`unexpected: ${args.join(" ")}`);
  };
  git.calls = calls;
  return git;
}

test("readRemotes returns remote names on success and empty array on failure", async () => {
  const git = fakeGit([[() => true, ok("origin\nupstream\n")]]);
  assert.deepEqual(await readRemotes(git), ["origin", "upstream"]);

  const broken = fakeGit([[() => true, fail("no repo")]]);
  assert.deepEqual(await readRemotes(broken), []);
});

test("readStatus combines porcelain status, numstats, branch info, and HEAD check", async () => {
  const git = fakeGit([
    [(a) => a[0] === "status", ok("## main...origin/main [ahead 1]\0M  a.js\0?? b.js\0")],
    [(a) => a[0] === "diff" && a[1] === "--cached", ok("2\t1\ta.js\0")],
    [(a) => a[0] === "diff", ok("")],
    [(a) => a[0] === "rev-parse", ok("abc123\n")],
  ]);
  const res = await readStatus(git);
  assert.equal(res.hasHead, true);
  assert.equal(res.branchInfo.branch, "main");
  assert.equal(res.branchInfo.ahead, 1);
  assert.equal(res.files.length, 2);
  assert.equal(res.files[0].add, 2);

  const failing = fakeGit([
    [(a) => a[0] === "status", fail("fatal")],
    [() => true, ok("")],
  ]);
  await assert.rejects(() => readStatus(failing), /fatal/);
});

test("readFileStatus queries numstat only for tracked non-conflict files in matching scope", async () => {
  const stagedGit = fakeGit([
    [(a) => a[1] === "status", ok("M  a.js\0")],
    [(a) => a[1] === "diff" && a.includes("--cached"), ok("5\t2\ta.js\0")],
  ]);
  const staged = await readFileStatus(stagedGit, "a.js", "staged");
  assert.equal(staged.add, 5);
  assert.equal(staged.del, 2);

  const freshGit = fakeGit([[(a) => a[1] === "status", ok("?? new.js\0")]]);
  const fresh = await readFileStatus(freshGit, "new.js", "unstaged");
  assert.equal(fresh.fresh, true);
  assert.equal(freshGit.calls.length, 1);

  const missingGit = fakeGit([[(a) => a[1] === "status", ok("")]]);
  assert.equal(await readFileStatus(missingGit, "none.js", "unstaged"), null);
});

test("readBranchAndRepo returns current branch and parsed GitHub repo", async () => {
  const git = fakeGit([
    [(a) => a[0] === "rev-parse", ok("feat/x\n")],
    [(a) => a[0] === "remote", ok("git@github.com:acme/app.git\n")],
  ]);
  assert.deepEqual(await readBranchAndRepo(git), { branch: "feat/x", repo: "acme/app" });

  const broken = fakeGit([[() => true, fail()]]);
  assert.deepEqual(await readBranchAndRepo(broken), { branch: null, repo: null });
});

test("readCommitted falls back to origin/HEAD, caches by base:head key, and slices files", async () => {
  const git = fakeGit([
    [(a) => a[0] === "rev-parse" && a.includes("@{u}"), fail()],
    [(a) => a[0] === "symbolic-ref", ok("origin/main\n")],
    [(a) => a[0] === "merge-base", ok("base1\n")],
    [(a) => a[0] === "rev-parse" && a[2] === "HEAD", ok("head1\n")],
    [(a) => a[0] === "diff" && a.includes("--numstat"), ok(["1\t0\ta.js", "2\t0\tb.js", ""].join("\0"))],
    [(a) => a[0] === "diff" && a.includes("--name-status"), ok("M\0a.js\0A\0b.js\0")],
    [(a) => a[0] === "rev-list", ok("c1\nc2\n")],
  ]);

  const first = await readCommitted(git, null, 1);
  assert.equal(first.key, "base1:head1");
  assert.equal(first.base, "base1");
  assert.equal(first.ref, "refs/remotes/origin/HEAD");
  assert.equal(first.name, "origin/main");
  assert.equal(first.total, 2);
  assert.equal(first.files.length, 1);
  assert.deepEqual([...first.unpushed], ["c1", "c2"]);

  const cached = await readCommitted(git, first, 1);
  assert.equal(cached, first);
});

test("readRemoteHead and readBehind compute remote HEAD divergence", async () => {
  const git = fakeGit([
    [(a) => a[0] === "symbolic-ref", ok("upstream/main\n")],
    [(a) => a[0] === "merge-base", ok("base0\n")],
    [(a) => a[0] === "rev-list" && a[1] === "--count", ok("3\n")],
    [(a) => a[0] === "rev-list", ok("h1\nh2\n")],
  ]);

  const remoteHead = await readRemoteHead(git, { name: "upstream/feat", ref: "@{u}" });
  assert.deepEqual(remoteHead, {
    name: "upstream/HEAD",
    target: "upstream/main",
    behind: 3,
    ahead: new Set(["h1", "h2"]),
  });

  assert.equal(await readBehind(git, { ref: "@{u}" }), 3);
  assert.equal(await readBehind(git, null), 0);
});

test("readLog forwards count, skip, and revs and throws on error", async () => {
  const record = ["h1", "h1", "A", "a@b", "100", "", "HEAD", "A", "100", "init", ""].join("\0");
  const git = fakeGit([[(a) => a[0] === "log", ok(`${record}\x1e`)]]);
  const commits = await readLog(git, 10, 5, ["main"]);
  assert.equal(commits.length, 1);
  assert.equal(commits[0].subject, "init");
  assert.ok(git.calls[0].includes("-n") && git.calls[0].includes("10"));
  assert.ok(git.calls[0].includes("--skip") && git.calls[0].includes("5"));
  assert.equal(git.calls[0].at(-1), "main");

  const broken = fakeGit([[() => true, fail("bad rev")]]);
  await assert.rejects(() => readLog(broken, 10, 0), /bad rev/);
});

test("readStashes parses stash list and returns empty array on failure", async () => {
  const git = fakeGit([[(a) => a[0] === "stash", ok(["stash@{0}", "wip", "1700", ""].join("\0"))]]);
  const stashes = await readStashes(git);
  assert.equal(stashes.length, 1);
  assert.equal(stashes[0].ref, "stash@{0}");
  assert.equal(stashes[0].message, "wip");
  assert.equal(stashes[0].at, 1700);

  const broken = fakeGit([[() => true, fail()]]);
  assert.deepEqual(await readStashes(broken), []);
});

test("readCommitFiles reads commit or stash files and throws on git failure", async () => {
  const commitGit = fakeGit([
    [(a) => a[0] === "show" && a.includes("--numstat"), ok("4\t1\ta.js\0")],
    [(a) => a[0] === "show" && a.includes("--name-status"), ok("M\0a.js\0")],
  ]);
  const cFiles = await readCommitFiles(commitGit, "abc123");
  assert.equal(cFiles.length, 1);
  assert.equal(cFiles[0].add, 4);

  const stashGit = fakeGit([
    [(a) => a[0] === "stash" && a.includes("--numstat"), ok("1\t0\tb.js\0")],
    [(a) => a[0] === "stash" && a.includes("--name-status"), ok("A\0b.js\0")],
  ]);
  const sFiles = await readCommitFiles(stashGit, null, "stash@{0}");
  assert.equal(sFiles.length, 1);
  assert.equal(sFiles[0].status, "A");

  const broken = fakeGit([[() => true, fail("missing commit")]]);
  await assert.rejects(() => readCommitFiles(broken, "bad"), /missing commit/);
});
