import test from "node:test";
import assert from "node:assert/strict";
import {
  changedFiles,
  fileTree,
  diffRows,
  splitDiffRows,
  conflictRows,
  parseLog,
  parseRefs,
  layoutLanes,
  commitFiles,
  githubRepo,
  orderSpacesAfter,
} from "../../mods/awsome-changes/git/model.js";

test("changedFiles parses statuses, conflicts, untracked files, and combined numstats sorted by path", () => {
  const status = ["?? z-new.txt", "MM src/b.js", "A  src/a.js", "UU src/conflict.js", " M bin.png", ""].join("\0");
  const staged = ["3\t1\tsrc/a.js", "2\t0\tsrc/b.js", ""].join("\0");
  const unstaged = ["4\t5\tsrc/b.js", "-\t-\tbin.png", ""].join("\0");

  const files = changedFiles(status, [staged, unstaged]);
  assert.deepEqual(
    files.map((f) => f.path),
    ["bin.png", "src/a.js", "src/b.js", "src/conflict.js", "z-new.txt"],
  );

  const bin = files[0];
  assert.equal(bin.binary, true);
  assert.equal(bin.staged, false);
  assert.equal(bin.unstaged, true);

  const a = files[1];
  assert.equal(a.staged, true);
  assert.equal(a.unstaged, false);
  assert.equal(a.add, 3);
  assert.equal(a.del, 1);

  const b = files[2];
  assert.equal(b.staged, true);
  assert.equal(b.unstaged, true);
  assert.equal(b.add, 6);
  assert.equal(b.del, 5);

  const conflict = files[3];
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.conflictCode, "UU");
  assert.equal(conflict.conflictKind, "both edited");
  assert.equal(conflict.stagedStatus, "U");
  assert.equal(conflict.unstagedStatus, "U");

  const fresh = files[4];
  assert.equal(fresh.fresh, true);
  assert.equal(fresh.staged, false);
  assert.equal(fresh.unstaged, true);
  assert.equal(fresh.unstagedStatus, "A");
});

test("fileTree compacts single-child folders, respects collapsed state, and computes folder status", () => {
  const files = [
    { path: "README.md", status: "M" },
    { path: "src/app/index.js", status: "A" },
    { path: "src/app/util.js", status: "D" },
    { path: "tests/unit/a.test.js", status: "M" },
  ];

  const expanded = fileTree(files);
  assert.deepEqual(
    expanded.map((r) => (r.kind === "folder" ? `dir:${r.name}@${r.depth}` : `file:${r.file.path}@${r.depth}`)),
    ["dir:src/app@0", "file:src/app/index.js@1", "file:src/app/util.js@1", "dir:tests/unit@0", "file:tests/unit/a.test.js@1", "file:README.md@0"],
  );
  assert.equal(expanded[0].path, "src/app");
  assert.deepEqual(expanded[0].counts, { A: 1, D: 1 });
  assert.equal(expanded[0].status, "D");

  const collapsed = fileTree(files, new Set(["src/app"]));
  assert.deepEqual(
    collapsed.map((r) => (r.kind === "folder" ? `dir:${r.name}@${r.depth}` : `file:${r.file.path}@${r.depth}`)),
    ["dir:src/app@0", "dir:tests/unit@0", "file:tests/unit/a.test.js@1", "file:README.md@0"],
  );
  assert.deepEqual(collapsed[0].counts, { A: 1, D: 1 });

  const custom = fileTree([{ path: "a/b.js", status: "M", stagedStatus: "A" }], new Set(), (f) => f.stagedStatus);
  assert.equal(custom[0].status, "A");
});

test("diffRows tracks line numbers across hunks and expands tabs", () => {
  const rows = diffRows(["@@ -10,3 +20,3 @@", "-\told", "+\tnew", " ctx", "\\ No newline at end of file"]);
  assert.deepEqual(rows, [
    { kind: "@", text: "@@ -10,3 +20,3 @@" },
    { kind: "-", old: 10, text: "    old" },
    { kind: "+", next: 20, text: "    new" },
    { kind: " ", old: 11, next: 21, text: "ctx" },
    { kind: "", text: "\\ No newline at end of file" },
  ]);
});

test("splitDiffRows pairs adjacent removals and additions with asymmetric padding", () => {
  const rows = diffRows(["@@ -1,4 +1,2 @@", " a", "-b", "-c", "+d", "+e", "+f", " g"]);
  const paired = splitDiffRows(rows);
  assert.equal(paired[0].kind, "@");
  assert.deepEqual(paired[1], { kind: "pair", left: rows[1], right: rows[1] });
  assert.deepEqual(paired[2], { kind: "pair", left: rows[2], right: rows[4] });
  assert.deepEqual(paired[3], { kind: "pair", left: rows[3], right: rows[5] });
  assert.deepEqual(paired[4], { kind: "pair", left: null, right: rows[6] });
  assert.deepEqual(paired[5], { kind: "pair", left: rows[7], right: rows[7] });
});

test("conflictRows returns null without conflicts and builds inline and split rows for 2-way and 3-way blocks", () => {
  assert.equal(conflictRows("plain\ntext\n"), null);

  const text = ["line 1", "line 2", "<<<<<<< HEAD", "yours", "||||||| base", "original", "=======", "theirs 1", "theirs 2", ">>>>>>> branch", "after"].join(
    "\n",
  );

  const result = conflictRows(text);
  assert.equal(result.count, 1);
  assert.equal(result.inline[0].kind, "@");
  assert.ok(result.inline.some((r) => r.kind === "yours" && r.text === "yours"));
  assert.ok(result.inline.some((r) => r.kind === "base" && r.text === "original"));
  assert.ok(result.inline.some((r) => r.kind === "incoming" && r.text === "theirs 2"));

  const splitPairs = result.split.filter((r) => r.kind === "pair");
  assert.ok(splitPairs.some((p) => p.left?.kind === "yours" && p.right?.kind === "incoming"));
  assert.ok(splitPairs.some((p) => p.left === null && p.right?.kind === "incoming" && p.right.text === "theirs 2"));
});

test("parseRefs classifies and orders HEAD, current branch, branches, remotes, and tags", () => {
  const refs = parseRefs("tag: refs/tags/v1.0, refs/remotes/origin/HEAD, refs/remotes/origin/main, refs/heads/dev, HEAD -> refs/heads/main");
  assert.deepEqual(refs, [
    { kind: "current", name: "main" },
    { kind: "branch", name: "dev" },
    { kind: "remote", name: "origin/main" },
    { kind: "tag", name: "v1.0" },
  ]);
  assert.deepEqual(parseRefs("HEAD"), [{ kind: "head", name: "HEAD" }]);
});

test("parseLog parses git log records with parents, refs, timestamps, and trimmed body", () => {
  const record = [
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "aaaaaaa",
    "Alice",
    "alice@example.com",
    "1700000000",
    "bbbbbbb ccccccc",
    "HEAD -> refs/heads/main",
    "Alice",
    "1700000100",
    "feat: add thing",
    "  body line  \n",
  ].join("\0");
  const parsed = parseLog(`\n${record}\x1e`);
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0], {
    hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    short: "aaaaaaa",
    author: "Alice",
    email: "alice@example.com",
    at: 1700000000,
    committer: "Alice",
    committedAt: 1700000100,
    parents: ["bbbbbbb", "ccccccc"],
    refs: [{ kind: "current", name: "main" }],
    subject: "feat: add thing",
    body: "body line",
  });
});

test("layoutLanes handles linear, branching, and merge commits", () => {
  const linear = layoutLanes([
    { hash: "c2", parents: ["c1"] },
    { hash: "c1", parents: [] },
  ]);
  assert.equal(linear.width, 1);
  assert.deepEqual(
    linear.rows.map((r) => r.lane),
    [0, 0],
  );

  const mergeAndBranch = layoutLanes([
    { hash: "m", parents: ["a", "b"] },
    { hash: "b", parents: ["root"] },
    { hash: "a", parents: ["root"] },
    { hash: "root", parents: [] },
  ]);
  assert.equal(mergeAndBranch.width, 2);
  assert.deepEqual(
    mergeAndBranch.rows.map((r) => r.lane),
    [0, 1, 0, 0],
  );
  assert.ok(mergeAndBranch.rows[0].segments.some(([, , toLane]) => toLane === 1));
});

test("commitFiles pairs numstat and name-status including renames and binaries", () => {
  const numstat = ["10\t2\tsrc/a.js", "0\t0\t", "old.js", "new.js", "-\t-\tlogo.png", ""].join("\0");
  const nameStatus = ["M", "src/a.js", "R100", "old.js", "new.js", "A", "logo.png", ""].join("\0");
  assert.deepEqual(commitFiles(numstat, nameStatus), [
    { path: "src/a.js", add: 10, del: 2, binary: false, status: "M", from: null },
    { path: "new.js", add: 0, del: 0, binary: false, status: "R", from: "old.js" },
    { path: "logo.png", add: 0, del: 0, binary: true, status: "A", from: null },
  ]);
});

test("githubRepo extracts owner/repo from SSH and HTTPS remotes", () => {
  assert.equal(githubRepo("git@github.com:org/repo.git"), "org/repo");
  assert.equal(githubRepo("ssh://git@github.com:22/org/repo.git"), "org/repo");
  assert.equal(githubRepo("https://github.com/org/repo.git"), "org/repo");
  assert.equal(githubRepo("https://token@github.com/org/repo/"), "org/repo");
  assert.equal(githubRepo("https://gitlab.com/org/repo.git"), null);
  assert.equal(githubRepo(""), null);
});

test("orderSpacesAfter rotates after active space and deduplicates by machine and folder", () => {
  const spaces = [
    { id: "s1", machine: null, folder: "/a" },
    { id: "s2", machine: null, folder: "/b" },
    { id: "s3", machine: null, folder: "/a" },
    { id: "s4", machine: "m1", folder: "/b" },
    { id: "s5", machine: null, folder: "" },
  ];
  assert.deepEqual(
    orderSpacesAfter(spaces, "s2").map((s) => s.id),
    ["s3", "s4"],
  );
  assert.deepEqual(
    orderSpacesAfter(spaces, "missing").map((s) => s.id),
    ["s1", "s2", "s4"],
  );
});
