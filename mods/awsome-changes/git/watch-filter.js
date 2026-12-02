const SLASH = new RegExp(`[${String.fromCharCode(92)}${String.fromCharCode(92)}/]+`, "g");

const QUIET_GIT = [/^objects\//, /^logs\//, /^refs\/awsome-changes\//, /\.lock$/];

const MAX_CHECKED = 200;

const clean = (path) =>
  path
    .replace(SLASH, "/")
    .replace(/^\/+\?\//, "")
    .replace(/\/$/, "");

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

async function ignoredOf(git, paths) {
  if (!paths.length) return new Set();
  const result = await git(["check-ignore", "--", ...paths]);
  if (result.code > 1) return null;
  return new Set(result.stdout.split("\n").map(clean).filter(Boolean));
}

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
