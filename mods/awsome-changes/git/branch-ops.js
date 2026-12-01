// Local branch, merge, rebase, cherry-pick and stash-clear operations (docs/REQUIREMENTS.md §4.11b).
import { notify } from "herdr";
import { mergeArgs, rebaseArgs, cherryPickArgs, renameBranchArgs, deleteBranchArgs, dropAllStashesArgs } from "./ops.js";

const TEN_MINUTES = 600000;

export const branchOpsMethods = {
  mergeBranch(ref, cx) {
    if (!ref) return;
    this.gitOperation(
      "merge",
      async (root, on) => {
        const result = await this.localRun("Merge", mergeArgs(ref), root, on, { timeout: TEN_MINUTES });
        const upToDate = result.stdout.includes("Already up to date");
        notify({ title: upToDate ? "Already up to date" : `Merged ${ref}`, level: "info", timeout: 3000 });
      },
      cx,
    );
  },

  rebaseBranch(ref, cx) {
    if (!ref) return;
    this.gitOperation(
      "rebase",
      async (root, on) => {
        await this.localRun("Rebase", rebaseArgs(ref), root, on, { timeout: TEN_MINUTES });
        notify({ title: `Rebased onto ${ref}`, level: "info", timeout: 3000 });
      },
      cx,
    );
  },

  renameBranch(oldName, newName, cx) {
    if (!oldName || !newName || oldName === newName) return;
    this.gitOperation(
      "branch",
      async (root, on) => {
        await this.localRun("Rename branch", renameBranchArgs(oldName, newName), root, on);
        this.localBranches = null;
        notify({ title: `Renamed ${oldName} to ${newName}`, level: "info", timeout: 3000 });
      },
      cx,
    );
  },

  deleteBranch(name, force, cx) {
    if (!name) return;
    this.gitOperation(
      "branch",
      async (root, on) => {
        try {
          await this.localRun("Delete branch", deleteBranchArgs(name, { force }), root, on);
          this.localBranches = null;
          notify({ title: `Deleted branch ${name}`, level: "info", timeout: 3000 });
        } catch (failure) {
          if (force || failure?.kind !== "not-merged") throw failure;
          this.openAsk({
            reply: "git:delete-branch-force",
            paths: [name],
            text: {
              title: `Branch "${name}" is not fully merged`,
              note: "Unmerged commits may be lost.",
              action: "Force delete",
              danger: true,
            },
          });
        }
      },
      cx,
    );
  },

  cherryPickCommit(hash, short, cx) {
    if (!hash) return;
    this.gitOperation(
      "cherryPick",
      async (root, on) => {
        await this.localRun("Cherry-pick", cherryPickArgs(hash), root, on, { timeout: TEN_MINUTES });
        notify({ title: `Cherry-picked ${short}`, level: "info", timeout: 3000 });
      },
      cx,
    );
  },

  askDropAllStashes(cx) {
    this.openAsk({
      reply: "git:drop-all-confirmed",
      text: {
        title: "Drop all stashes?",
        note: "Removes every stash.",
        action: "Drop all stashes",
        danger: true,
      },
    });
    cx.notify();
  },

  stashDropAll(cx) {
    this.gitOperation(
      "stash",
      async (root, on) => {
        await this.localRun("Drop all stashes", dropAllStashesArgs(), root, on);
        notify({ title: "Dropped all stashes", level: "info", timeout: 3000 });
      },
      cx,
    );
  },
};
