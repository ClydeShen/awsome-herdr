import { View } from "gpui-kit";
import { TextareaState } from "gpui-base";
import { props, shared, setShared, nextCommand, layout, run, notify, closeOverlay, checking, window } from "herdr";
import { later as runLater } from "./later.js";
import { newRequests } from "./request-queue.js";
import { loadSettings, duration } from "./settings.js";
import { createLru } from "./git/diff-cache.js";
import { followFileIcons, stopFileIcons } from "./file-icons.js";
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

const DEFAULT_SETTINGS = {
  refresh: { status: "10s" },
  limits: { files: 200, diff_lines: 1500, line_length: 4000, commits_per_page: 50 },
  panel: { toggle: false },
  confirm: { discard: true },
  discard: { snapshot: true },

  sync: { confirm: true },
  push: { confirmPublish: true },
  fetch: { auto: true, period: "3m" },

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

    if (p.pane) {
      this.mode = "pane-header";
      this.hovered = false;
      this.initReviewPopover(cx);
      if (!checking()) this.hydrateComments();
      return;
    }

    if (p.ask) {
      this.mode = "ask";
      this.ask = p.ask;
      this.askDontAsk = false;
      this.menuHandle = cx.focus_handle();
      this.menuHandle.focus();
      return;
    }

    if (p.more) {
      this.mode = "more";
      this.more = p.more;
      this.moreState = { at: -1, open: null, subAt: -1 };
      this.menuHandle = cx.focus_handle();
      this.menuHandle.focus();
      return;
    }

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

    if (p.menu) {
      this.mode = "menu";
      this.menu = p.menu;
      this.menuHandle = cx.focus_handle();
      this.menuHandle.focus();
      this.at = -1;
      return;
    }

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

    this.focus = cx.focus_handle();
    this.historyView = localStorage.getItem("commit-view") === "graph" ? "graph" : "list";
    this.range = localStorage.getItem("commit-range") === "all" ? "all" : "current";
    this.hoverKey = null;

    this.rowActionAt = shared("awsome-changes.row-action")?.at;
    this.handledRequests = {};
    this.closedFlag = false;
    this.closed = new Set();
    this.collapsed = new Set(savedCollapsed());
    this.files = [];
    this.rows = [];
    this.diffScrollX = 0;
    this.diffHScrollDrag = null;
    this.diffHScrollHover = false;
    this.resultScrollX = 0;
    this.resultViewportWidth = 600;
    this.resultHScrollDrag = null;
    this.resultHScrollHover = false;
    this.diffToken = 0;
    this.refreshToken = 0;

    this.pollBase = this.pollEvery = STATUS_POLL_MS;
    this.resetCommits();
    if (this.mode === "sidebar") this.initCommitBox(cx);
    if (this.mode === "diff") {
      this.diffCache = createLru(20);
      this.initDiffReview();
      this.initReviewPopover(cx);
    }

    if (checking()) return;
    if (this.mode === "sidebar" || this.mode === "diff") this.hydrateComments();
    this.restoreDiffSelection(p);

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
    this.closedFlag = true;
    this.pollTimer?.cancel();
    this.pollTimer = null;
    stopFileIcons(this);
    this.stopWatching();
  }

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

    this.replaced = null;
    this.makeInput(localStorage.getItem("draft") ?? "");
    this.message = this.input.value();
  }

  makeInput(value) {
    this.inputBranch = this.branch ?? null;
    const keys = window()?.platform === "macos" ? "Cmd+Enter" : "Ctrl+Enter";
    this.input = TextareaState.new({ placeholder: `Commit message (${keys})`, rows: 4, value });
    this.input.on("change", (_e, cx) => {
      this.message = this.input.value();
      this.messageRevision++;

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

  applySettings(cx) {
    cx.spawn(async (cx) => {
      const { settings, problems } = await loadSettings("awsome-changes", DEFAULT_SETTINGS);
      for (const problem of problems) console.warn(`awsome-changes mod.json settings: ${problem}`);

      for (const key of Object.keys(settings.limits)) {
        const valid = settings.limits[key] > 0;
        if (!valid) settings.limits[key] = DEFAULT_SETTINGS.limits[key];
      }
      this.settings = settings;

      this.pollBase = Math.max(1000, duration(settings.refresh.status, STATUS_POLL_MS));
      this.pollEvery = this.pollBase;
      this.schedulePoll(cx);
      cx.notify();
    });
  }

  command(command, cx) {
    if (command === "refresh") this.refreshAll(cx);
    if (command === "nextRepo" && this.mode === "sidebar") this.nextRepoWithChanges(cx);
    if (command === "changes" || command === "commit") this.setTab(command, cx);
    if (command === "flat" || command === "tree") this.setView(command, cx);
    if (command === "inline" || command === "split") this.setDiffLayout(command, cx);
    if (command === "history-list" || command === "history-graph") this.setHistoryView(command.slice("history-".length), cx);

    if (command === "check-open:row" && this.mode === "sidebar") {
      const file = this.files[0];
      if (file) this.openRowMenu(file, file.staged ? "staged" : "unstaged", `file:check:${file.path}`, cx);
    }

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

  schedulePoll(cx) {
    if (this.closedFlag) return;
    this.pollTimer?.cancel();
    this.pollTimer = cx.timer.after(this.pollEvery, (cx) => {
      this.pollTimer = null;
      if (this.closedFlag) return;
      if (window()?.active !== false) {
        this.autoFetchIfDue(cx);
        const minAt = this.changed ? this.changedAt || Date.now() : 0;
        this.changed = false;
        this.refresh(cx, { minAt });
      }
      this.schedulePoll(cx);
    });
  }

  follow(cx) {
    const active = window()?.active !== false;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (refocused) {
      this.later(
        cx,
        (cx) => {
          this.autoFetchIfDue(cx);
          const minAt = this.changed ? this.changedAt || Date.now() : 0;
          this.changed = false;
          this.refresh(cx, { minAt });
        },
        "refocusPending",
      );
    }
    this.followStatusBar(cx);
    const style = shared("awsome-changes.diff-layout");
    if (style && style !== this.diffLayout) {
      this.diffLayout = style;
      this.later(cx, () => localStorage.setItem("diff-layout", this.diffLayout), "layoutPending");
    }
    if (this.contextKey() !== this.context) this.later(cx, (cx) => this.refresh(cx), "refreshPending");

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
      for (const req of newRequests(shared("awsome-changes.requests"), this.handledRequests, this.startedAt)) {
        if (req.kind === "openDiff") this.later(cx, (cx) => this.handleOpenDiffRequest(req, cx), "requestPending");
        if (req.kind === "checkout") this.later(cx, (cx) => this.openCheckoutPicker(cx), "checkoutAskPending");
      }
    }
    if (this.mode === "diff") {
      if (this.selectionChanged()) this.later(cx, (cx) => this.syncSelection(cx), "selectionPending");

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

  later(cx, fn, flag) {
    runLater(this, cx, fn, flag);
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
