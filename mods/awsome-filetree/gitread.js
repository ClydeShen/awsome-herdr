// Parsers for `git status --porcelain=v1 -z -b` and `git diff --numstat -z`. Pure: the tree does the exec.
import { gitLetter, gitBucket, weightier } from "./git-status.js";
import { ancestors } from "./util.js";

export const emptyGit = () => ({
  top: "",
  prefix: "",
  branch: null,
  status: new Map(),
  files: new Map(),
  ignored: new Set(),
  untracked: new Set(),
  diff: new Map(),
  counts: new Map(),
});

export function parseBranch(record) {
  const body = record.replace(/^## /, "");
  if (body.startsWith("HEAD (no branch)")) return { head: "detached", upstream: "", ahead: 0, behind: 0 };
  return {
    head: body.match(/^(?:No commits yet on |Initial commit on )?(.+?)(?:\.\.\.|\s|$)/)?.[1] ?? body,
    upstream: body.match(/\.\.\.(\S+)/)?.[1] ?? "",
    ahead: Number(body.match(/ahead (\d+)/)?.[1] ?? 0),
    behind: Number(body.match(/behind (\d+)/)?.[1] ?? 0),
  };
}

export function parseStatus(stdout, git) {
  const map = (p) => (p.startsWith(git.prefix) ? p.slice(git.prefix.length).replace(/\/$/, "") : null);
  const up = (rel, fn) => {
    for (const d of [...ancestors(rel), ""]) fn(d);
  };
  for (const rec of stdout.split("\0")) {
    if (rec.startsWith("## ")) {
      git.branch = parseBranch(rec);
      continue;
    }
    if (rec.length < 4) continue;
    const xy = rec.slice(0, 2),
      raw = rec.slice(3),
      rel = map(raw);
    if (!rel) continue;
    if (xy === "!!") {
      if (git.ignored.size < 5000) git.ignored.add(rel);
      continue;
    }
    const letter = gitLetter(xy);
    if (!letter) continue;
    const change = gitBucket(letter);
    if (xy === "??" && raw.endsWith("/")) git.untracked.add(rel);
    else git.files.set(rel, change);
    up(rel, (d) => {
      const c = git.counts.get(d) ?? [0, 0, 0];
      c[change]++;
      git.counts.set(d, c);
    });
    git.status.set(rel, weightier(git.status.get(rel), letter));
    up(rel, (d) => git.status.set(d, weightier(git.status.get(d), letter)));
  }
}

export function parseNumstat(stdout, git) {
  for (const rec of stdout.split("\0")) {
    const m = /^(-|\d+)\t(-|\d+)\t(.+)$/s.exec(rec);
    if (!m || !m[3].startsWith(git.prefix)) continue;
    const rel = m[3].slice(git.prefix.length),
      add = Number(m[1]) || 0,
      del = Number(m[2]) || 0;
    for (const d of [rel, ...ancestors(rel), ""]) {
      const v = git.diff.get(d) ?? [0, 0];
      git.diff.set(d, [v[0] + add, v[1] + del]);
    }
  }
}
