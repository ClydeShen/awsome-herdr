import { exec } from "herdr";

export const PR_POLL_MS = 60000;

const GIT_TIMEOUT_MS = 10000;
const GH_TIMEOUT_MS = 20000;
export const prPlaceKey = (machine, folder) => JSON.stringify([machine ?? null, folder]);
const PR_FIELDS = "id,number,title,url,state,isDraft,headRefName,headRepository,updatedAt,statusCheckRollup,reviewDecision,mergeStateStatus";

export function prAppearance(pr, colors) {
  if (pr.state === "MERGED") return { icon: "merged", color: colors.ansi5, label: "Merged" };
  if (pr.state === "CLOSED") return { icon: "closed", color: colors.ansi1, label: "Closed" };
  if (pr.isDraft) return { icon: "draft", color: colors.dim, label: "Draft" };
  const failed = (pr.statusCheckRollup ?? []).some((check) =>
    ["FAILURE", "ERROR", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(String(check.conclusion || check.state || check.status).toUpperCase()),
  );
  const open = (color, label, ready = false) => ({ icon: "pull-request", color, label, ready });
  if (pr.mergeStateStatus === "DIRTY") return open(colors.ansi1, "Conflicts");
  if (failed) return open(colors.ansi1, "Checks failed");
  if (pr.reviewDecision === "CHANGES_REQUESTED") return open(colors.ansi3, "Changes requested");

  if (pr.mergeStateStatus === "CLEAN" && (pr.reviewDecision === "APPROVED" || !pr.reviewDecision)) return open(colors.ansi2, "Ready to merge", true);
  return open(colors.ansi2, "Open");
}

export function githubRepository(url) {
  return /^(?:https?:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url.trim())?.[1];
}

export class PRStatusObserver {
  constructor() {
    this.places = new Map();
    this.checked = new Map();
    this.entries = new Map();
    this.cache = new Map();
  }

  refresh(places, cx) {
    this.places = new Map(places.filter((place) => place.folder).map((place) => [prPlaceKey(place.machine, place.folder), place]));
    for (const key of this.entries.keys()) if (!this.places.has(key)) this.entries.delete(key);
    for (const key of this.checked.keys()) if (!this.places.has(key)) this.checked.delete(key);
    for (const [key, value] of this.cache) if (Date.now() - value.at >= PR_POLL_MS) this.cache.delete(key);
    if (this.busy) return;

    const due = [...this.places].filter(([key, place]) => {
      const last = this.checked.get(key);
      return !last || last.branch !== place.branch || Date.now() - last.at >= PR_POLL_MS;
    });

    if (!due.length) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        for (const [key, place] of due) {
          if (!this.isCurrent(key, place)) continue;
          this.checked.set(key, { at: Date.now(), branch: place.branch });
          try {
            const prs = await this.lookup(place);
            if (this.isCurrent(key, place)) {
              this.entries.set(key, { prs, branch: place.branch, updated: Date.now() });
            }
          } catch (error) {
            if (this.isCurrent(key, place)) {
              const previous = this.entries.get(key);

              this.entries.set(key, {
                prs: previous?.branch === place.branch ? previous.prs : [],
                branch: place.branch,
                error: error.message,
                updated: previous?.updated,
              });
            }
          }
          cx.notify();
        }
      } finally {
        this.busy = false;
      }
    });
  }

  isCurrent(key, place) {
    return this.places.has(key) && this.places.get(key).branch === place.branch;
  }

  async lookup(place) {
    const git = (args) => exec("git", ["--no-optional-locks", ...args], { cwd: place.folder, on: place.machine, timeout: GIT_TIMEOUT_MS });
    const head = await git(["symbolic-ref", "--quiet", "--short", "HEAD"]);
    if (head.code !== 0) {
      if (head.code === 1 || /not a git repository/i.test(head.stderr ?? "")) return [];
      throw new Error("Cannot read checkout branch");
    }
    const branch = head.stdout.trim();

    const association = await git(["config", "--get", `branch.${branch}.herdr-pr`]);
    if (association.code !== 0 && association.code !== 1) throw new Error("Cannot read PR association");
    const binding = /^([\w.-]+\/[\w.-]+)#([1-9][0-9]*)$/.exec(association.stdout?.trim() ?? "");
    if (binding) {
      const pr = await this.query(["pr", "view", binding[2], "--repo", binding[1], "--json", PR_FIELDS]);
      return [{ ...pr, repository: binding[1] }];
    }

    const remotes = await git(["remote", "-v"]);
    if (remotes.code !== 0) throw new Error("Cannot read Git remotes");
    const repositories = new Set();
    for (const line of remotes.stdout.trim().split(/\r?\n/).filter(Boolean)) {
      const url = line.split(/\s+/)[1];
      const repository = url ? githubRepository(url) : null;
      if (repository) repositories.add(repository);
    }

    const candidates = [];
    const knownHeads = new Set([...repositories].map((repo) => repo.toLowerCase()));
    for (const repository of repositories) {
      const found = await this.query(["pr", "list", "--repo", repository, "--head", branch, "--state", "all", "--limit", "100", "--json", PR_FIELDS]);
      for (const pr of found) {
        if (pr.headRefName === branch && knownHeads.has(pr.headRepository?.nameWithOwner?.toLowerCase())) {
          candidates.push({ ...pr, repository });
        }
      }
    }
    const matches = [...new Map(candidates.map((pr) => [pr.id ?? `${pr.repository}#${pr.number}`, pr])).values()].sort((a, b) =>
      (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""),
    );

    const open = matches.filter((pr) => pr.state === "OPEN");
    return open.length ? open : matches.slice(0, 1);
  }

  async query(args) {
    const key = JSON.stringify(args);
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < PR_POLL_MS) return cached.data;

    const at = Date.now();
    const result = await exec("gh", args, { timeout: GH_TIMEOUT_MS });
    if (result.code !== 0) throw new Error((result.stderr || "GitHub unavailable; check gh auth login").trim());
    const data = JSON.parse(result.stdout);
    this.cache.set(key, { at, data });
    return data;
  }
}
