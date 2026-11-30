// Conflict resolution & in-progress Git operation actions (docs/REQUIREMENTS.md §4.12).
import { notify, readTextFile, setShared, writeTextFile } from "herdr";
import { abortConfirmText, inProgressCommands, parseInProgressState, resolveBlock, wholeFileResolveCommands } from "./conflict.js";
import { classifyGitError } from "./ops.js";

export async function readInProgress(gitDir, on) {
  if (!gitDir) return null;
  const read = (rel) => readTextFile(`${gitDir}/${rel}`, { on }).catch(() => null);
  const [mergeHead, cherryPickHead, revertHead, rebaseMergeHead, rebaseMergeNum, rebaseMergeEnd, rebaseApplyApplying, rebaseApplyNext, rebaseApplyLast] =
    await Promise.all([
      read("MERGE_HEAD"),
      read("CHERRY_PICK_HEAD"),
      read("REVERT_HEAD"),
      read("rebase-merge/head-name"),
      read("rebase-merge/msgnum"),
      read("rebase-merge/end"),
      read("rebase-apply/applying"),
      read("rebase-apply/next"),
      read("rebase-apply/last"),
    ]);
  return parseInProgressState({
    mergeHead,
    cherryPickHead,
    revertHead,
    rebaseMergeHead,
    rebaseMergeNum,
    rebaseMergeEnd,
    rebaseApplyApplying,
    rebaseApplyNext,
    rebaseApplyLast,
  });
}

export const conflictOpsMethods = {
  continueInProgress(cx) {
    const kind = this.inProgress?.kind;
    const args = inProgressCommands(kind, "continue");
    if (!args || this.conflicts) return;
    this.gitOperation(
      "continue",
      async (root, on) => {
        const result = await this.git(args, root, on, { timeout: 600000 });
        if (result.code !== 0) throw classifyGitError("Continue", result);
      },
      cx,
    );
  },

  askAbortInProgress(cx) {
    if (!this.inProgress || this.busy) return;
    this.openAsk({ reply: "git:abort-confirmed", text: abortConfirmText(this.inProgress) });
    cx.notify();
  },

  abortInProgress(cx) {
    const kind = this.inProgress?.kind;
    const args = inProgressCommands(kind, "abort");
    if (!args) return;
    this.gitOperation(
      "abort",
      async (root, on) => {
        const result = await this.git(args, root, on, { timeout: 120000 });
        if (result.code !== 0) throw classifyGitError("Abort", result);
      },
      cx,
    );
  },

  resolveWholeFile(path, side, cx) {
    if (!path) return;
    const file = (this.allFiles ?? this.files ?? []).find((f) => f.path === path);
    const commands = wholeFileResolveCommands(file?.conflictCode ?? null, side, path);
    if (!commands.length) return;
    this.gitOperation(
      "resolve",
      async (root, on) => {
        for (const args of commands) {
          const result = await this.git(args, root, on);
          if (result.code !== 0) throw classifyGitError("Resolve", result);
        }
      },
      cx,
    );
  },

  resolveConflictBlock(blockIndex, choice, cx) {
    if (!this.root || !this.path || this.on || this.resolvingConflict) return;
    const { root, path, on, context } = this;
    const absPath = `${root}/${path}`;
    this.resolvingConflict = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const raw = await readTextFile(absPath);
        if (raw === null) throw Error("Cannot read file.");
        const next = resolveBlock(raw, blockIndex, choice);
        if (next === null) throw Error("Conflict block changed. Reloading.");
        await writeTextFile(absPath, next, raw);
        this.reload = Date.now();
        setShared("awsome-changes.reload", { root, on: on ?? null, at: this.reload });
      } catch (error) {
        if (this.isCurrent(context)) {
          notify({ title: "Could not resolve conflict", body: String(error?.message ?? error), level: "error" });
        }
      } finally {
        this.resolvingConflict = false;
        this.refresh(cx);
        cx.notify();
      }
    });
  },
};
