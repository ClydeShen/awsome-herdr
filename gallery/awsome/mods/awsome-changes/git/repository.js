import { spaces, panes, focused, exec, watchFolder, shared, setShared, checking, notify, run, window } from "herdr";
import { batchMatters } from "./watch-filter.js";
import {
  readStatus,
  readFileStatus,
  readBranchAndRepo,
  readCommitted,
  readRemoteHead,
  readBehind,
  readLog,
  readCommitFiles,
  readRemotes,
  readStashes,
} from "./reads.js";
import { readInProgress } from "./conflict-ops.js";
import { layoutLanes, orderSpacesAfter, resolveActiveLocation } from "./model.js";
import { commitFailureNotification } from "./ops.js";
import { sharedScanCache, sharedTopCache } from "./repo-cache.js";

const READ_ONLY = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const BULK_PATHS = 200;
const SLOW_REFRESH_MS = 800;
const STALE_LOAD_MS = 35000;
const COMMITS_PER_PAGE = 50;

function activeLocation() {
  return resolveActiveLocation({
    spaces: spaces(),
    panes: panes(),
    focused: focused(),
    diffTabs: shared("awsome-changes.diff-tabs") ?? {},
  });
}

export const gitMethods = {
  location() {
    if (this.mode === "diff") return (shared("awsome-changes.diff-tabs") ?? {})[this.diffSpace]?.source ?? this.source ?? activeLocation();
    return this.source ?? activeLocation();
  },

  contextKey() {
    return JSON.stringify(this.location());
  },

  git(args, root = this.root, on = this.on, options = {}) {
    return exec("git", [...READ_ONLY, ...args], { cwd: root, on, ...options });
  },

  isCurrent(context) {
    return context === this.contextKey();
  },

  refresh(cx, options = {}) {
    if (checking()) return;
    const { cwd, on } = this.location();
    const context = this.contextKey();
    const moved = context !== this.context;
    const staleLoading = this.loading && Date.now() - (this.loadingAt ?? 0) > STALE_LOAD_MS;
    if (options.force || staleLoading) {
      sharedScanCache.invalidate(context);
      sharedTopCache.invalidate(context);
    }

    if (moved) {
      this.startNewContext(context);
      this.refreshAgain = false;
    }
    if (!cwd) return;

    if (!moved && this.busy) return;
    if (!moved && this.loading && !options.force && !staleLoading) {
      this.refreshAgain = true;
      return;
    }

    const token = ++this.refreshToken;
    const started = Date.now();
    this.loading = true;
    this.loadingAt = started;
    cx.timer.after(SLOW_REFRESH_MS, (cx) => {
      if (token === this.refreshToken && this.loading) this.startRefreshSpin(cx);
    });
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.readRepository(cwd, on, context, cx, options);
      } catch (error) {
        if (this.isCurrent(context)) this.error = error.message;
      } finally {
        const took = Date.now() - started;
        this.pollEvery = Math.max(this.pollBase, took < 500 ? 0 : Math.min(60000, 5 * took));
        if (token === this.refreshToken) {
          this.loading = false;
          this.loadingAt = 0;
          if (this.refreshAgain) {
            this.refreshAgain = false;
            this.refresh(cx);
          }
        }
        cx.notify();
      }
    });
  },

  startNewContext(context) {
    this.context = context;
    this.loading = false;
    this.loadingAt = 0;
    this.refreshToken++;
    this.root = null;
    this.gitDir = null;
    this.inProgress = null;
    this.mergePrefilled = null;
    this.files = [];
    this.stashes = [];
    this.committed = null;
    this.path = null;
    this.rows = [];
    this.closed = new Set();
    this.treeCache?.clear();
    this.diffToken++;
    this.selection = null;
    this.lastSelected = null;
    this.error = null;
    this.note = null;
    this.noteKind = null;
    this.refreshSpinning = false;
    this.stopWatching();
    this.resetCommits();
    if (this.input) {
      this.message = "";
      this.input.set_value("");
      this.commitMode = "commit";
      this.commitMenuOpen = false;
      this.amendToken++;
      this.amendLoading = false;
      this.amendHead = null;
    }
  },

  async readDiffRepository(root, on, context, cx, fast) {
    const git = (args) => this.git(args, root, on);
    if (fast) {
      this.root = root;
      this.on = on;
      this.error = null;
      this.watch(root, cx);
      this.syncSelection(cx);
      if (this.path && !this.diffLoading && !this.rows.length) this.loadDiff(cx);
    }
    const { path, scope } = this.shownFile();
    const commitScope = ["commit", "committed", "patch", "head"].includes(scope);
    const file = path && !commitScope ? await readFileStatus(git, path, scope) : null;
    if (!this.isCurrent(context)) return;
    this.storeFileStatus(root, on, file);
    if (!fast) {
      this.watch(root, cx);
      this.syncSelection(cx);
    }
    if (this.path && !this.diffLoading) this.loadDiff(cx, { background: fast && this.rows.length > 0 });
  },

  resolveRoot(cwd, on, context) {
    const cached = sharedTopCache.getFresh(context);
    if (cached) return cached;
    return sharedTopCache.coalesce(context, async () => {
      const top = await this.git(["rev-parse", "--show-toplevel"], cwd, on);
      if (top.code !== 0) return null;
      const root = top.stdout.trim();
      sharedTopCache.set(context, root);
      return root;
    });
  },

  async scanSidebarRepository(cwd, on, context, onStatus) {
    const root = await this.resolveRoot(cwd, on, context);
    if (!root) return { notRepo: true };
    const git = (args) => this.git(args, root, on);
    const status = await readStatus(git);
    onStatus?.({ root, on, status });
    let gitDir = this.root === root ? this.gitDir : null;
    if (!gitDir) {
      const dir = await git(["rev-parse", "--absolute-git-dir"]).catch(() => null);
      gitDir = dir?.code === 0 ? dir.stdout.trim() : null;
    }
    const [inProgress, committed, branchInfo, stashes, remotes] = await Promise.all([
      readInProgress(gitDir, on).catch(() => null),
      readCommitted(git, this.committed, this.settings.limits.files),
      readBranchAndRepo(git).catch(() => ({ branch: null, repo: null })),
      readStashes(git).catch(() => []),
      status.branchInfo?.upstream ? null : readRemotes(git).catch(() => []),
    ]);
    const snapshot = {
      notRepo: false,
      root,
      on,
      status,
      gitDir,
      inProgress,
      committed,
      branch: branchInfo.branch,
      repo: branchInfo.repo,
      stashes,
      remotes,
    };
    sharedScanCache.set(context, snapshot, Date.now());
    return snapshot;
  },

  applySidebarSnapshot(snapshot, cx) {
    if (snapshot.notRepo) {
      this.root = null;
      this.files = [];
      this.error = "Not a Git repository";
      return;
    }
    this.storeStatus(snapshot.root, snapshot.on, snapshot.status);
    this.watch(snapshot.root, cx);
    this.gitDir = snapshot.gitDir;
    this.inProgress = snapshot.inProgress;
    this.stashes = snapshot.stashes;
    if (
      snapshot.inProgress?.kind === "merge" &&
      snapshot.inProgress.mergeMessage &&
      this.input &&
      !this.message.trim() &&
      this.mergePrefilled !== snapshot.inProgress.mergeHead
    ) {
      this.mergePrefilled = snapshot.inProgress.mergeHead;
      this.message = snapshot.inProgress.mergeMessage;
      this.input.set_value(this.message);
    } else if (!snapshot.inProgress || snapshot.inProgress.kind !== "merge") {
      this.mergePrefilled = null;
    }
    this.remotes = snapshot.remotes ?? this.remotes ?? [];
    this.committed = snapshot.committed;
    this.branch = snapshot.branch;
    this.repo = snapshot.repo;
    if (this.input && snapshot.branch !== this.inputBranch) this.makeInput(this.message);
    if (this.tab === "commit") this.loadCommits(cx);
  },

  async readRepository(cwd, on, context, cx, options = {}) {
    if (this.mode === "diff") {
      const selected = (shared("awsome-changes.diff-tabs") ?? {})[this.diffSpace]?.selection;
      if (selected && selected.context === context && selected.root) {
        await this.readDiffRepository(selected.root, on, context, cx, true);
        return;
      }
    }

    if (this.mode === "sidebar") {
      const cached = !options.force ? sharedScanCache.getFresh(context, Date.now(), options.minAt ?? 0) : null;
      if (cached) {
        this.applySidebarSnapshot(cached, cx);
        return;
      }
      const snapshot = await sharedScanCache.coalesce(context, () =>
        this.scanSidebarRepository(cwd, on, context, ({ root, on, status }) => {
          if (!this.isCurrent(context)) return;
          this.storeStatus(root, on, status);
          this.watch(root, cx);
          if (this.tab === "commit") this.loadCommits(cx);
          cx.notify();
        }),
      );
      if (!this.isCurrent(context)) return;
      this.applySidebarSnapshot(snapshot, cx);
      return;
    }

    const root = await this.resolveRoot(cwd, on, context);
    if (!this.isCurrent(context)) return;
    if (!root) {
      this.root = null;
      this.files = [];
      this.error = "Not a Git repository";
      return;
    }

    if (this.mode === "diff") {
      await this.readDiffRepository(root, on, context, cx, false);
    }
  },

  shownFile() {
    const selected = (shared("awsome-changes.diff-tabs") ?? {})[this.diffSpace]?.selection;
    if (selected && selected.context === this.context) return { path: selected.path, scope: selected.scope };
    return { path: this.path ?? null, scope: this.scope };
  },

  storeFileStatus(root, on, file) {
    this.root = root;
    this.on = on;
    this.files = file ? [file] : [];
    this.error = null;
  },

  storeStatus(root, on, { files, hasHead, branchInfo }) {
    this.root = root;
    this.on = on;
    this.hasHead = hasHead;
    this.branchInfo = branchInfo;
    this.total = files.length;
    this.allFiles = files;
    this.files = files.slice(0, this.settings.limits.files);
    this.stagedCount = files.filter((f) => f.staged).length;
    this.conflictPaths = files.filter((f) => f.conflict).map((f) => f.path);
    this.conflicts = this.conflictPaths.length > 0;
    this.error = null;
  },

  watch(root, cx) {
    if (checking() || this.on || this.watchState?.root === root) return;
    const state = { root, request: watchFolder(root) };
    this.watchState = state;
    this.watched = root;
    cx.spawn(async (cx) => {
      try {
        while (this.watchState === state) {
          const paths = await state.request;
          if (this.watchState !== state) return;
          state.request = watchFolder(root);
          if (window()?.active === false) {
            this.changed = true;
            this.changedAt = Date.now();
            continue;
          }
          const git = (args) => this.git(args, root, null);
          if (await batchMatters(git, paths, root)) {
            this.refresh(cx, { minAt: Date.now() });
          }
        }
      } catch {
        if (this.watchState === state) this.stopWatching();
      }
    });
  },

  stopWatching() {
    const state = this.watchState;
    this.watchState = null;
    this.watched = null;
    state?.request?.cancel();
  },

  indexArgs(action, path) {
    const literal = ["--literal-pathspecs"];
    if (action === "stage") return [...literal, "add", "--", path];
    if (this.hasHead) return [...literal, "reset", "-q", "HEAD", "--", path];
    return [...literal, "rm", "--cached", "-r", "-f", "--", path];
  },

  bulkIndexCommands(action) {
    const stage = action === "stage";
    if (!this.conflicts) {
      if (stage) return [["add", "-A"]];
      if (this.hasHead) return [["--literal-pathspecs", "reset", "-q", "HEAD", "--", "."]];
      return [["--literal-pathspecs", "rm", "--cached", "-r", "-f", "--", "."]];
    }
    const wanted = this.allFiles.filter((f) => !f.conflict && (stage ? f.unstaged : f.staged));
    const commands = [];
    for (let i = 0; i < wanted.length; i += BULK_PATHS) {
      const paths = wanted.slice(i, i + BULK_PATHS).map((f) => f.path);
      commands.push(stage ? ["--literal-pathspecs", "add", "--", ...paths] : ["--literal-pathspecs", "reset", "-q", "HEAD", "--", ...paths]);
    }
    return commands;
  },

  indexAction(action, path, cx) {
    if (!this.root || this.busy || this.contextKey() !== this.context) return;
    const commands = path ? [this.indexArgs(action, path)] : this.bulkIndexCommands(action);
    const root = this.root;
    const on = this.on;
    this.busy = true;
    this.note = null;
    if (path) {
      const stage = action === "stage";
      const target = this.files.find((f) => f.path === path);
      if (target && !target.conflict) {
        const emptyStats = { add: 0, del: 0 };
        const pickStats = (primary, fallback) => (primary?.add || primary?.del ? primary : fallback);
        this.files = this.files.map((f) => {
          if (f.path !== path) return f;
          return {
            ...f,
            staged: stage,
            unstaged: !stage,
            fresh: false,
            stagedStatus: stage ? f.stagedStatus || f.unstagedStatus || f.status : "",
            unstagedStatus: !stage ? f.unstagedStatus || f.stagedStatus || f.status : "",
            stagedStats: stage ? pickStats(f.stagedStats, f.unstagedStats) : emptyStats,
            unstagedStats: !stage ? pickStats(f.unstagedStats, f.stagedStats) : emptyStats,
          };
        });
        this.stagedCount = this.files.filter((f) => f.staged).length;
      }
    }
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        for (const args of commands) {
          const result = await this.git(args, root, on);
          if (result.code !== 0) throw Error((result.stderr || result.stdout).trim());
        }
        this.reload = Date.now();
        setShared("awsome-changes.reload", { root, on: on ?? null, at: this.reload });
      } catch (error) {
        this.note = `${action === "stage" ? "Stage" : "Unstage"} failed: ${error.message}`;
      } finally {
        this.busy = false;
        this.refresh(cx, { force: true });
        this.drainAfterGit();
        cx.notify();
      }
    });
  },

  resetCommits() {
    this.commits = [];
    this.graph = { rows: [], width: 1 };
    this.remoteHead = null;
    this.behind = 0;
    this.commitsDone = false;
    this.commitsLoading = false;
    this.commitsError = null;
    this.selectedCommit = null;
    this.commitFiles = [];
    this.commitFilesLoading = false;
    this.commitFilesError = null;
    this.commitsToken = (this.commitsToken ?? 0) + 1;
    this.commitToken = (this.commitToken ?? 0) + 1;
  },

  loadCommits(cx, more = false) {
    if (this.commitsLoading || !this.root) return;
    if (!this.hasHead) {
      this.commitsDone = true;
      return;
    }
    const context = this.context;
    const token = ++this.commitsToken;
    const isStale = () => token !== this.commitsToken || !this.isCurrent(context);
    const pageSize = COMMITS_PER_PAGE;
    const count = more ? pageSize : Math.max(pageSize, this.commits.length);
    const skip = more ? this.commits.length : 0;
    const git = (args) => this.git(args);

    this.commitsLoading = true;
    if (!more) {
      cx.timer.after(SLOW_REFRESH_MS, (cx) => {
        if (token === this.commitsToken && this.commitsLoading) this.startRefreshSpin(cx);
      });
    }
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const page = await readLog(git, count, skip, this.historyRevs());
        if (isStale()) return;
        if (!more) {
          const behind = await readBehind(git, this.committed);
          const remoteHead = await readRemoteHead(git, this.committed);
          if (isStale()) return;
          this.behind = behind;
          this.remoteHead = remoteHead;
        }
        this.commits = more ? [...this.commits, ...page] : page;

        if (this.historyView === "graph") this.graph = layoutLanes(this.commits);
        this.commitsDone = page.length < count;
        this.commitsError = null;
      } catch (error) {
        if (token === this.commitsToken) this.commitsError = error.message;
      } finally {
        if (token === this.commitsToken) {
          this.commitsLoading = false;
          cx.notify();
        }
      }
    });
  },

  setCommitMode(mode, cx) {
    if (!this.input || !this.root || this.busy || this.contextKey() !== this.context || (mode === "amend" && !this.hasHead)) return;

    if (mode === "commit" && this.amendLoaded && this.message === this.amendLoaded) {
      this.message = "";
      this.input.set_value("");
    }
    this.amendLoaded = null;
    this.commitMode = mode;
    this.commitMenuOpen = false;
    this.note = null;
    this.amendHead = null;
    const token = ++this.amendToken;
    this.amendLoading = mode === "amend";
    cx.notify();
    if (mode !== "amend") return;
    const { context, root, on } = this;
    const revision = this.messageRevision;
    cx.spawn(async (cx) => {
      try {
        const result = await this.git(["log", "-1", "--format=%H%x00%B"], root, on);
        if (token !== this.amendToken || !this.isCurrent(context)) return;
        if (result.code !== 0) throw Error((result.stderr || result.stdout).trim());
        const separator = result.stdout.indexOf("\0");
        const head = result.stdout.slice(0, separator);
        if (separator < 0 || !/^[0-9a-f]{40,64}$/i.test(head)) throw Error("Cannot read the latest commit.");
        this.amendHead = head;

        if (!this.message.trim() && this.messageRevision === revision) {
          this.message = result.stdout.slice(separator + 1).trimEnd();
          this.input.set_value(this.message);
          this.amendLoaded = this.message;
        }
      } catch (error) {
        if (token === this.amendToken && this.isCurrent(context)) this.note = `Cannot prepare amend: ${error.message}`;
      } finally {
        if (token === this.amendToken) {
          this.amendLoading = false;
          cx.notify();
        }
      }
    });
  },

  commitBlocker() {
    if (this.canCommit() || this.busy || this.loading) return null;
    if (this.conflicts) return "Resolve conflicts first";
    if (this.commitMode !== "amend" && !this.stagedCount && !this.smartCommit()) return "Stage changes first";
    if (!this.message.trim()) return "Enter a commit message";
    return null;
  },

  canCommit() {
    if (!this.input || !this.message.trim() || !this.root || this.busy || this.loading || this.conflicts || this.contextKey() !== this.context) return false;

    return Boolean(this.commitMode === "amend" ? this.hasHead && this.amendHead && !this.amendLoading : this.stagedCount || this.smartCommit());
  },

  commit(cx, after = null, { stageAll = false } = {}) {
    if (!this.canCommit()) return;
    const { root, on, context } = this;
    const draft = this.message;
    const amend = this.commitMode === "amend";
    const expected = this.amendHead;
    this.busy = true;
    this.operation = amend ? "amend" : "commit";
    this.commitMenuOpen = false;
    this.note = null;
    cx.notify();
    cx.spawn(async (cx) => {
      let committing = false;
      let failure = null;
      let headChanged = false;
      try {
        if (amend) {
          const head = await this.git(["rev-parse", "--verify", "HEAD"], root, on);
          if (head.code !== 0) {
            failure = head;
            throw Error("Git rev-parse failed");
          }
          if (head.stdout.trim() !== expected) {
            headChanged = true;
            throw Error("The latest commit changed. Choose Amend again before retrying.");
          }
        }

        if (stageAll) {
          const add = await this.git(["add", "-A"], root, on);
          if (add.code !== 0) {
            failure = add;
            throw Error("Git add failed");
          }
        }
        committing = true;
        const result = await this.git(["commit", ...(amend ? ["--amend"] : []), "-m", draft.trim()], root, on, { timeout: 600000 });
        if (result.code !== 0) {
          failure = result;
          throw Error("Git commit failed");
        }
        this.reload = Date.now();
        setShared("awsome-changes.reload", { root, on: on ?? null, at: this.reload });
        if (this.isCurrent(context)) {
          if (this.message === draft) {
            this.message = "";
            this.input.set_value("");
          }
          this.commitMode = "commit";
          this.amendHead = null;
          this.saveDraft();
          if (after) this.afterGit(() => (after === "push" ? this.pushNow(cx) : this.askSync(cx)), cx);
        }
      } catch (error) {
        if (this.isCurrent(context)) {
          const op = amend ? "Amend" : "Commit";
          const timedOut = committing && /took longer than|timed out/i.test(error.message);
          const result = failure ?? { code: 1, stdout: "", stderr: "", timedOut };
          notify(headChanged ? { title: "Amend failed", body: "Commit changed. Choose Amend again.", level: "error" } : commitFailureNotification(op, result));
        }
      } finally {
        this.busy = false;
        this.operation = null;
        this.refresh(cx, { force: true });
        this.drainAfterGit();
        cx.notify();
      }
    });
  },

  historyRevs() {
    if (this.historyView !== "graph") return [];
    if (this.range === "all") return ["--branches", "--remotes", "--tags", "HEAD"];
    return this.committed ? ["HEAD", this.committed.ref] : ["HEAD"];
  },

  setHistoryView(view, cx) {
    this.historyView = view;
    localStorage.setItem("commit-view", view);
    this.resetCommits();
    this.loadCommits(cx);
    cx.notify();
  },

  setRange(range, cx) {
    this.range = range;
    localStorage.setItem("commit-range", range);
    this.resetCommits();
    this.loadCommits(cx);
    cx.notify();
  },

  closeCommit(cx) {
    this.selectedCommit = null;
    this.commitToken++;
    cx.notify();
  },

  openCommit(commit, cx) {
    this.focus.focus();
    if (this.selectedCommit?.hash === commit.hash) {
      this.closeCommit(cx);
      return;
    }

    if (this.collapsed.delete("h-detail")) localStorage.setItem("collapsed", JSON.stringify([...this.collapsed]));
    this.selectedCommit = commit;
    this.loadCommitFiles(commit, cx);
  },

  loadCommitFiles(commit, cx) {
    const context = this.context;
    const token = ++this.commitToken;
    this.commitFiles = [];
    this.commitFilesError = null;
    this.commitFilesLoading = true;
    this.commitFilesSlow = false;
    cx.timer.after(300, (cx) => {
      if (token !== this.commitToken || !this.commitFilesLoading) return;
      this.commitFilesSlow = true;
      cx.notify();
    });
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const files = await readCommitFiles((args) => this.git(args), commit.hash, commit.stashRef ?? null);
        if (token !== this.commitToken || !this.isCurrent(context)) return;
        this.commitFiles = files;
      } catch (error) {
        if (token === this.commitToken) this.commitFilesError = error.message;
      } finally {
        if (token === this.commitToken) {
          this.commitFilesLoading = false;
          cx.notify();
        }
      }
    });
  },

  nextRepoWithChanges(cx) {
    const all = spaces();
    const active = all.find((s) => s.active);
    const candidates = orderSpacesAfter(all, active?.id);
    if (!candidates.length) {
      notify({ title: "No other repository has changes", level: "info", timeout: 2000 });
      return;
    }
    cx.spawn(async () => {
      const results = await Promise.all(
        candidates.map(async (s) => {
          const r = await this.git(["status", "--porcelain=v1"], s.folder, s.machine ?? null, { timeout: 5000 }).catch(() => null);
          return r?.code === 0 && Boolean(r.stdout.trim()) ? s : null;
        }),
      );
      const hit = results.find(Boolean);
      if (hit) run("space.select", { id: hit.id });
      else notify({ title: "No other repository has changes", level: "info", timeout: 2000 });
    });
  },
};
