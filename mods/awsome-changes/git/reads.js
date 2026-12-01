// Reading from Git, with no view state: each function takes a `git(args)` runner
// and returns plain data. Nothing here fetches, so it all reads the last fetch.
import { changedFiles, parseLog, commitFiles, githubRepo } from "./model.js";
import { parseBranchLine, parseStashList, STASH_FORMAT } from "./ops.js";

const NO_HELPERS = ["--no-renames", "--no-ext-diff", "--no-textconv"];
// The committer (%cn, %ct) is shown when it isn't the author, as after a rebase (§4.5b B1).
const LOG_FORMAT = "--format=%H%x00%h%x00%an%x00%ae%x00%at%x00%P%x00%D%x00%cn%x00%ct%x00%s%x00%b%x1e";

const lines = (text) => text.split("\n").filter(Boolean);

// The names of the repository's remotes, e.g. ["origin"].
export async function readRemotes(git) {
  const result = await git(["remote"]);
  return result.code === 0 ? lines(result.stdout) : [];
}

// `--branch` adds a first record with the branch, its upstream and how far apart they are
// (§4.11), so the sync counts cost no extra process.
export async function readStatus(git) {
  const [status, staged, unstaged, head] = await Promise.all([
    git(["status", "--porcelain=v1", "-z", "--branch", "--no-renames", "--untracked-files=all"]),
    git(["diff", "--cached", "--numstat", "-z", ...NO_HELPERS]),
    git(["diff", "--numstat", "-z", ...NO_HELPERS]),
    git(["rev-parse", "--verify", "HEAD"]),
  ]);
  if (status.code !== 0) throw Error(status.stderr || "Cannot read changes");
  if (staged.code !== 0) throw Error(staged.stderr || "Cannot read change statistics");
  if (unstaged.code !== 0) throw Error(unstaged.stderr || "Cannot read change statistics");
  const records = status.stdout.split("\0");
  const branchInfo = parseBranchLine(records[0] ?? "");
  const entries = branchInfo ? records.slice(1).join("\0") : status.stdout;

  return {
    files: changedFiles(entries, [staged.stdout, unstaged.stdout]),
    hasHead: head.code === 0,
    branchInfo,
  };
}

// One file's status, for a diff copy (which shows one file, not the repository). Its line counts
// come only from the side the diff shows: scope "staged" reads the index, "unstaged" the worktree.
// Untracked and conflicted files have nothing to count, so they cost one process. Returns null
// when the file has no changes.
export async function readFileStatus(git, path, scope) {
  const status = await git(["--literal-pathspecs", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--", path]);
  if (status.code !== 0) throw Error(status.stderr || "Cannot read changes");

  const [found] = changedFiles(status.stdout, []);
  const sideStaged = scope === "staged";
  const wanted = found && !found.fresh && !found.conflict && (sideStaged ? found.staged : found.unstaged);
  let numstats = [];
  if (wanted) {
    const side = sideStaged ? ["--cached"] : [];
    const stats = await git(["--literal-pathspecs", "diff", ...side, "--numstat", "-z", ...NO_HELPERS, "--", path]);
    if (stats.code !== 0) throw Error(stats.stderr || "Cannot read change statistics");
    numstats = sideStaged ? [stats.stdout, ""] : ["", stats.stdout];
  }
  return changedFiles(status.stdout, numstats)[0] ?? null;
}

// The current branch, and "owner/repo" when origin is on GitHub.
export async function readBranchAndRepo(git) {
  // shortcut: only GitHub remotes get a commit link, upgrade when another host is needed.
  const [branch, origin] = await Promise.all([git(["rev-parse", "--abbrev-ref", "HEAD"]), git(["remote", "get-url", "origin"])]);
  return {
    branch: branch.code === 0 ? branch.stdout.trim() : null,
    repo: origin.code === 0 ? githubRepo(origin.stdout) : null,
  };
}

// What to compare HEAD with: its upstream, or on a branch never pushed, the
// remote's default branch. Null with neither.
// shortcut: a branch pushed without an upstream compares with the default branch, upgrade by also trying <remote>/<branch>.
async function comparisonRef(git) {
  const upstream = await git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  if (upstream.code === 0) return { ref: "@{u}", name: upstream.stdout.trim() };

  const ref = "refs/remotes/origin/HEAD";
  const defaultBranch = await git(["symbolic-ref", "--short", ref]);
  if (defaultBranch.code === 0 && defaultBranch.stdout.trim()) {
    return { ref, name: defaultBranch.stdout.trim() };
  }
  return null;
}

// The files and commits HEAD has over that ref. `previous` is the last result:
// this runs with every status poll, and only a new commit or fetch can change it.
export async function readCommitted(git, previous, fileLimit) {
  try {
    const against = await comparisonRef(git);
    if (!against) return null;

    const [base, head] = await Promise.all([git(["merge-base", "HEAD", against.ref]), git(["rev-parse", "--verify", "HEAD"])]);
    if (base.code !== 0 || head.code !== 0) return null;
    const from = base.stdout.trim();
    const key = `${from}:${head.stdout.trim()}`;
    if (previous?.key === key) return previous;

    const [numstat, names, commits] = await Promise.all([
      git(["diff", ...NO_HELPERS, "--numstat", "-z", from, "HEAD"]),
      git(["diff", ...NO_HELPERS, "--name-status", "-z", from, "HEAD"]),
      git(["rev-list", `${from}..HEAD`]),
    ]);
    if (numstat.code !== 0 || names.code !== 0 || commits.code !== 0) return null;

    const files = commitFiles(numstat.stdout, names.stdout);
    return {
      key,
      base: from,
      ref: against.ref,
      name: against.name,
      total: files.length,
      files: files.slice(0, fileLimit),
      unpushed: new Set(lines(commits.stdout)),
    };
  } catch {
    return null;
  }
}

// The remote's default branch: its name, how far behind it we are, and which
// commits it lacks. Null when the clone never recorded one.
export async function readRemoteHead(git, committed) {
  const remote = committed?.name.split("/")[0] ?? "origin";
  const ref = `refs/remotes/${remote}/HEAD`;
  const target = await git(["symbolic-ref", "--short", ref]);
  if (target.code !== 0 || !target.stdout.trim()) return null;

  const base = await git(["merge-base", "HEAD", ref]);
  if (base.code !== 0) return null;
  const [behind, ahead] = await Promise.all([git(["rev-list", "--count", `HEAD..${ref}`]), git(["rev-list", `${base.stdout.trim()}..HEAD`])]);
  if (behind.code !== 0 || ahead.code !== 0) return null;

  return {
    name: `${remote}/HEAD`,
    target: target.stdout.trim(),
    behind: Number(behind.stdout) || 0,
    ahead: new Set(lines(ahead.stdout)),
  };
}

// How many commits the compared ref has that HEAD lacks.
export async function readBehind(git, committed) {
  if (!committed) return 0;
  const behind = await git(["rev-list", "--count", `HEAD..${committed.ref}`]);
  return behind.code === 0 ? Number(behind.stdout) || 0 : 0;
}

// revs: what to walk, HEAD by default; the graph adds the upstream or every branch.
// --date-order keeps every child before its parents, which the lane layout needs.
export async function readLog(git, count, skip, revs = []) {
  const log = await git(["log", "--no-color", "--date-order", "--decorate=full", LOG_FORMAT, "-n", String(count), "--skip", String(skip), ...revs]);
  if (log.code !== 0) throw Error(log.stderr || "Cannot read history");
  return parseLog(log.stdout);
}

export async function readStashes(git) {
  const out = await git(["stash", "list", "-z", `--format=${STASH_FORMAT}`]);
  return out.code === 0 ? parseStashList(out.stdout) : [];
}

export async function readCommitFiles(git, hash, stashRef = null) {
  // Together, --numstat and --name-status print only the last, so ask twice.
  const show = (flag) =>
    stashRef
      ? git(["stash", "show", "--include-untracked", "-M", "--no-ext-diff", "--no-textconv", flag, "-z", stashRef])
      : git(["show", "--diff-merges=first-parent", "--format=", "-M", "--no-ext-diff", "--no-textconv", flag, "-z", hash]);
  const numstat = await show("--numstat");
  const names = await show("--name-status");
  if (numstat.code !== 0 || names.code !== 0) {
    throw Error(numstat.stderr || names.stderr || "Cannot read commit");
  }
  return commitFiles(numstat.stdout, names.stdout);
}
