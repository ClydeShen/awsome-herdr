import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: "worktrees-test:herdr", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "worktrees-test:herdr") {
      return {
        format: "module",
        source: [
          'export const exec = async () => ({ code: 0, stdout: "", stderr: "" });',
          'export const appHome = () => "/tmp/.config/herdr-app";',
          'export const home = () => "/home/example";',
          "export const readTextFile = async () => null;",
        ].join("\n"),
        shortCircuit: true,
      };
    }
    return next(url, context);
  },
});

const {
  branchSlug,
  findCleanableMergedWorktrees,
  findCurrentWorktree,
  findSpaceForWorktree,
  formatRelativeAge,
  formatSyncDelta,
  formatWorktreesChip,
  normalizeWorktreePath,
  parseMergedBranches,
  parseRefDates,
  parseStatusV2,
  parseWorktreeList,
  pathInside,
  pathsEqual,
  shortenHomePath,
  sortWorktreesByAttention,
  worktreeRole,
  worktreeRowTitle,
} = await import("../../mods/awsome-statusline/widgets/worktrees-git.js");

test("normalizeWorktreePath strips Windows verbatim prefix, backslashes, and trailing slashes", () => {
  assert.equal(normalizeWorktreePath("\\\\?\\c:\\work\\demo\\"), "c:/work/demo");
  assert.equal(normalizeWorktreePath("C:\\work\\home\\\\project///"), "C:/work/home/project");
  assert.equal(normalizeWorktreePath("C:\\"), "C:/");
  assert.equal(normalizeWorktreePath("/home/example/repo/"), "/home/example/repo");
  assert.equal(normalizeWorktreePath("/"), "/");
  assert.equal(pathsEqual("\\\\?\\c:\\work\\Demo", "C:/work/demo/"), true);
  assert.equal(pathInside("C:/work/Demo/src/app.js", "c:\\work\\demo"), true);
  assert.equal(pathInside("C:/work/Demo2", "C:/work/Demo"), false);
});

test("shortenHomePath replaces home prefix across slash styles and casing", () => {
  assert.equal(shortenHomePath("C:/work/home/.herdr/worktrees/app/feat", "C:\\work\\home\\"), "~/.herdr/worktrees/app/feat");
  assert.equal(shortenHomePath("c:\\work\\home", "C:/work/home"), "~");
  assert.equal(shortenHomePath("/opt/repo", "/home/example"), "/opt/repo");
});

test("branchSlug normalizes branch names and hashes symbol-only inputs", () => {
  assert.equal(branchSlug("feat/auth-flow"), "feat-auth-flow");
  assert.equal(branchSlug("  fix/issue#42  "), "fix-issue-42");
  assert.match(branchSlug("///"), /^branch-[0-9a-f]{8}$/);
});

test("parseWorktreeList parses main, linked, detached, locked, bare, and prunable entries", () => {
  const refs = parseRefDates(["main\t1700000100", "feat/ui\t1700000500", "fix/old\t1700000200"].join("\n"));
  const porcelain = [
    "worktree X:/work/demo",
    "HEAD 1111111111111111111111111111111111111111",
    "branch refs/heads/main",
    "",
    "worktree X:/work/home/.herdr/worktrees/demo/fix-old",
    "HEAD 2222222222222222222222222222222222222222",
    "branch refs/heads/fix/old",
    "locked busy on ci",
    "",
    "worktree X:/work/home/.herdr/worktrees/demo/feat-ui",
    "HEAD 3333333333333333333333333333333333333333",
    "branch refs/heads/feat/ui",
    "",
    "worktree X:/work/home/.herdr/worktrees/demo/detached",
    "HEAD 4444444444444444444444444444444444444444",
    "detached",
    "",
    "worktree X:/work/home/.herdr/worktrees/demo/gone",
    "HEAD 5555555555555555555555555555555555555555",
    "branch refs/heads/old",
    "prunable gitdir file points to non-existent location",
  ].join("\n");

  const { active, prunable } = parseWorktreeList(porcelain, refs);
  assert.deepEqual(
    active.map((w) => [w.branch, w.main, w.locked, w.lockReason, w.detached]),
    [
      ["main", true, false, "", false],
      ["feat/ui", false, false, "", false],
      ["fix/old", false, true, "busy on ci", false],
      [null, false, false, "", true],
    ],
  );
  assert.equal(active[3].shortHead, "4444444");
  assert.equal(prunable.length, 1);
  assert.equal(prunable[0].path, "X:/work/home/.herdr/worktrees/demo/gone");
});

test("findCurrentWorktree and findSpaceForWorktree prefer deepest nested checkout", () => {
  const active = [
    { path: "/repo", main: true, branch: "main" },
    { path: "/repo/.worktrees/feat", main: false, branch: "feat" },
  ];
  assert.equal(findCurrentWorktree("/repo/.worktrees/feat/src", active)?.branch, "feat");
  assert.equal(findCurrentWorktree("/repo/docs", active)?.branch, "main");

  const spaceList = [
    { id: "s1", folder: "/repo", machine: null, tabs: [{ id: "t1" }] },
    { id: "s2", folder: "/repo/.worktrees/feat", machine: null, tabs: [{ id: "t2" }] },
  ];
  const paneList = [
    { tab: "t1", cwd: "/repo/src" },
    { tab: "t2", cwd: "/repo/.worktrees/feat/pkg" },
  ];
  assert.equal(findSpaceForWorktree("/repo", active, null, spaceList, paneList)?.id, "s1");
  assert.equal(findSpaceForWorktree("/repo/.worktrees/feat", active, null, spaceList, paneList)?.id, "s2");
});

test("formatWorktreesChip adapts across non-repo, single, multi, linked, and stale states", () => {
  const repo = { name: "demo", main: "/repo", top: "/repo", linked: false };
  const main = { path: "/repo", main: true, branch: "main" };
  const linked = { path: "/wt/feat", main: false, branch: "feat" };

  assert.equal(formatWorktreesChip({ repo: null, active: [], prunable: [], currentPath: "/tmp" }), null);

  const single = formatWorktreesChip({ repo, active: [main], prunable: [], currentPath: "/repo" });
  assert.equal(single.text, "Worktrees");
  assert.equal(single.active, false);

  const multi = formatWorktreesChip({ repo, active: [main, linked], prunable: [], currentPath: "/repo" });
  assert.equal(multi.text, "2 worktrees");
  assert.equal(multi.active, true);

  const inLinked = formatWorktreesChip({ repo, active: [main, linked], prunable: [], currentPath: "/wt/feat/src" });
  assert.equal(inLinked.text, "Worktree · 2");
  assert.equal(inLinked.active, true);

  const stale = formatWorktreesChip({ repo, active: [main], prunable: [{ path: "/wt/old" }], currentPath: "/repo" });
  assert.equal(stale.text, "1 stale");
  assert.equal(stale.tone, "ansi3");
});

test("formatRelativeAge formats compact relative units", () => {
  const now = 1_700_000_000_000;
  assert.equal(formatRelativeAge(0, now), "");
  assert.equal(formatRelativeAge(now / 1000 - 300, now), "5m");
  assert.equal(formatRelativeAge(now / 1000 - 7200, now), "2h");
  assert.equal(formatRelativeAge(now / 1000 - 86400 * 4, now), "4d");
});

test("parseStatusV2 extracts dirty file count and upstream ahead/behind counts", () => {
  const sample = [
    "# branch.oid 1234567890abcdef",
    "# branch.head feat/auth",
    "# branch.upstream origin/feat/auth",
    "# branch.ab +3 -1",
    "1 .M N... 100644 100644 100644 aaa bbb src/a.js",
    "? untracked.txt",
    "u UU N... 100644 100644 100644 100644 aaa bbb ccc src/conflict.js",
  ].join("\n");
  assert.deepEqual(parseStatusV2(sample), { dirty: 3, ahead: 3, behind: 1 });
  assert.deepEqual(parseStatusV2("# branch.head main\n# branch.ab +0 -0\n"), { dirty: 0, ahead: 0, behind: 0 });
});

test("parseMergedBranches, worktreeRole, worktreeRowTitle, and formatSyncDelta keep row copy minimal", () => {
  const merged = parseMergedBranches("main\nfeat/done\n  fix/clean  \n");
  assert.equal(merged.has("feat/done"), true);
  assert.equal(merged.has("fix/clean"), true);

  assert.equal(worktreeRowTitle({ branch: "feat/ui", path: "/wt/feat-ui", shortHead: "abc1234" }), "feat/ui");
  assert.equal(worktreeRowTitle({ branch: null, path: "/wt/exp", shortHead: "abc1234" }), "exp · abc1234");

  assert.deepEqual(worktreeRole({ main: true, locked: false, merged: false, dirty: 0 }, true, null), { text: "Current", tone: "accent" });
  assert.deepEqual(worktreeRole({ main: false, locked: true, merged: true, dirty: 0 }, false, null), { text: "Locked", tone: "ansi3" });
  assert.deepEqual(worktreeRole({ main: false, locked: false, merged: true, dirty: 0 }, false, null), { text: "Merged", tone: "done" });
  assert.deepEqual(worktreeRole({ main: false, locked: false, merged: true, dirty: 2 }, false, { id: "s2" }), { text: "Open", tone: "muted" });
  assert.equal(worktreeRole({ main: false, locked: false, merged: false, dirty: 0 }, false, null), null);

  assert.equal(formatSyncDelta(2, 1), "↑2 ↓1");
  assert.equal(formatSyncDelta(3, 0), "↑3");
  assert.equal(formatSyncDelta(0, 0), "");
});

test("sortWorktreesByAttention prioritizes blocked, done, working, main, then recency", () => {
  const list = [
    { path: "/wt/idle", main: false, at: 500 },
    { path: "/wt/main", main: true, at: 100 },
    { path: "/wt/working", main: false, at: 200 },
    { path: "/wt/done", main: false, at: 150 },
    { path: "/wt/blocked", main: false, at: 50 },
  ];
  const spaceByPath = new Map([
    ["/wt/working", { id: "s1", status: "working" }],
    ["/wt/done", { id: "s2", status: "done" }],
    ["/wt/blocked", { id: "s3", status: "blocked" }],
  ]);
  const sorted = sortWorktreesByAttention(list, spaceByPath);
  assert.deepEqual(
    sorted.map((w) => w.path),
    ["/wt/blocked", "/wt/done", "/wt/working", "/wt/main", "/wt/idle"],
  );
});

test("findCleanableMergedWorktrees selects only clean, unlocked, non-current, linked merged worktrees", () => {
  const list = [
    { path: "/wt/main", main: true, locked: false, merged: true, dirty: 0 },
    { path: "/wt/current", main: false, locked: false, merged: true, dirty: 0 },
    { path: "/wt/clean-merged", main: false, locked: false, merged: true, dirty: 0 },
    { path: "/wt/dirty-merged", main: false, locked: false, merged: true, dirty: 2 },
    { path: "/wt/locked-merged", main: false, locked: true, merged: true, dirty: 0 },
    { path: "/wt/unmerged", main: false, locked: false, merged: false, dirty: 0 },
    { path: "/wt/unknown-dirty", main: false, locked: false, merged: true, dirty: null },
  ];
  const cleanable = findCleanableMergedWorktrees(list, "/wt/current");
  assert.deepEqual(
    cleanable.map((w) => w.path),
    ["/wt/clean-merged"],
  );
});
