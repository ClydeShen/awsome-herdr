import { exec } from "herdr";

const basename = (path) => path.replace(/\/+$/, "").split("/").pop();

const GIT_TIMEOUT_MS = 10000;

function spaceFolder(space, paneList) {
  const tabIDs = new Set((space.tabs ?? []).map((tab) => tab.id));
  return paneList.find((pane) => tabIDs.has(pane.tab) && pane.cwd)?.cwd || space.folder;
}

export function checkoutFacts(spaceList, paneList) {
  const facts = new Map();
  for (const space of spaceList) {
    const tabIDs = new Set((space.tabs ?? []).map((tab) => tab.id));
    const folder = spaceFolder(space, paneList);
    const branch = paneList.find((pane) => tabIDs.has(pane.tab) && pane.cwd === folder)?.branch;
    facts.set(space.id, { folder, key: JSON.stringify([space.machine ?? null, folder]), branch });
  }
  return facts;
}

async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

export async function readCheckout(cwd, on) {
  const git = (args) => exec("git", args, { cwd, on, timeout: GIT_TIMEOUT_MS });
  const [top, common] = await both(
    git(["rev-parse", "--path-format=absolute", "--show-toplevel"]),
    git(["rev-parse", "--path-format=absolute", "--git-common-dir"]),
  );
  if (top.code !== 0 || common.code !== 0) {
    const stderr = top.code !== 0 ? top.stderr : common.stderr;
    if (!/not a git repository/i.test(stderr ?? "")) throw new Error("Cannot read repository metadata");
    return null;
  }

  const [branch, counts] = await both(git(["symbolic-ref", "-q", "HEAD"]), git(["rev-list", "--left-right", "--count", "HEAD...@{upstream}"]));

  const root = top.stdout.replace(/\n$/, "");
  const repo = common.stdout.replace(/\n$/, "");
  const info = {
    name: repo.endsWith("/.git") ? basename(repo.slice(0, -5)) : basename(repo).replace(/\.git$/, ""),
    branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)",
    ahead: 0,
    behind: 0,
    repo: JSON.stringify([on, repo]),
    linked: repo !== `${root}/.git`,
  };
  if (counts.code === 0) {
    const [ahead, behind] = counts.stdout.trim().split(/\s+/).map(Number);
    info.ahead = ahead || 0;
    info.behind = behind || 0;
  }
  return info;
}
