// Which watched paths can change what the panel shows. Herdr skips Git-ignored folders only on
// Linux (herdr.d.ts watchFolder), so on macOS and Windows a build or install writing into an
// ignored folder would otherwise re-read the repository with every batch.
const SLASH = new RegExp(`[${String.fromCharCode(92)}${String.fromCharCode(92)}/]+`, "g");
// Git's own files that never change status, branches or history as shown.
const QUIET_GIT = [/^objects\//, /^logs\//, /^refs\/awsome-changes\//, /\.lock$/];
// More paths than this left after the top-level check: reading again is cheaper than asking.
const MAX_CHECKED = 200;

const clean = (path) =>
  path
    .replace(SLASH, "/")
    .replace(/^\/+\?\//, "")
    .replace(/\/$/, "");

// Splits a batch into what needs a check: `all` when the batch can't be judged path by path,
// `git` when Git's own state changed, and the worktree paths relative to the root.
export function sortPaths(paths, root) {
  const base = clean(root);
  const prefix = `${base.toLowerCase()}/`;
  const worktree = new Set();
  let git = false;
  for (const raw of paths) {
    const path = clean(raw);
    if (path.toLowerCase() === base.toLowerCase()) return { all: true, git, worktree: [] };
    if (!path.toLowerCase().startsWith(prefix)) return { all: true, git, worktree: [] };
    const rel = path.slice(prefix.length);
    if (rel === ".git") git = true;
    else if (rel.startsWith(".git/")) git ||= !QUIET_GIT.some((quiet) => quiet.test(rel.slice(5)));
    else worktree.add(rel);
  }
  return { all: false, git, worktree: [...worktree] };
}

// `git check-ignore` prints the ignored ones of the paths it is given; exit 1 means none.
async function ignoredOf(git, paths) {
  if (!paths.length) return new Set();
  const result = await git(["check-ignore", "--", ...paths]);
  if (result.code > 1) return null;
  return new Set(result.stdout.split("\n").map(clean).filter(Boolean));
}

// True when the batch may change what the panel shows. A file under an ignored folder is
// ignored too (Git never looks inside one), so the top-level entries are checked first.
export async function batchMatters(git, paths, root) {
  if (!paths.length) return false;
  const sorted = sortPaths(paths, root);
  if (sorted.all || sorted.git) return true;
  if (!sorted.worktree.length) return false;
  const tops = [...new Set(sorted.worktree.map((rel) => (rel.includes("/") ? `${rel.split("/")[0]}/` : rel)))];
  const ignoredTops = await ignoredOf(git, tops);
  if (!ignoredTops) return true;
  const left = sorted.worktree.filter((rel) => {
    const top = rel.includes("/") ? `${rel.split("/")[0]}/` : rel;
    return !ignoredTops.has(clean(top));
  });
  if (!left.length) return false;
  if (left.length > MAX_CHECKED) return true;
  const ignored = await ignoredOf(git, left);
  if (!ignored) return true;
  return left.some((rel) => !ignored.has(rel));
}
