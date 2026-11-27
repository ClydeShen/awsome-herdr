// The Files tree's data reads: the folder listing, Git's state and the folder watch. Mixed into
// FileTree.prototype (see main.js); `this` is the tree.
import { exec, watchFolder } from "herdr";
import { dirOf, join, ancestors, relTo, isGitStateChange } from "./util.js";
import { emptyGit, parseStatus, parseNumstat } from "./gitread.js";
import { listDir } from "./listing.js";

// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie): the folder
// watch would see it, and every refresh would start the next one.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];

export const dataMethods = {
  // Reloads the listing and the Git state. `dirs`: only those folders (relative paths, "" is the root;
  // [] reads Git alone); left out, every open folder. Folders are read side by side, since each read
  // is a process of its own, and requests that arrive meanwhile are merged into one more pass.
  refresh(cx, dirs) {
    if (!this.root) return;
    this.pendDirs ??= new Set();
    this.refreshGit(cx);
    if (dirs?.length === 0) return;
    if (dirs === undefined) this.pendAll = true;
    else for (const d of dirs) this.pendDirs.add(d);
    if (this.loading) { this.again = true; return; }
    const ctx = this.ctx;
    const all = Boolean(this.pendAll);
    const todo = all ? ["", ...this.folders] : [...this.pendDirs].filter((d) => d === "" || this.folders.has(d));
    this.pendAll = false; this.pendDirs.clear();
    this.loading = true;
    if (all) this.limited = false;
    cx.spawn(async (cx) => {
      try {
        await Promise.all(todo.map(async (path) => {
          try { await this.loadFolder(path, ctx); }
          catch (e) { if (!path) throw e; this.folders.delete(path); this.entries.delete(path); }
          if (this.current(ctx)) cx.notify();
        }));
        if (!this.current(ctx)) return;
        if (!this.current(ctx)) return;
        this.error = null;
        this.pruneSelection();
        this.watch(cx);
      } catch (e) { if (this.current(ctx)) this.error = String(e?.message ?? e); }
      finally {
        if (this.current(ctx)) {
          this.loading = false;
          if (this.again) { this.again = false; this.refresh(cx, this.pendAll ? undefined : []); }
        }
        cx.notify();
      }
    });
  },

  async loadFolder(path, ctx) {
    const { entries, more } = await listDir(join(ctx.root, path), ctx.on);
    if (!this.current(ctx) || (path && !this.folders.has(path))) return;
    this.entries.set(path, this.withHolds(path, entries));
    if (more) this.limited = true;
  },

  // Git is read on its own track (refreshGit): the listing never waits for it. The repository's top is
  // asked once per root, and the status and the line counts are read side by side.
  async readGit(ctx) {
    const g = (args) => exec("git", [...READ, ...args], { cwd: ctx.root, on: ctx.on });
    const git = emptyGit();
    if (!ctx.top) {
      const top = await g(["rev-parse", "--show-toplevel", "--show-prefix"]).catch(() => null);
      if (top?.code === 0) ctx.top = top;
    }
    if (ctx.top) {
      const [dir, prefix = ""] = ctx.top.stdout.split(String.fromCharCode(10));
      git.top = dir.trim(); git.prefix = prefix.trim();
      // `diff HEAD` fails without a commit, which just leaves the counts out.
      const [status, numstat] = await Promise.all([
        g(["status", "--porcelain=v1", "-z", "-b", "--no-renames", "--untracked-files=normal", "--ignored=traditional", "--", "."]),
        g(["diff", "HEAD", "--numstat", "-z", "--no-renames", "--", "."]),
      ]);
      if (status.code === 0) parseStatus(status.stdout, git);
      if (numstat.code === 0) parseNumstat(numstat.stdout, git);
    }
    if (this.current(ctx)) this.git = git;
  },

  // One Git read at a time; requests that come in meanwhile become one more read.
  refreshGit(cx) {
    if (!this.gitDecor) { if (this.git?.top) { this.git = emptyGit(); cx.notify(); } return; }
    if (!this.root) return;
    if (this.gitBusy) { this.gitAgain = true; return; }
    const ctx = this.ctx;
    this.gitBusy = true;
    cx.spawn(async (cx) => {
      try { await this.readGit(ctx); } catch { /* no Git here: the tree has no status colours */ }
      if (!this.current(ctx)) return;
      this.gitBusy = false;
      cx.notify();
      if (this.gitAgain) { this.gitAgain = false; this.refreshGit(cx); }
    });
  },

  watch(cx) {
    if (this.on || this.watched === this.root) return;
    const ctx = this.ctx, root = this.root;
    this.watched = root;
    cx.spawn(async (cx) => {
      try {
        while (this.current(ctx)) {
          const paths = await watchFolder(root);
          if (!this.current(ctx)) return;
          this.changed(paths, cx);
        }
      } catch { if (this.current(ctx)) this.watched = null; }
    });
  },

  changed(paths, cx) {
    let structural = false, gitMoved = false;
    const dirs = new Set();
    for (const abs of paths) {
      const rel = relTo(this.root, abs);
      if (rel === null) continue;
      if (rel === ".git" || rel.startsWith(".git/")) { if (isGitStateChange(rel)) gitMoved = true; continue; }
      structural = true;
      dirs.add(dirOf(rel));
      if (this.folders.has(rel)) dirs.add(rel);
      for (const d of [...ancestors(rel), ""]) this.sizes.delete(d);
    }
    if (structural && !this.query) this.index = null;
    // A stage, a commit or a checkout in Awsome Changes (or in a terminal) only moves Git; the
    // listing is read again only when files themselves changed.
    if (structural) this.refresh(cx, dirs);
    else if (gitMoved) this.refreshGit(cx);
  },
};
