// The spaces list: right-aligned branches, nested worktrees and a PR status line.
// Repository facts follow each space's first terminal.
import { v_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, run, theme, shared, setShared, window, layout, checking } from "herdr";
import { PRStatusObserver, prPlaceKey } from "../git/pr-status.js";
import { checkoutFacts } from "../git/checkouts.js";
import { loadSettings } from "../settings.js";
import { DEFAULT_SETTINGS } from "../defaults.js";
import { findNode } from "./find-node.js";
import { TEXT } from "./ui.js";
import { groupMethods } from "./groups.js";
import { requestMethods } from "./requests.js";
import { later } from "../later.js";
import { AVATAR_COLORS } from "./spaces-shared.js";
import { gitMethods } from "./spaces-git.js";
import { orderMethods } from "./spaces-order.js";
import { listMethods } from "./spaces-list.js";
import { machineMethods } from "./spaces-machines.js";
import { prMethods } from "./spaces-pr.js";
import { rowMethods } from "./spaces-rows.js";

// The timers pause while the window is in the background, as the official mods' Git polls do
// (window()?.active; null during herdr-app check reads as in front). The first tick back catches up.
const inFront = () => window()?.active !== false;

// Which main space each space belongs to, for the agents block (see parentsOf).
const PARENTS = "awsome-sidebar.space-parents";

export class Spaces {
  // ── Lifecycle and refresh scheduling ──────────────────────────────────────

  init(_props, cx) {
    this.prObserver = new PRStatusObserver();
    this.settings = DEFAULT_SETTINGS;
    // Repository caches are keyed by [machine, folder], so equal paths on
    // different machines cannot share Git or PR state. null means not a repo.
    this.git = Object.create(null);
    this.checked = {}; // Checkout key -> last Git read time.
    this.unsure = new Set(); // Transient failures, eligible for retry.
    this.pending = new Set(); // Deduplicated queue for the single Git reader.

    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // Space ID -> checkout key at the previous refresh.
    this.watching = new Map(); // local repos' pending folder watches
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    // A drag in progress (groups.js): what was pressed, and where a drop would land.
    this.drag = null;
    this.target = null;
    this.renaming = null;
    // Requests from other mods (requests.js): when this copy started, what each requester's last
    // request was already handled, and the ones queued for after the frame.
    this.startedAt = Date.now();
    this.handled = {};
    this.requestQueue = [];
    this.headOf = {};
    this.famIds = {};
    this.famGroup = {};
    this.stripAfter = new Set();
    this.prevOf = {};
    // Selected spaces (docs/REQUIREMENTS.md §2.6, §4.2.3): Ctrl/Cmd+click adds or removes one,
    // Shift+click takes the range from the anchor within one machine. Two or more show as
    // selected and share the multi-selection menu; one is just the shown space.
    this.selected = new Set();
    this.anchor = null;
    this.order = [];
    this.rowUp = false;
    this.listFocus = cx.focus_handle();
    // Brings the shown space and its rows into view when the shown space changes, as from a key.
    this.listScroll = ScrollHandle.new();
    this.lastShown = undefined;
    this.revealing = false;
    this.clickedAt = -Infinity;
    this.sortOpen = false;
    this.sortFocus = cx.focus_handle();
    // Each tab's last state and when it changed (ms), kept across restarts, for Recent.
    try {
      this.changed = JSON.parse(localStorage.getItem("spaces.changed") ?? "{}");
    } catch {
      this.changed = {};
    }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    this.frozen = null;
    this.ordering = null; // the last batch of space moves, and when it was made
    this.moves = []; // the space.move commands render planned, run after the frame (settle)
    this.revealAt = null; // the row to scroll to, found by render, scrolled after the frame (settle)
    this.machines = [];
    this.folded = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem("machines.folded") ?? "[]");
      this.folded = new Set(Array.isArray(saved) ? saved : []);
    } catch {
      /* Ignore invalid saved UI state. */
    }
    // Machines being reconnected, kept across restarts.
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch {
      this.reconnecting = {};
    }
    // A check loads the mod once and nothing more: no helpers, no timers, no Git.
    if (checking()) return;
    this.applySettings(cx);
    // The colors the Appearance picker offers, from the one table that draws them.
    if (JSON.stringify(shared("awsome-sidebar.hues")) !== JSON.stringify(AVATAR_COLORS)) setShared("awsome-sidebar.hues", AVATAR_COLORS);
    this.refreshMachines(cx);
    cx.timer.every(15000, (cx) => {
      if (inFront()) this.refreshMachines(cx);
    });
    // Only what the official spaces mod runs here (see checkNew): a cheap gate, since Herdr does
    // not report Git.
    cx.timer.every(250, (cx) => this.checkNew(cx));
  }

  // Read the installed mod.json once; Herdr restarts the mod when it changes.
  applySettings(cx) {
    cx.spawn(async (cx) => {
      const { settings, problems } = await loadSettings("awsome-sidebar", DEFAULT_SETTINGS);
      this.settings = settings;
      for (const problem of problems) console.warn(`awsome-sidebar mod.json settings: ${problem}`);
      cx.notify();
    });
  }

  // The 250 ms tick: only the official steps (spaces/main.js checkNew). Git is read only while the
  // window is in front; while it is not, nothing is kept up, and the first tick back runs one due
  // pass that compares with what the last one saw, so it catches up in one go.
  checkNew(cx) {
    const now = Date.now();
    const sp = spaces();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const front = inFront();
    const refocused = front && this.wasInFront === false;
    this.wasInFront = front;
    if (front && (refocused || now - (this.lastDueCheckAt ?? 0) >= 1000)) {
      this.lastDueCheckAt = now;
      const snap = this.snapshot(sp);
      if (this.settings.pull_request_status) this.prObserver.refresh(this.placesOf(snap), cx);
      const due = this.due(now, snap);
      if (due.size) this.refreshGit(due, cx);
    }
    if (sp.some((s) => !this.shown.has(s.id))) cx.notify();
  }

  // One pass's reads: the spaces, one panes() copy, and each space's checkout facts (checkoutFacts).
  // render takes one and passes it down; a caller outside render takes none and gets a fresh one.
  snapshot(sp = spaces()) {
    const ps = panes();
    return { sp, ps, facts: checkoutFacts(sp, ps) };
  }

  // Runs first in render. It compares what Herdr reports and the shared state with what is kept,
  // and queues every write and command with later(). Nothing is written or run here.
  follow(cx, snap = this.snapshot()) {
    const { sp, facts } = snap;
    if (this.colorsNext(sp)) later(this, cx, () => this.updateColors(spaces()), "colorsPending");
    this.queueRequests(cx);
    // A folded group opens when its space is shown: once per change of the shown space.
    const shown = sp.find((s) => s.active);
    if (shown && shown.id !== this.unfolded && !this.unfoldPending) later(this, cx, () => this.unfoldShown(), "unfoldPending");
    const parents = this.parentsOf(sp, facts);
    if (JSON.stringify(parents) !== JSON.stringify(shared(PARENTS) ?? null))
      later(
        this,
        cx,
        () => {
          const fresh = this.snapshot();
          setShared(PARENTS, this.parentsOf(fresh.sp, fresh.facts));
        },
        "parentsPending",
      );
    if (this.stampsDue(sp)) later(this, cx, () => this.track(spaces(), Date.now()), "stampPending");
  }

  // Runs last in render, for what the build itself found: the moves that nest worktrees, and the
  // row to reveal. Each is queued once and run after the frame.
  settle(cx) {
    if (this.moves.length && !this.movePending) later(this, cx, () => this.runMoves(), "movePending");
    if (this.revealAt !== null) {
      const at = this.revealAt;
      this.revealAt = null;
      later(this, cx, () => this.listScroll.scroll_to_item(at));
    }
  }

  // The places the PR observer looks at (only asked for when pull-request status is on).
  placesOf({ sp, facts }) {
    return sp.map((s) => {
      const { folder, branch } = facts.get(s.id);
      return {
        folder,
        machine: s.machine,
        branch: branch ?? this.git[prPlaceKey(s.machine, folder)]?.branch,
      };
    });
  }

  // Runs the space.move commands render planned (see nest).
  runMoves() {
    const moves = this.moves;
    this.moves = [];
    for (const m of moves) run("space.move", { id: m.id, index: m.index });
  }

  collapsed() {
    return (this.width ?? findNode(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
  }

  render(cx) {
    const snap = this.snapshot();
    this.follow(cx, snap);
    const t = theme();
    const collapsed = this.collapsed();
    const root = v_flex()
      .id("awsome-sidebar-root")
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .text_size(TEXT.body)
      .on_size_change((size, cx) => this.resized(size, cx))
      .child(this.header(t, collapsed))
      .child(this.body(t, collapsed, snap));
    this.settle(cx);
    return root;
  }

  resized(size, cx) {
    const wasCollapsed = (this.width ?? Infinity) < 160;
    this.width = size.width;
    if (wasCollapsed !== this.width < 160) cx.notify();
  }
}

Object.assign(Spaces.prototype, groupMethods, requestMethods, gitMethods, orderMethods, listMethods, machineMethods, prMethods, rowMethods);
