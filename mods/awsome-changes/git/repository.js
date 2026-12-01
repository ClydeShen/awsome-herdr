// The mod's Git state: following the repository, changing the index, history,
// commit and amend. The reads themselves are in git-reads.js.
import { spaces, panes, focused, exec, watchFolder, shared, setShared, checking, notify, run } from "herdr";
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
import { layoutLanes, orderSpacesAfter } from "./model.js";
import { commitFailureNotification } from "./ops.js";
import { sharedScanCache, sharedTopCache } from "./repo-cache.js";

// Reads must not take optional index locks or start fsmonitor helpers.
const READ_ONLY = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const BULK_PATHS = 200; // Per command, to stay under the system's argument limit.
const SLOW_REFRESH_MS = 800;

// The active terminal's folder, or the repository saved for our own diff tab,
// since a mod pane has no terminal folder.
function activeLocation() {
  const space = spaces().find((s) => s.active);
  const tab = space?.tabs?.find((t) => t.active)?.id;
  const candidates = panes().filter((p) => p.tab === tab && p.cwd);
  if (!candidates.length && panes().some((p) => p.tab === tab && p.mod === "awsome-changes")) {
    const source = (shared("awsome-changes.diff-tabs") ?? {})[space?.id]?.source;
    if (source) return source;
  }
  return {
    cwd: candidates.find((p) => p.focused)?.cwd ?? candidates[0]?.cwd ?? focused()?.cwd ?? space?.folder,
    on: space?.machine ?? null,
  };
}

export const gitMethods = {
  // ── Repository ────────────────────────────────────────────────────────────

  location() {
    if (this.mode === "diff") return (shared("awsome-changes.diff-tabs") ?? {})[this.diffSpace]?.source ?? this.source ?? activeLocation();
    return this.source ?? activeLocation();
  },

  // Both folder and machine: the same path on two machines is two repositories.
  contextKey() {
    return JSON.stringify(this.location());
  },

  git(args, root = this.root, on = this.on, options = {}) {
    return exec("git", [...READ_ONLY, ...args], { cwd: root, on, ...options });
  },

  // A slow read may finish after the person moved to another repository.
  isCurrent(context) {
    return context === this.contextKey();
  },

  refresh(cx, options = {}) {
    if (checking()) return;
    const { cwd, on } = this.location();
    const context = this.contextKey();
    if (options.force) sharedScanCache.invalidate(context);
    // A folder switch starts at once, even over a read still running: that read's result is
    // dropped by the context check, and only the newest read clears the loading flag.
    const moved = context !== this.context;
    if (moved) {
      this.startNewContext(context);
      this.refreshAgain = false;
    }
    if (!cwd) return;
    // A request during a read is kept, not lost: the read's end starts one more refresh.
    if (!moved && (this.loading || this.busy)) {
      if (this.loading) this.refreshAgain = true;
      return;
    }

    const token = ++this.refreshToken;
    const started = Date.now();
    this.loading = true;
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
        // How long the Git work took sets the status poll's pace (main.js pollIfDue).
        const took = Date.now() - started;
        this.pollEvery = Math.max(this.pollBase, took < 500 ? 0 : Math.min(60000, 5 * took));
        if (token === this.refreshToken) {
          this.loading = false;
          if (this.refreshAgain) {
            this.refreshAgain = false;
            this.refresh(cx);
          }
        }
        cx.notify();
      }
    });
  },

  // Forget everything about the last repository, including diffs still loading.
  startNewContext(context) {
    this.context = context;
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
    this.diffToken++;
    this.selection = null;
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

  async scanSidebarRepository(cwd, on, context) {
    const root = await this.resolveRoot(cwd, on, context);
    if (!root) return { notRepo: true };
    const git = (args) => this.git(args, root, on);
    const status = await readStatus(git);
    let gitDir = this.root === root ? this.gitDir : null;
    if (!gitDir) {
      const dir = await git(["rev-parse", "--absolute-git-dir"]);
      gitDir = dir.code === 0 ? dir.stdout.trim() : null;
    }
    const [inProgress, committed, branchInfo, stashes, remotes] = await Promise.all([
      readInProgress(gitDir, on),
      readCommitted(git, this.committed, this.settings.limits.files),
      readBranchAndRepo(git),
      readStashes(git),
      status.branchInfo?.upstream ? null : readRemotes(git),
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
      const snapshot = await sharedScanCache.coalesce(context, () => this.scanSidebarRepository(cwd, on, context));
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
      return;
    }

    const git = (args) => this.git(args, root, on);
    const status = await readStatus(git);
    if (!this.isCurrent(context)) return;
    this.storeStatus(root, on, status);
    this.watch(root, cx);
    this.syncSelection(cx);
    if (this.path && !this.diffLoading) this.loadDiff(cx);
  },

  // The file and scope a diff copy shows, as syncSelection will set them next.
  shownFile() {
    const selected = (shared("awsome-changes.diff-tabs") ?? {})[this.diffSpace]?.selection;
    if (selected && selected.context === this.context) return { path: selected.path, scope: selected.scope };
    return { path: this.path ?? null, scope: this.scope };
  },

  // A diff copy keeps the one file it shows; `files` holds that file, or nothing.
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

  // Remote repositories rely on the poll: watchFolder is local only.
  watch(root, cx) {
    if (checking() || this.on || this.watchState?.root === root) return;
    const state = { root, request: watchFolder(root) };
    this.watchState = state;
    this.watched = root;
    cx.spawn(async () => {
      try {
        while (this.watchState === state) {
          const paths = await state.request;
          if (this.watchState !== state) return;
          state.request = watchFolder(root);
          // A change is only marked: the poll's tick reads once for a whole burst, and not while
          // the window is inactive (as Herdr's own Changes does; main.js pollIfDue).
          const git = (args) => this.git(args, root, null);
          if (await batchMatters(git, paths, root)) {
            this.changed = true;
            this.changedAt = Date.now();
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
    state?.request?.cancel?.();
  },

  // ── Stage and unstage ─────────────────────────────────────────────────────

  // Never touches working files. Before the first commit there is no HEAD to
  // reset to. Literal pathspecs keep names such as [a].txt from being patterns.
  // With no path, it acts on the whole repository, including files past the list
  // limit, but never on a conflict: staging one would mark it resolved with its
  // markers still in, and unstaging would throw away Git's record of the conflict.
  indexArgs(action, path) {
    const literal = ["--literal-pathspecs"];
    if (action === "stage") return [...literal, "add", "--", path];
    if (this.hasHead) return [...literal, "reset", "-q", "HEAD", "--", path];
    return [...literal, "rm", "--cached", "-r", "-f", "--", path];
  },

  // The commands for Stage all or Unstage all. Git's exclude pathspecs don't stop
  // `add -A` from resolving a conflict, so during a merge they name each file.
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
        this.files = this.files.map((f) => (f.path === path ? { ...f, staged: stage, unstaged: !stage, fresh: false } : f));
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

  // ── History ───────────────────────────────────────────────────────────────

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

  // `more` appends the next page; otherwise this reloads the pages already shown.
  loadCommits(cx, more = false) {
    if (this.commitsLoading || !this.root) return;
    if (!this.hasHead) {
      this.commitsDone = true;
      return;
    }
    const context = this.context;
    const token = ++this.commitsToken;
    const isStale = () => token !== this.commitsToken || !this.isCurrent(context);
    const pageSize = this.settings.limits.commits_per_page;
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
        // Every page re-runs the layout over all loaded commits, so lanes continue across pages.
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

  // ── Commit and amend ──────────────────────────────────────────────────────

  setCommitMode(mode, cx) {
    if (!this.input || !this.root || this.busy || this.contextKey() !== this.context || (mode === "amend" && !this.hasHead)) return;
    // Leaving Amend takes back the message it loaded, unless it was edited.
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
        // Never replace a draft, or one edited while this read was running.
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

  // Why Commit can't run now, for its tooltip (§4.5); null while it can, or while busy.
  commitBlocker() {
    if (this.canCommit() || this.busy || this.loading) return null;
    if (this.conflicts) return "Resolve conflicts first";
    if (this.commitMode !== "amend" && !this.stagedCount && !this.smartCommit()) return "Stage changes first";
    if (!this.message.trim()) return "Enter a commit message";
    return null;
  },

  canCommit() {
    if (!this.input || !this.message.trim() || !this.root || this.busy || this.loading || this.conflicts || this.contextKey() !== this.context) return false;
    // A message-only amend is valid; a new commit needs something staged.
    return Boolean(this.commitMode === "amend" ? this.hasHead && this.amendHead && !this.amendLoading : this.stagedCount || this.smartCommit());
  },

  // Both use the index as it is, never `-a`. A failure keeps the draft, and a
  // success keeps anything typed while it ran. `after`: "push" or "sync" runs next (§4.11 section 4).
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
          // Another tool may have moved HEAD since Amend was chosen.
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
        // Smart commit (§4.11 section 4): everything is staged first, new files too.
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

  // What the history walks (§4.6a): the list reads HEAD; the graph adds the upstream, or every
  // branch, remote and tag (not --all, which would draw the stash).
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

  // A click shows a commit's details under the list; a second click on it closes them.
  openCommit(commit, cx) {
    this.focus.focus();
    if (this.selectedCommit?.hash === commit.hash) {
      this.closeCommit(cx);
      return;
    }
    // Picking a commit asks to see it: a folded Details block opens again.
    if (this.collapsed.delete("h-detail")) localStorage.setItem("collapsed", JSON.stringify([...this.collapsed]));
    this.selectedCommit = commit;
    this.loadCommitFiles(commit, cx);
  },

  // The files a commit changed. Loading… shows only after 300ms (§4.5b B1), so a quick read
  // doesn't flash it; Retry after an error comes back here.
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
