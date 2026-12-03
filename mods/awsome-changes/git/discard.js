import { exec } from "herdr";
import { filesPlatform } from "../host-os.js";
import { trashPlan } from "../trash.js";
import { keepSnapshot } from "./snapshots.js";

export function trashCommand(platform, path) {
  const plan = trashPlan(platform, path);
  return [plan.program, plan.args];
}

export function discardPlan(files) {
  const restore = files.filter((f) => !f.fresh && !f.conflict).map((f) => f.path);
  const trash = files.filter((f) => f.fresh).map((f) => f.path);
  return { restore, trash };
}

export const discardMethods = {
  binName() {
    return filesPlatform(this.on) === "windows" ? "Recycle Bin" : "Trash";
  },

  discardText(files) {
    const { restore, trash } = discardPlan(files);
    const one = files.length === 1 ? files[0].path.split("/").pop() : null;
    const onlyNew = !restore.length;
    const title = onlyNew ? `Move ${one ?? `${files.length} files`} to the ${this.binName()}?` : `Discard changes in ${one ?? `${files.length} files`}?`;
    return {
      title,
      names: files.map((f) => f.path),
      note: !onlyNew && trash.length ? `${trash.length} new ${trash.length === 1 ? "file" : "files"} → ${this.binName()}` : undefined,
      action: onlyNew ? `Move to ${this.binName()}` : "Discard changes",
      danger: true,
      dontAsk: null,
    };
  },

  unstagedUnder(path) {
    const all = (this.allFiles ?? []).filter((f) => f.unstaged && !f.conflict);
    if (!path) return all;
    return all.filter((f) => f.path === path || f.path.startsWith(`${path}/`));
  },

  async discardFiles(files, root, on) {
    const { restore, trash } = discardPlan(files);

    const platform = filesPlatform(on);
    const git = (args) => exec("git", args, { cwd: root, on });
    if (restore.length && this.settings.discard?.snapshot !== false) await keepSnapshot(git);
    for (let i = 0; i < restore.length; i += 200) {
      const result = await git(["--literal-pathspecs", "restore", "--worktree", "--", ...restore.slice(i, i + 200)]);
      if (result.code !== 0) throw Error((result.stderr || result.stdout).trim());
    }
    for (const path of trash) {
      const [command, args] = trashCommand(platform, `${root}/${path}`);
      const result = await exec(command, args, { cwd: root, on, timeout: 20000 });
      if (result.code !== 0) throw Error((result.stderr || result.stdout || `Could not move ${path} to the ${this.binName()}`).trim());
    }
  },

  askDiscard(path, cx) {
    const files = this.unstagedUnder(path);
    if (!files.length || !this.root) return;
    if (this.settings.confirm?.discard === false) {
      this.discard(
        files.map((f) => f.path),
        cx,
      );
      return;
    }
    this.openDiscardDialog(files);
    cx.notify();
  },

  discard(paths, cx) {
    if (!this.root || this.busy) return;
    const files = (this.allFiles ?? []).filter((f) => paths.includes(f.path) && f.unstaged && !f.conflict);
    if (!files.length) return;
    const root = this.root;
    const on = this.on;
    this.busy = true;
    this.note = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.discardFiles(files, root, on);
        this.notifyDone(files);
      } catch (error) {
        this.note = `Discard failed: ${error.message}`;
      } finally {
        this.busy = false;
        this.refresh(cx, { force: true });
        this.drainAfterGit();
        cx.notify();
      }
    });
  },
};
