// Discard snapshots (docs/REQUIREMENTS.md §4.5b B2): every tracked change is kept under a hidden
// ref before a discard, so it can be undone with `git stash apply <ref>`. Only the newest are
// kept. Each function takes a `git(args)` runner.
const SNAPSHOTS = "refs/awsome-changes/discard";
export const KEPT_SNAPSHOTS = 20;

export async function keepSnapshot(git, now = Date.now()) {
  const snap = await git(["stash", "create", "awsome-changes discard"]);
  if (snap.code !== 0) throw Error((snap.stderr || "Could not keep a snapshot").trim());
  const hash = snap.stdout.trim();
  if (hash) await git(["update-ref", `${SNAPSHOTS}/${now}`, hash]);
  await pruneSnapshots(git);
}

// Ref names are millisecond times of equal length, so name order is age order.
export async function pruneSnapshots(git, kept = KEPT_SNAPSHOTS) {
  const list = await git(["for-each-ref", "--sort=-refname", "--format=%(refname)", SNAPSHOTS]);
  if (list.code !== 0) return;
  const stale = list.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(kept);
  for (const ref of stale) await git(["update-ref", "-d", ref]);
}
