// The Files tree's data reads: the folder listing, Git's state and the folder watch. Mixed into
// FileTree.prototype (see main.js); `this` is the tree.
import { exec, watchFolder, window } from "herdr";
import { dirOf, join, ancestors, relTo, isGitStateChange, nextPoll } from "./util.js";
import { emptyGit, parseStatus, parseNumstat } from "./gitread.js";
import { listDir, READ } from "./listing.js";

export const dataMethods = {
  // Reloads the listing and the Git state. `dirs`: only those folders (relative paths, "" is the root;
  // [] reads Git alone); left out, every open folder. Folders are read side by side, since each read
  // is a process of its own, and requests that arrive meanwhile are merged into one more pass.
  // Timed like the official Files mod: a slow listing backs the next poll off (pollIfDue, nextPoll).
  refresh(cx, dirs) {
    if (!this.root) return;
    this.pendDirs ??= new Set();
    this.refreshGit(cx);
    if (dirs?.length === 0) return;
    if (dirs === undefined) this.pendAll = true;
    else for (const d of dirs) this.pendDirs.add(d);
    if (this.loading) {
      this.again = true;
      return;
    }
    const ctx = this.ctx;
    const all = Boolean(this.pendAll);
    const todo = all ? ["", ...this.folders] : [...this.pendDirs].filter((d) => d === "" || this.folders.has(d));
    this.pendAll = false;
    this.pendDirs.clear();
    this.loading = true;
    if (all) this.limited = false;
    cx.spawn(async (cx) => {
      const started = Date.now();
      try {
        await Promise.all(
          todo.map(async (path) => {
            try {
              await this.loadFolder(path, ctx);
            } catch (e) {
              if (!path) throw e;
              this.folders.delete(path);
              this.entries.delete(path);
            }
            if (this.current(ctx)) cx.notify();
          }),
        );
        if (!this.current(ctx)) return;
        // The listing and the Git read are timed apart (Git runs on its own track); the slower one sets the pace.
        this.listEvery = nextPoll(Date.now() - started);
        this.pollEvery = Math.max(this.listEvery, this.gitEvery ?? 10000);
        this.error = null;
        this.pruneSelection();
        this.watch(cx);
      } catch (e) {
        if (this.current(ctx)) this.error = String(e?.message ?? e);
      } finally {
        if (this.current(ctx)) {
          this.loading = false;
          if (this.again) {
            this.again = false;
            this.refresh(cx, this.pendAll ? undefined : []);
          }
        }
        cx.notify();
      }
    });
  },

  // Runs every 500 ms (main.js). Paused while the window is inactive; on refocus, one catch-up read.
  pollIfDue(cx) {
    const active = window()?.active !== false;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!active || !this.root) return;
    const now = Date.now();
    if (refocused || now >= (this.pollAt ?? 0)) {
      this.pollAt = now + (this.pollEvery ?? 10000);
      // Catching up: the folders that changed while away, then Git (refresh always reads Git).
      const away = [...(this.awayDirs ?? [])];
      this.awayDirs = null;
      this.refresh(cx, this.on || this.watchFailed ? undefined : away);
    }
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
    const g = (args) => exec("git", [...READ, ...args], { cwd: ctx.root, on: ctx.on, timeout: 10000 });
    const git = emptyGit();
    if (!ctx.top) {
      const top = await g(["rev-parse", "--show-toplevel", "--show-prefix"]).catch(() => null);
      if (top?.code === 0) ctx.top = top;
    }
    if (ctx.top) {
      const [dir, prefix = ""] = ctx.top.stdout.split(String.fromCharCode(10));
      git.top = dir.trim();
      git.prefix = prefix.trim();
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
    if (!this.gitDecor) {
      // Called while drawing (refresh, from render): the clear and its notify wait for a turn of their own, once.
      if (this.git?.top && !this.gitClearing) {
        this.gitClearing = true;
        cx.spawn(async (cx) => {
          await null;
          this.gitClearing = false;
          this.git = emptyGit();
          cx.notify();
        });
      }
      return;
    }
    if (!this.root) return;
    if (this.gitBusy) {
      this.gitAgain = true;
      return;
    }
    const ctx = this.ctx;
    this.gitBusy = true;
    cx.spawn(async (cx) => {
      const started = Date.now();
      try {
        await this.readGit(ctx);
      } catch {
        /* no Git here: the tree has no status colours */
      }
      if (!this.current(ctx)) return;
      this.gitEvery = nextPoll(Date.now() - started);
      this.pollEvery = Math.max(this.gitEvery, this.listEvery ?? 10000);
      this.gitBusy = false;
      cx.notify();
      if (this.gitAgain) {
        this.gitAgain = false;
        this.refreshGit(cx);
      }
    });
  },

  // The pending watch is kept (watchPending) so reset and close can cancel it; a cancelled watch
  // resolves with [] and the loop ends, since the copy is no longer current or is closed.
  watch(cx) {
    if (this.on || this.closed || this.watched === this.root) return;
    const ctx = this.ctx,
      root = this.root;
    this.watched = root;
    cx.spawn(async (cx) => {
      try {
        while (this.current(ctx) && !this.closed) {
          this.watchPending = watchFolder(root);
          const paths = await this.watchPending;
          this.watchFailed = false;
          if (!this.current(ctx) || this.closed) return;
          this.changed(paths, cx);
        }
      } catch {
        // No watch (Linux limit, or the folder is gone): the poll re-lists the open folders instead (pollIfDue).
        if (this.current(ctx)) {
          this.watched = null;
          this.watchFailed = true;
        }
      }
    });
  },

  changed(paths, cx) {
    let structural = false,
      gitMoved = false;
    const dirs = new Set();
    for (const abs of paths) {
      const rel = relTo(this.root, abs);
      if (rel === null) continue;
      if (rel === ".git" || rel.startsWith(".git/")) {
        if (isGitStateChange(rel)) gitMoved = true;
        continue;
      }
      structural = true;
      dirs.add(dirOf(rel));
      if (this.folders.has(rel)) dirs.add(rel);
      for (const d of [...ancestors(rel), ""]) this.sizes.delete(d);
    }
    if (structural && !this.query) this.index = null;
    // A stage, a commit or a checkout in Awsome Changes (or in a terminal) only moves Git; the
    // listing is read again only when files themselves changed.
    // While the window is not active nothing is read (as Herdr's own Files does): the folders are
    // remembered and read once when it is active again (pollIfDue).
    if (window()?.active === false) {
      this.awayDirs ??= new Set();
      for (const d of dirs) this.awayDirs.add(d);
      return;
    }
    if (structural) this.refresh(cx, dirs);
    else if (gitMoved) this.refreshGit(cx);
  },
};
