import { v_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, run, theme, shared, setShared, window, layout, checking } from "herdr";
import { PRStatusObserver, prPlaceKey } from "../git/pr-status.js";
import { checkoutFacts } from "../git/checkouts.js";
import { loadSettings } from "../settings.js";
import { DEFAULT_SETTINGS } from "../defaults.js";
import { findLayoutNode as findNode } from "../layout.js";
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

const inFront = () => window()?.active !== false;

const PARENTS = "awsome-sidebar.space-parents";

function sameRecord(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => a[k] === b[k] || (typeof a[k] === "object" && typeof b[k] === "object" && sameRecord(a[k], b[k])));
}

export class Spaces {
  init(_props, cx) {
    this.prObserver = new PRStatusObserver();
    this.settings = DEFAULT_SETTINGS;

    this.git = Object.create(null);
    this.checked = {};
    this.unsure = new Set();
    this.pending = new Set();

    this.busy = {};
    this.ready = {};
    this.at = {};
    this.watching = new Map();

    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;

    this.drag = null;
    this.target = null;
    this.renaming = null;

    this.startedAt = Date.now();
    this.handled = {};
    this.requestQueue = [];
    this.headOf = {};
    this.famIds = {};
    this.famGroup = {};
    this.stripAfter = new Set();
    this.prevOf = {};

    this.selected = new Set();
    this.anchor = null;
    this.order = [];
    this.rowUp = false;
    this.listFocus = cx.focus_handle();

    this.listScroll = ScrollHandle.new();
    this.lastShown = undefined;
    this.revealing = false;
    this.sortOpen = false;
    this.sortFocus = cx.focus_handle();

    try {
      this.changed = JSON.parse(localStorage.getItem("spaces.changed") ?? "{}");
    } catch {
      this.changed = {};
    }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    this.frozen = null;
    this.ordering = null;
    this.moves = [];
    this.revealAt = null;
    this.machines = [];
    this.folded = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem("machines.folded") ?? "[]");
      this.folded = new Set(Array.isArray(saved) ? saved : []);
    } catch {}

    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch {
      this.reconnecting = {};
    }

    if (checking()) return;
    this.applySettings(cx);

    if (JSON.stringify(shared("awsome-sidebar.hues")) !== JSON.stringify(AVATAR_COLORS)) setShared("awsome-sidebar.hues", AVATAR_COLORS);
    this.refreshMachines(cx);
    cx.timer.every(15000, (cx) => {
      if (inFront()) this.refreshMachines(cx);
    });

    cx.timer.every(10000, (cx) => {
      if (inFront()) this.checkDue(cx);
    });
  }

  close() {
    this.bornTimer?.cancel();
    this.bornTimer = null;
  }

  applySettings(cx) {
    cx.spawn(async (cx) => {
      const { settings, problems } = await loadSettings("awsome-sidebar", DEFAULT_SETTINGS);
      this.settings = settings;
      for (const problem of problems) console.warn(`awsome-sidebar mod.json settings: ${problem}`);
      this.checkDue(cx);
      cx.notify();
    });
  }

  checkDue(cx) {
    const now = Date.now();
    this.lastDueCheckAt = now;
    const snap = this.snapshot();
    if (this.settings.pull_request_status) this.prObserver.refresh(this.placesOf(snap), cx);
    const due = this.due(now, snap);
    if (due.size) this.refreshGit(due, cx);
  }

  snapshot(sp = spaces()) {
    const ps = panes();
    return { sp, ps, facts: checkoutFacts(sp, ps) };
  }

  follow(cx, snap = this.snapshot()) {
    const { sp, facts } = snap;
    const front = inFront();
    const refocused = front && this.wasInFront === false;
    this.wasInFront = front;
    if (front && (refocused || Date.now() - (this.lastDueCheckAt ?? 0) >= 1000)) {
      later(this, cx, (cx) => this.checkDue(cx), "duePending");
    }
    const unshown = sp.filter((s) => !this.shown.has(s.id));
    if (unshown.length) {
      const now = Date.now();
      for (const s of unshown) this.born[s.id] ??= now;
      if (!this.bornTimer) {
        const wait = Math.max(50, Math.min(...unshown.map((s) => 1550 - (now - this.born[s.id]))));
        this.bornTimer = cx.timer.after(wait, (cx) => {
          this.bornTimer = null;
          cx.notify();
        });
      }
    }
    if (this.colorsNext(sp)) later(this, cx, () => this.updateColors(spaces()), "colorsPending");
    this.queueRequests(cx);

    const shown = sp.find((s) => s.active);
    if (shown && shown.id !== this.unfolded && !this.unfoldPending) later(this, cx, () => this.unfoldShown(), "unfoldPending");
    const parents = this.parentsOf(sp, facts);
    if (!sameRecord(parents, shared(PARENTS)))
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

  settle(cx) {
    if (this.moves.length && !this.movePending) later(this, cx, () => this.runMoves(), "movePending");
    if (this.revealAt !== null) {
      const at = this.revealAt;
      this.revealAt = null;
      later(this, cx, () => this.listScroll.scroll_to_item(at));
    }
  }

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
