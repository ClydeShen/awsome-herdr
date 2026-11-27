import test from "node:test";
import assert from "node:assert/strict";
import { emptyGit, parseBranch, parseStatus, parseNumstat } from "../../mods/awsome-filetree/gitread.js";
import { gitBucket } from "../../mods/awsome-filetree/git-status.js";

test("parseStatus reads branch, files, untracked, ignored, folder status and counts", () => {
  const git = emptyGit();
  git.prefix = "";
  const stdout = [
    "## main...origin/main [ahead 2, behind 1]",
    " M src/a.js",
    "?? newdir/",
    "?? top.txt",
    "!! node_modules/",
    "A  src/new.js",
    " D gone.txt",
  ].join("\0") + "\0";
  parseStatus(stdout, git);

  assert.deepEqual(git.branch, { head: "main", upstream: "origin/main", ahead: 2, behind: 1 });
  assert.equal(git.files.get("src/a.js"), gitBucket("M"));
  assert.equal(git.files.get("src/a.js"), 1);
  assert.equal(git.files.get("src/new.js"), 0);
  assert.equal(git.files.get("gone.txt"), 2);
  assert.equal(git.files.get("top.txt"), 0);
  assert.ok(git.untracked.has("newdir"));
  assert.ok(git.ignored.has("node_modules"));
  assert.equal(git.status.get("src"), "M");
  // Hand count: "" holds newdir, top.txt, src/new.js (new = 3), src/a.js (modified = 1), gone.txt (deleted = 1).
  // The ignored entry is not counted. "src" holds src/a.js (modified) and src/new.js (new).
  assert.deepEqual(git.counts.get(""), [3, 1, 1]);
  assert.deepEqual(git.counts.get("src"), [1, 1, 0]);
});

test("parseBranch", () => {
  assert.deepEqual(parseBranch("## HEAD (no branch)"), { head: "detached", upstream: "", ahead: 0, behind: 0 });
  assert.equal(parseBranch("## main").head, "main");
  assert.equal(parseBranch("## main").upstream, "");
  assert.equal(parseBranch("## main").ahead, 0);
  assert.equal(parseBranch("## No commits yet on main").head, "main");
});

test("parseNumstat counts lines per file and folder, binary as 0", () => {
  const git = emptyGit();
  git.prefix = "";
  parseNumstat(["3\t1\tsrc/a.js", "-\t-\tbin.png"].join("\0"), git);
  assert.deepEqual(git.diff.get("src/a.js"), [3, 1]);
  assert.deepEqual(git.diff.get("src"), [3, 1]);
  assert.deepEqual(git.diff.get(""), [3, 1]);
  assert.deepEqual(git.diff.get("bin.png"), [0, 0]);
});

test("parseNumstat skips records outside the prefix and strips it from the rest", () => {
  const git = emptyGit();
  git.prefix = "app/";
  parseNumstat(["2\t0\tapp/x.js", "1\t1\tother/y.js"].join("\0"), git);
  assert.deepEqual(git.diff.get("x.js"), [2, 0]);
  assert.equal(git.diff.has("y.js"), false);
  assert.equal(git.diff.has("other/y.js"), false);
});
