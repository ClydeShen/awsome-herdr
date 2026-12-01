// Awsome Changes: a Git sidebar, and the diff tab it opens in the centre. One
// class plays both roles; shared("awsome-changes.*") connects the copies.
// The class is built from separate files, so a method used here may live in any of:
//   git/repository.js   following the repository, the index, history, commit and amend
//   views/sidebar.js    the tabs, options menu, file groups and commit views
//   views/diff.js       opening a file in the centre tab, reading it, and drawing it
//   views/pane-header.js  the header row above a pane
// git/reads.js reads from Git, git/model.js parses its output, views/ui.js holds every look
// but the token colours: syntax.js colours a diff's code, and Awsome Viewer has the same file.
import { View } from "gpui-kit";
import { TextareaState } from "gpui-base";
import { props, shared, setShared, nextCommand, layout, run, notify, closeOverlay, checking, window } from "herdr";
import { loadSettings, duration } from "./settings.js";
import { createLru } from "./git/diff-cache.js";
import { followFileIcons } from "./file-icons.js";
import { panelCommands } from "./panel.js";
import { gitMethods } from "./git/repository.js";
import { sidebarMethods } from "./views/sidebar.js";
import { sidebarHeaderMethods } from "./views/sidebar-header.js";
import { changesListMethods } from "./views/changes-list.js";
import { commitBoxMethods } from "./views/commit-box.js";
import { historyCommitsMethods } from "./views/history-commits.js";
import { commitDetailsMethods } from "./views/commit-details.js";
import { rowActionMethods } from "./views/row-actions.js";
import { diffMethods } from "./views/diff.js";
import { diffConflictMethods } from "./views/diff-conflict.js";
import { diffReviewMethods } from "./views/diff-review.js";
import { reviewPopoverMethods } from "./views/review-popover.js";
import { paneHeaderMethods } from "./views/pane-header.js";
import { discardMethods } from "./git/discard.js";
import { conflictOpsMethods } from "./git/conflict-ops.js";
import { branchOpsMethods } from "./git/branch-ops.js";
import { remoteOpsMethods } from "./git/remote-ops.js";
import { gitMenuMethods } from "./views/git-menus.js";
import { gitPickerMethods } from "./views/git-pickers.js";
import { commitGenerateMethods } from "./views/commit-generate.js";

const STATUS_POLL_MS = 10000;
// Preferences a person may change in the installed mod.json under `settings`.
const DEFAULT_SETTINGS = {
  refresh: { status: "10s" },
  limits: { files: 200, diff_lines: 1500, line_length: 4000, commits_per_page: 50 },
  default: { view: "tree", diff: "inline", history: "list" },
  panel: { toggle: false },
  confirm: { discard: true },
  discard: { snapshot: true },
  // §4.11: the confirmations of Sync and Publish, and the automatic fetch (user 2026-11-29: on).
  sync: { confirm: true },
  push: { confirmPublish: true },
  fetch: { auto: true, period: "3m" },
  // §4.11 sections 4, 7, 8: smart commit, and the agent that writes commit messages.
  commit: { stageAll: "ask", instructionText: "", instructionFiles: [], agent: "auto", command: "", timeout: "60s" },
};

function savedCollapsed() {
  try {
    const saved = JSON.parse(localStorage.getItem("collapsed") ?? "[]");
    return Array.isArray(saved) ? saved.filter((scope) => typeof scope === "string") : [];
  } catch {
    return [];
  }
}

class AwsomeChanges extends View {
  init(given, cx) {
    const p = props() ?? given ?? {};
    // Herdr hands a pane header its pane. One copy runs per pane, so it reads no Git.
    if (p.pane) {
      this.mode = "pane-header";
      this.hovered = false;
      this.initReviewPopover(cx);
      if (!checking()) this.hydrateComments();
      return;
    }
    // A confirmation (discard, sync, publish, …): this mod opened again as a dialog (the shared confirm.js).
    if (p.ask) {
      this.mode = "ask";
      this.ask = p.ask;
      this.askDontAsk = false;
      this.menuHandle = cx.focus_handle();
      this.menuHandle.focus();
      return;
    }
    // The More actions menu (§4.11 section 2): a popup copy, with submenus.
    if (p.more) {
      this.mode = "more";
      this.more = p.more;
      this.moreState = { at: -1, open: null, subAt: -1 };
      this.menuHandle = cx.focus_handle();
      this.menuHandle.focus();
      return;
    }
    // A picker or an input of the Git operations (§4.11 section 6): a dialog copy.
    if (p.pick) {
      this.mode = "pick";
      this.initPickCopy(p.pick);
      return;
    }
    if (p.input) {
      this.mode = "input";
      this.initInputCopy(p.input, cx);
      return;
    }
    // A row's right-click menu: this mod opened again as a popup (as Awsome Files does).
    if (p.menu) {
      this.mode = "menu";
      this.menu = p.menu;
      this.menuHandle = cx.focus_handle();
      this.menuHandle.focus();
      this.at = -1;
      return;
    }
    // A History commit's right-click menu (§4.11b): a popup copy.
    if (p.commitMenu) {
      this.mode = "commit-menu";
      this.commitMenu = p.commitMenu;
      this.menuHandle = cx.focus_handle();
      this.menuHandle.focus();
      this.at = -1;
      return;
    }
    if (p.stashMenu) {
      this.mode = "stash-menu";
      this.stashMenu = p.stashMenu;
      this.menuHandle = cx.focus_handle();
      this.menuHandle.focus();
      this.at = -1;
      return;
    }
    if (p.commitFileMenu) {
      this.mode = "commit-file-menu";
      this.commitFileMenu = p.commitFileMenu;
      this.menuHandle = cx.focus_handle();
      this.menuHandle.focus();
      this.at = -1;
      return;
    }
    if (p.overlay) {
      this.mode = "panel-key";
      if (!checking()) this.runPanelKey(p.overlay, cx);
      return;
    }
    this.mode = p.mode ?? "sidebar";
    // Clicks and requests older than this copy are not acted on (§4.11 section 3).
    this.startedAt = Date.now();
    this.diffSpace = p.space;
    this.source = p.source;
    this.settings = DEFAULT_SETTINGS;
    this.tab = localStorage.getItem("tab") === "commit" ? "commit" : "changes";
    this.view = localStorage.getItem("view") === "flat" ? "flat" : "tree";
    this.diffLayout = shared("awsome-changes.diff-layout") ?? (localStorage.getItem("diff-layout") === "split" ? "split" : "inline");
    if (this.mode === "sidebar" && shared("awsome-changes.diff-layout") !== this.diffLayout) {
      setShared("awsome-changes.diff-layout", this.diffLayout);
    }
    // The panel's keyboard, for Esc on a commit's details (§4.6a).
    this.focus = cx.focus_handle();
    this.historyView = localStorage.getItem("commit-view") === "graph" ? "graph" : "list";
    this.range = localStorage.getItem("commit-range") === "all" ? "all" : "current";
    this.hoverKey = null;
    // A choice left in shared state from before a restart is never run again (a discard!).
    this.rowActionAt = shared("awsome-changes.row-action")?.at;
    this.seenRequest = Math.max(0, ...Object.values(shared("awsome-changes.requests") ?? {}).map((r) => r?.n ?? 0));
    this.wantMore = false;
    this.closed = new Set();
    this.collapsed = new Set(savedCollapsed());
    this.files = [];
    this.rows = [];
    this.splitOffset = 0;
    this.diffToken = 0;
    this.refreshToken = 0;
    // Until the settings load, the status poll runs at the default pace.
    this.pollBase = this.pollEvery = STATUS_POLL_MS;
    this.resetCommits();
    if (this.mode === "sidebar") this.initCommitBox(cx);
    if (this.mode === "sidebar") {
      const req = Object.values(shared("awsome-changes.requests") ?? {})
        .filter((r) => r?.kind === "openDiff" && r.n > this.seenRequest)
        .sort((a, b) => b.n - a.n)[0];
      if (req && !this.requestPending) {
        this.seenRequest = req.n;
        this.later(cx, (cx) => this.handleOpenDiffRequest(req, cx), "requestPending");
      }
    }
    if (this.mode === "diff") {
      this.diffCache = createLru(20);
      this.initDiffReview();
      this.initReviewPopover(cx);
    }

    if (checking()) return;
    if (this.mode === "sidebar" || this.mode === "diff") this.hydrateComments();
    this.restoreDiffSelection(p);
    // Awsome Tabs draws this on the diff tab.
    const modIcons = shared("mod-icons");
    if (modIcons?.["awsome-changes"] !== "mods/awsome-changes/icons/file.svg") {
      setShared("mod-icons", {
        ...modIcons,
        "awsome-changes": "mods/awsome-changes/icons/file.svg",
      });
    }
    followFileIcons(this, cx, { watch: this.mode === "sidebar" });
    this.applySettings(cx);
    cx.spawn(async (cx) => {
      for (;;) this.command(await nextCommand(), cx);
    });
    this.refresh(cx);
  }

  close() {
    this.stopWatching();
  }

  // `mod.open:awsome-changes` from a key. `<mod>.<command>` can't reach a hidden
  // panel, so a copy opens as an overlay for a moment and acts on the layout.
  runPanelKey(overlay, cx) {
    cx.spawn(async () => {
      try {
        const { settings } = await loadSettings("awsome-changes", DEFAULT_SETTINGS);
        const commands = panelCommands(layout(), "awsome-changes", settings.panel.toggle);
        if (commands) for (const [name, args] of commands) run(name, args);
        else notify({ title: "Awsome Changes isn't in this layout" });
      } finally {
        closeOverlay(overlay);
      }
    });
  }

  initCommitBox(cx) {
    this.message = "";
    this.messageRevision = 0;
    this.commitMode = "commit";
    this.commitMenuOpen = false;
    this.commitMenuFocus = cx.focus_handle();
    this.amendToken = 0;
    this.amendLoading = false;
    this.amendHead = null;
    this.typing = false;
    // What was typed survives a reload: writing mod.json reloads this mod (§4.11, Boundary).
    this.replaced = null;
    this.makeInput(localStorage.getItem("draft") ?? "");
    this.message = this.input.value();
  }

  // Enter makes a new line; Ctrl+Enter (macOS Cmd+Enter) commits. The placeholder names the
  // branch (docs/REQUIREMENTS.md §2.9), and a state can't change its placeholder, so a new branch
  // makes a new state that keeps what was typed.
  makeInput(value) {
    this.inputBranch = this.branch ?? null;
    const keys = window()?.platform === "macos" ? "Cmd+Enter" : "Ctrl+Enter";
    const on = this.inputBranch ? ` on ${this.inputBranch}` : "";
    this.input = TextareaState.new({ placeholder: `Message (${keys} to commit${on})`, rows: 4, value });
    this.input.on("change", (_e, cx) => {
      this.message = this.input.value();
      this.messageRevision++;
      // A message put in by Undo or Generate can come back with Ctrl+Z until the next edit.
      if (!this.putting) this.replaced = null;
      this.saveDraft();
      cx.notify();
    });
    this.input.on("focus", (_e, cx) => {
      this.typing = true;
      cx.notify();
    });
    this.input.on("blur", (_e, cx) => {
      this.typing = false;
      cx.notify();
    });
  }

  // Read the installed mod.json once, then start the status poll at its pace.
  // The view and diff defaults apply only where nothing was chosen before.
  applySettings(cx) {
    cx.spawn(async (cx) => {
      const { settings, problems } = await loadSettings("awsome-changes", DEFAULT_SETTINGS);
      for (const problem of problems) console.warn(`awsome-changes mod.json settings: ${problem}`);
      // A limit of zero would empty the panel, so it falls back like a bad value.
      for (const key of Object.keys(settings.limits)) {
        const valid = settings.limits[key] > 0;
        if (!valid) settings.limits[key] = DEFAULT_SETTINGS.limits[key];
      }
      this.settings = settings;
      if (localStorage.getItem("view") === null && ["tree", "flat"].includes(settings.default.view)) this.view = settings.default.view;
      if (localStorage.getItem("commit-view") === null && ["list", "graph"].includes(settings.default.history)) this.historyView = settings.default.history;
      if (this.mode === "sidebar" && localStorage.getItem("diff-layout") === null && ["inline", "split"].includes(settings.default.diff)) {
        this.diffLayout = settings.default.diff;
        setShared("awsome-changes.diff-layout", this.diffLayout);
      }
      // A floor, so a bare number read as milliseconds cannot spin Git. The setting is the base
      // pace; the timer only ticks, and pollIfDue starts a read when one is due.
      this.pollBase = Math.max(1000, duration(settings.refresh.status, STATUS_POLL_MS));
      this.pollEvery = this.pollBase;
      this.pollAt = Date.now() + this.pollEvery;
      cx.timer.every(500, (cx) => this.pollIfDue(cx));
      cx.notify();
    });
  }

  // `awsome-changes.<command>`, for keys.
  command(command, cx) {
    if (command === "refresh") this.refreshAll(cx);
    if (command === "nextRepo" && this.mode === "sidebar") this.nextRepoWithChanges(cx);
    if (command === "changes" || command === "commit") this.setTab(command, cx);
    if (command === "flat" || command === "tree") this.setView(command, cx);
    if (command === "inline" || command === "split") this.setDiffLayout(command, cx);
    if (command === "history-list" || command === "history-graph") this.setHistoryView(command.slice("history-".length), cx);
    // scripts/ui-open-check.py opens the row menu this way, for the first changed file (L7).
    if (command === "check-open:row" && this.mode === "sidebar") {
      const file = this.files[0];
      if (file) this.openRowMenu(file, file.staged ? "staged" : "unstaged", `file:check:${file.path}`, cx);
    }
    // For checks and screenshots: History with one commit's details (read-only).
    // `check-open:commit` picks the first merge (or the first commit); `check-open:commit:N` the Nth.
    if (command.startsWith("check-open:commit") && this.mode === "sidebar") {
      this.setTab("commit", cx);
      const index = Number(command.split(":")[2]);
      const pick = (cx, tries) => {
        const commit = Number.isInteger(index) ? this.commits[index] : (this.commits.find((c) => c.parents.length > 1) ?? this.commits[0]);
        if (commit) {
          if (this.selectedCommit?.hash !== commit.hash) this.openCommit(commit, cx);
        } else if (tries > 0) cx.timer.after(250, (cx) => pick(cx, tries - 1));
      };
      pick(cx, 20);
    }
    if (command.startsWith("open:")) {
      const file = this.files.find((f) => f.path === command.slice(5));
      if (file) this.pick(file, file.conflict ? "conflict" : file.unstaged ? "unstaged" : "staged", cx);
    }
  }

  // The status poll. Paused while the window is inactive; once it is active again, one read
  // catches up on what changed meanwhile (as the official changes mod does).
  pollIfDue(cx) {
    const active = window()?.active !== false;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!active) return;
    const now = Date.now();
    this.autoFetchIfDue(cx);
    if (!refocused && !this.changed && now < this.pollAt) return;
    const minAt = this.changed ? this.changedAt || now : 0;
    this.changed = false;
    this.pollAt = now + this.pollEvery;
    this.refresh(cx, { minAt });
  }

  // Runs first in render (views/sidebar.js), so every frame of a sidebar or diff copy follows
  // Herdr's live data. It only compares and sets fields; any work it finds is queued with later().
  // Each queued kind has a flag, so two renders before it runs queue it once.
  follow(cx) {
    this.followStatusBar(cx);
    const style = shared("awsome-changes.diff-layout");
    if (style && style !== this.diffLayout) {
      this.diffLayout = style;
      this.later(cx, () => localStorage.setItem("diff-layout", this.diffLayout), "layoutPending");
    }
    if (this.contextKey() !== this.context) this.later(cx, (cx) => this.refresh(cx), "refreshPending");
    // A row menu's choice, made in the popup copy, runs where the repository is.
    const action = shared("awsome-changes.row-action");
    if (action && action.at !== this.rowActionAt && !this.rowPending) {
      this.rowActionAt = action.at;
      const fresh = action.context === this.context && Date.now() - action.at < 10000;
      if (this.mode === "sidebar" && fresh) this.later(cx, (cx) => this.rowAction(action, cx), "rowPending");
      if (this.mode === "diff" && action.action === "review-discard-confirmed" && fresh) {
        this.later(cx, (cx) => this.handleReviewDiscardConfirm(cx), "rowPending");
      }
      if (this.mode === "diff" && action.action === "conflict-stage-confirmed" && fresh) {
        this.later(cx, (cx) => this.indexAction("stage", this.path, cx), "rowPending");
      }
    }
    const reload = shared("awsome-changes.reload");
    if (
      reload &&
      reload.at !== this.reload &&
      reload.root === this.root &&
      reload.on === (this.on ?? null) &&
      !this.loading &&
      !this.busy &&
      !this.refreshPending
    ) {
      this.reload = reload.at;
      this.later(cx, (cx) => this.refresh(cx, { force: true }), "refreshPending");
    }
    if (this.mode === "sidebar") {
      const req = Object.values(shared("awsome-changes.requests") ?? {})
        .filter((r) => r?.kind === "openDiff" && r.n > this.seenRequest)
        .sort((a, b) => b.n - a.n)[0];
      if (req && !this.requestPending) {
        this.seenRequest = req.n;
        this.later(cx, (cx) => this.handleOpenDiffRequest(req, cx), "requestPending");
      }
    }
    if (this.mode === "diff") {
      if (this.selectionChanged()) this.later(cx, (cx) => this.syncSelection(cx), "selectionPending");
      // Checked again when it runs: syncSelection may have loaded the diff already.
      if (this.root && this.path && this.shownFull !== this.fullFile())
        this.later(
          cx,
          (cx) => {
            if (this.root && this.path && this.shownFull !== this.fullFile()) this.loadDiff(cx);
          },
          "diffPending",
        );
      if (this.headChanged()) this.later(cx, () => this.publishHead(), "headPending");
    }
  }

  // Queues fn to run in its own task after this frame, then redraws. Work never starts in render.
  // With a flag name, a queued task is not queued again. The flag clears first, so fn reads what
  // changed while the task waited, and a throw in fn cannot leave the flag set.
  later(cx, fn, flag) {
    if (flag) {
      if (this[flag]) return;
      this[flag] = true;
    }
    cx.spawn(async (cx) => {
      await null;
      if (flag) this[flag] = false;
      try {
        fn(cx);
      } finally {
        cx.notify();
      }
    });
  }
}

Object.assign(
  AwsomeChanges.prototype,
  gitMethods,
  sidebarMethods,
  sidebarHeaderMethods,
  changesListMethods,
  commitBoxMethods,
  historyCommitsMethods,
  commitDetailsMethods,
  rowActionMethods,
  diffMethods,
  diffConflictMethods,
  diffReviewMethods,
  reviewPopoverMethods,
  paneHeaderMethods,
  discardMethods,
  conflictOpsMethods,
  branchOpsMethods,
  remoteOpsMethods,
  gitMenuMethods,
  gitPickerMethods,
  commitGenerateMethods,
);

export default AwsomeChanges;
