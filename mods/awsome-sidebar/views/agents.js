// Adapted from Herdr's shipped agents mod, with grouping by main space and by
// name prefix. Agents in grouped or priority views; parents take their most urgent sub-agent's place.

import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, panes, focused, spaces, run, theme, shared, setShared, setAgentOrder, window, layout, checking, openOverlay } from "herdr";
import { findNode } from "./find-node.js";
import { later } from "../later.js";
import { loadSettings } from "../settings.js";
import { DEFAULT_SETTINGS } from "../defaults.js";
import { TEXT, Icon, IconButton, GroupHeader, Menu, MenuLabel, MenuOption } from "./ui.js";

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (findNode(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = findNode(layout(), "sidebar")?.size?.px;
  const wasNarrow = narrow();
  if (!wasNarrow && shared("sidebar.width") !== width) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  if (shared("sidebar.collapsed") !== !wasNarrow) setShared("sidebar.collapsed", !wasNarrow);
  run("layout.resize", {
    id: "sidebar",
    px: wasNarrow ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44,
  });
}

// Drops what an agent puts before its title: a status glyph or spinner and the
// separator after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking
// "[ ! ] " / "[ . ] " mark. Stops at an opening bracket or quote, so a title
// that starts with one ("[web] login") keeps it.
const clean = (s) =>
  (s ?? "")
    .replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "")
    .replace(/^\[ [!.] \] /, "")
    .trim();

// A tab's panes from one panes() snapshot, in Herdr's order, so each tab reads its own list.
function panesByTab(all) {
  const byTab = new Map();
  for (const p of all) {
    const list = byTab.get(p.tab);
    if (list) list.push(p);
    else byTab.set(p.tab, [p]);
  }
  return byTab;
}

// A tab's lead pane, from its panes (panesByTab): its agent, else the focused one, else its first.
function lead(mine = []) {
  const terminals = mine.filter((p) => p.terminal);
  return terminals.find((p) => p.program?.agent) ?? terminals.find((p) => p.focused) ?? terminals[0];
}

// Live terminals by their parent's address, in Herdr's order: one pass for every tree lookup.
function childrenByParent(all) {
  const kids = new Map();
  for (const k of all) {
    if (k.state !== "live") continue;
    const list = kids.get(k.parent);
    if (list) list.push(k);
    else kids.set(k.parent, [k]);
  }
  return kids;
}

function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;
  // A tab nobody named takes the agent's own title, as Herdr's tab bar does.
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
const kidStatus = (k, listed) => {
  const s = listed.get(k.address) ?? k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};
const SORTS = [
  { id: "priority", label: "Priority", icon: "clock" },
  { id: "grouped", label: "Grouped by space", icon: "layers" },
  { id: "parent", label: "Grouped by main space", icon: "git-branch" },
  { id: "prefix", label: "Grouped by prefix", icon: "tag" },
];
// Grouped by space unless chosen otherwise (docs/REQUIREMENTS.md 4.2.6).
const sortOf = () => SORTS.find((s) => s.id === shared("agents.sort")) ?? SORTS[1];
const SECTION = { 4: "Needs you", 3: "Done", 2: "Working", 1: "Idle" };
const SECTION_STATUS = { 4: "blocked", 3: "done", 2: "working" };

// PR-12, INS-4 and PLAT-work, also after a folder such as feature/INS-4: capitals
// need nothing more, while lower case needs a number so herdr-mods is no prefix.
const PREFIX = /(?:^|\/)(?:([A-Z][A-Z0-9]*)-\S|([A-Za-z][A-Za-z0-9]*)-\d)/;
export function namePrefix(...names) {
  for (const name of names) {
    const match = PREFIX.exec(name ?? "");
    if (match) return (match[1] ?? match[2]).toUpperCase();
  }
  return null;
}

// How `sort` gathers agents: a group's key and heading. Null keeps priority's sections.
function grouping(sort, tabName) {
  if (sort === "grouped") return (a) => ({ id: `sp-${a.space}`, label: a.space_name || "" });
  if (sort === "parent") {
    const parents = shared("awsome-sidebar.space-parents") ?? {};
    return (a) => {
      const parent = parents[a.space];
      return parent ? { id: `repo-${parent.key}`, label: parent.label } : { id: `sp-${a.space}`, label: a.space_name || "" };
    };
  }
  if (sort === "prefix")
    return (a) => {
      const prefix = namePrefix(a.space_name, tabName(a));
      return prefix ? { id: `prefix-${prefix}`, label: `${prefix}-` } : { id: "prefix-none", label: "No prefix" };
    };
  return null;
}

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The agent's icon from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

// What a row calls an agent: its tab's title, or failing that its own.
function agentLabel(tabs, paneByTab = new Map(), tabCounts = new Map()) {
  return (a) => {
    const tab = tabs.find((candidate) => candidate.id === a.tab);
    if (!tab) return a.title || a.program?.name || "";
    const pane = paneByTab.get(tab.id);
    const many = tabCounts.get(tab.id) > 1;
    return title(many ? { ...tab, named: false } : tab, many ? a : pane);
  };
}

// Same group next to each other, so the list reads, and next-agent keys move, in order.
function gatherGroups(list, groupOf, sortId) {
  const gathered = new Map();
  for (const a of list) {
    const { id } = groupOf(a);
    gathered.set(id, [...(gathered.get(id) ?? []), a]);
  }
  const ids = [...gathered.keys()];
  if (sortId === "prefix") ids.sort((x, y) => (x === "prefix-none") - (y === "prefix-none") || x.localeCompare(y));
  return ids.flatMap((id) => gathered.get(id));
}

export class Agents {
  init(_props, cx) {
    this.sortOpen = false;
    this.sortFocus = cx.focus_handle();
    this.folded = new Set();
    // Each agent's last state and when it changed (ms), kept across restarts.
    try {
      this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}");
    } catch {
      this.changed = {};
    }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    // Pins kept by this mod before Herdr kept them with the terminal: they are
    // handed over once, then the core holds them.
    try {
      this.pendingPins = JSON.parse(localStorage.getItem("pins") ?? "[]");
    } catch {
      this.pendingPins = [];
    }
    if (!Array.isArray(this.pendingPins)) this.pendingPins = [];
    this.migratingPins = new Set();
    this.nameBy = DEFAULT_SETTINGS.agent_name;
    // A check starts no timer and no read here (R1.13).
    if (checking()) return;
    // The "changed N min ago" labels: a redraw every 30 s, paused while the window is in the background.
    cx.timer.every(30000, (cx) => {
      if (window()?.active !== false) cx.notify();
    });
    // The spaces view reports problems with the settings; this one only needs the name.
    cx.spawn(async (cx) => {
      const { settings } = await loadSettings("awsome-sidebar", DEFAULT_SETTINGS);
      this.nameBy = settings.agent_name;
      cx.notify();
    });
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  // Runs first in render. Compares what Herdr reports with what is kept, and queues the writes and
  // the pin command with later(). Nothing is written or run here.
  follow(cx, view) {
    const changed = view.agents.some((a) => this.changed[a.address]?.s !== (a.status === "done" ? "idle" : a.status));
    if (changed) later(this, cx, () => this.track(agents(), Date.now()), "trackPending");
    if (this.pinsDue(view.all)) later(this, cx, () => this.migratePins(terminals()), "pinsPending");
  }

  // Whether migratePins would change something: a pending pin whose terminal is listed and is
  // already pinned by the core (it is dropped), or not yet handed over.
  pinsDue(all) {
    const live = new Map(all.filter((t) => t.state === "live").map((t) => [t.address, t]));
    return this.pendingPins.some((address) => {
      const terminal = live.get(address);
      return Boolean(terminal) && (Boolean(terminal.labels?.["herdr.pinned"]) || !this.migratingPins.has(address));
    });
  }

  // Hands the pins this mod kept over to the core, which keeps them with the
  // terminal: every Herdr client shows them, and they end with the agent.
  migratePins(all) {
    const listed = new Map(all.filter((t) => t.state === "live").map((t) => [t.address, t]));
    const pending = this.pendingPins.filter((address) => {
      const terminal = listed.get(address);
      if (!terminal) return true;
      if (terminal.labels?.["herdr.pinned"]) return false;
      if (!this.migratingPins.has(address)) {
        this.migratingPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length === this.pendingPins.length) return;
    this.pendingPins = pending;
    if (pending.length) localStorage.setItem("pins", JSON.stringify(pending));
    else localStorage.removeItem("pins");
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  rank(a) {
    return RANK[a.status] ?? 0;
  }

  // Sort menu for the lists view's tab bar.
  sortMenu() {
    return this.renderSortMenu(sortOf());
  }

  sortOptions() {
    const on = sortOf().id;
    return SORTS.map((s) =>
      MenuOption({
        id: `sort-${s.id}`,
        icon: s.icon,
        label: s.label,
        selected: s.id === on,
        onClick: (cx) => {
          setShared("agents.sort", s.id);
          this.sortOpen = false;
          cx.notify();
        },
      }),
    );
  }

  renderSortMenu(sort) {
    return Menu({
      id: "ag-sort-menu",
      open: this.sortOpen,
      focus: this.sortFocus,
      onOpenChange: (open, cx) => {
        this.sortOpen = open;
        cx.notify();
      },
      trigger: IconButton({
        id: "ag-sort",
        icon: sort.icon,
        label: `Sort agents: ${sort.label}`,
        iconSize: 14,
        muted: true,
      }),
      children: [MenuLabel("Sort agents"), ...this.sortOptions()],
    });
  }

  peek(addr) {
    run("terminal.peek", { terminal: addr });
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it.
  // `kids` is childrenByParent(terminals) from the same pass.
  tree(kids, addr, lead = []) {
    const list = kids.get(addr) ?? [];
    return list.flatMap((k, i) => {
      const last = i === list.length - 1;
      return [{ t: k, lines: [...lead, last ? "└" : "├"] }, ...this.tree(kids, k.address, [...lead, last ? "" : "│"])];
    });
  }

  // A sub-agent: indented 12px a level with a 1px guide line under its parent's dot (as in the Files tree).
  subRow(t, s, shown, _compact) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const on = k.address === shown;
    const depth = s.lines.length;
    return h_flex()
      .id(`sub-${k.address}`)
      .relative()
      .pl(8 + depth * 12)
      .pr(8)
      .rounded(8)
      .h(28)
      .flex_none()
      .gap(8)
      .items_center()
      .cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click(() => (this.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : this.peek(k.address)))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.agentMenu(k.address);
      })
      .children(
        Array.from({ length: depth }, (_, d) =>
          div()
            .absolute()
            .left(8 + d * 12 + 4)
            .top(0)
            .bottom(0)
            .w(1)
            .bg(t.border),
        ),
      )
      .child(this.statusDot(t, st))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(on ? t.foreground : st === "idle" ? t.muted : t.foreground)
          .child(k.name || k.template || k.program?.name || k.address),
      )
      .child(this.statusText(t, st, null));
  }

  // The 8px status dot in front of a row; working breathes (the one moving thing, 2.2).
  statusDot(t, status) {
    const color = { working: t.working, blocked: t.blocked, done: t.done, idle: t.dim }[status] ?? t.dim;
    return div()
      .size(8)
      .flex_none()
      .rounded_full()
      .bg(color)
      .when(status === "working", (el) => el.loop("opacity", { from: 0.35, to: 1, period: 1200 }));
  }

  // The word at the right of a row: how long it has worked, or what it needs.
  statusText(t, status, elapsed) {
    const [word, color] =
      status === "working" ? [elapsed, t.muted] : status === "blocked" ? ["needs you", t.blocked] : status === "done" ? ["done", t.done] : ["idle", t.dim];
    return div()
      .flex_none()
      .text_size(11)
      .text_color(color)
      .child(word ?? "");
  }

  // opts, from the lists view: `view` already read, `heading: false` under its tabs.
  render(cx, opts = {}) {
    const view = opts.view ?? this.readView();
    this.follow(cx, view);
    const t = theme();
    setAgentOrder(view.list.map((a) => a.address));
    const rows = view.collapsed
      ? view.list.flatMap((a, i) => this.agentWithSubs(a, i, view, t))
      : view.groups.flatMap((group, index) => this.groupRows(group, index, view, t));

    return (
      v_flex()
        .size_full()
        .min_h(0)
        .bg(t.chrome)
        // Under the lists view's tabs, the tab bar's space divides it instead.
        .when(opts.heading !== false, (el) => el.border_t(1).border_color(t.border))
        .text_size(TEXT.body)
        .when(!view.collapsed && opts.heading !== false, (el) => el.child(this.heading(view.sort, t)))
        .child(
          v_flex()
            .id("ag-list")
            .flex_1()
            .min_h(0)
            .px(view.collapsed ? 0 : 8)
            .gap(4)
            .overflow_y_scrollbar()
            .mode("always")
            .children(rows),
        )
        .when(view.collapsed, (el) => el.child(this.expandRow(t)))
    );
  }

  // ── What to show ──────────────────────────────────────────────────────────

  // Everything one render needs: the agents in order, in their groups.
  // One pass's reads (render takes this view and passes it down): the terminals, the agents, the
  // spaces' tabs and the panes, each read once, with the indexes the rows look up.
  readView() {
    const sort = sortOf();
    const all = terminals();
    const now = Date.now();
    const unordered = agents();
    const tabs = spaces().flatMap((s) => s.tabs);
    this.listed = new Map(unordered.map((a) => [a.address, a.status]));
    const kids = childrenByParent(all);
    // A kept sub-agent (one with a pane) is in agents() too: where a tree shows
    // it, it gets no row of its own, unless it's pinned.
    const nested = new Set(unordered.flatMap((a) => this.tree(kids, a.address).map((s) => s.t.address)));
    const shown = unordered.filter((a) => a.pinned || !nested.has(a.address));

    const byPriority = sort.id === "priority";
    const urgency = this.urgencies(shown, kids);
    const ordered = byPriority ? this.byUrgency(shown, urgency) : shown;
    const pinned = ordered.filter((a) => a.pinned);
    const unpinned = ordered.filter((a) => !a.pinned);

    const allPanes = panes();
    const tabPanes = panesByTab(allPanes);
    const paneByTab = new Map();
    for (const tab of tabs) {
      const p = lead(tabPanes.get(tab.id));
      if (p) paneByTab.set(tab.id, p);
    }
    const tabCounts = new Map();
    for (const a of shown) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
    const label = agentLabel(tabs, paneByTab, tabCounts);
    const groupOf = grouping(sort.id, label);
    const rest = groupOf ? gatherGroups(unpinned, groupOf, sort.id) : unpinned;
    const list = [...pinned, ...rest];
    return {
      sort,
      count: shown.length,
      agents: unordered,
      all,
      kids,
      tabPanes,
      model: shown,
      now,
      byPriority,
      collapsed: narrow(),
      shown: focused()?.agent,
      list,
      label,
      groups: this.makeGroups(pinned, rest, groupOf, byPriority, urgency),
    };
  }

  // An agent's urgency is its own or its most urgent sub-agent's.
  urgencies(list, kids) {
    const ranks = (a) => this.tree(kids, a.address).map((s) => RANK[kidStatus(s.t, this.listed)] ?? 0);
    return new Map(list.map((a) => [a.address, Math.max(this.rank(a), ...ranks(a))]));
  }

  byUrgency(list, urgency) {
    const rankOf = (a) => urgency.get(a.address);
    return [...list].sort((x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq);
  }

  // Groups in list order: spaces (grouped) or priority sections. Agents of a
  // space are next to each other in agents(), so neighbours make a group.
  makeGroups(pinned, rest, groupOf, byPriority, urgency) {
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", status: null, members: pinned }] : [];
    for (const a of rest) {
      const rank = urgency.get(a.address) || RANK.idle;
      const group = groupOf ? groupOf(a) : { id: `sec-${rank}`, label: SECTION[rank] };
      if (groups.at(-1)?.id === group.id) groups.at(-1).members.push(a);
      else groups.push({ ...group, status: byPriority ? SECTION_STATUS[rank] : null, members: [a] });
    }
    return groups;
  }

  toggleFold(id, cx) {
    if (!this.folded.delete(id)) this.folded.add(id);
    cx.notify();
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  heading(sort, t) {
    return h_flex()
      .px(16)
      .h(32)
      .flex_none()
      .items_center()
      .justify_between()
      .child(div().text_size(11).font_medium().text_color(t.muted).child("Agents"))
      .child(this.renderSortMenu(sort));
  }

  // Under the compact rail, the way back to the full sidebar.
  expandRow(t) {
    return h_flex()
      .h(28)
      .items_center()
      .justify_center()
      .child(
        div()
          .id("collapse")
          .text_size(TEXT.body)
          .text_color(t.dim)
          .hover((s) => s.text_color(t.foreground))
          .on_click(toggleSidebar)
          .child("»"),
      );
  }

  groupRows(group, index, view, t) {
    const members = this.folded.has(group.id) ? [] : group.members.flatMap((a, i) => this.agentWithSubs(a, i, view, t));
    return [this.groupHeader(group, index, view, t), ...members];
  }

  // Folded, a group's header also says its most urgent state.
  groupHeader(group, index, view, t) {
    const folded = this.folded.has(group.id);
    const top = group.members.reduce((most, a) => ((RANK[a.status] ?? 0) > (RANK[most] ?? 0) ? a.status : most), null);
    const showTop = folded && !view.byPriority && top && top !== "idle";
    return GroupHeader({
      id: group.id,
      label: group.label,
      count: group.members.length,
      labelColor: t[group.status],
      folded,
      mono: view.sort?.id === "grouped" || view.sort?.id === "parent",
      action: showTop ? this.statusDot(t, top) : null,
      onClick: (cx) => this.toggleFold(group.id, cx),
    });
  }

  agentWithSubs(a, i, view, t) {
    if (view.collapsed) return [this.railRow(a, i, t)];
    const subs = this.tree(view.kids, a.address);
    const row = this.agentRow(a, subs, view, t);
    if (this.folded.has(a.address)) return [row];
    return [row, ...subs.map((s) => this.subRow(t, s, view.shown, view.byPriority))];
  }

  railRow(a, i, t) {
    return h_flex()
      .id(`ag-${a.address}`)
      .h(26)
      .px(8)
      .flex_none()
      .items_center()
      .gap(4)
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.agentMenu(a.address);
      })
      .child(
        div()
          .flex_1()
          .min_w(0)
          .whitespace_nowrap()
          .text_right()
          .text_color(t.muted)
          .child(String(i + 1)),
      )
      .child(h_flex().w(14).flex_none().items_center().justify_center().child(this.statusDot(t, a.status)));
  }

  // An agent: 28px, status dot, program icon, name, and at the right what it is doing (4.2.6).
  agentRow(a, subs, view, t) {
    const pic = icon(a.program, 16, t.muted);
    const hovered = this.hovered === a.address;
    const when = this.since(a);
    // An agent on another machine (`vps/t7`) says which.
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    return h_flex()
      .id(`ag-${a.address}`)
      .px(8)
      .h(28)
      .flex_none()
      .rounded(8)
      .items_center()
      .gap(8)
      .when(a.focused, (el) => el.bg(t.selected))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_hover((on, cx) => {
        if (on) this.hovered = a.address;
        else if (hovered) this.hovered = null;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.agentMenu(a.address);
      })
      .child(this.statusDot(t, a.status))
      .when(Boolean(pic), (el) => el.child(this.agentIcon(a, pic, subs)))
      .child(this.agentName(a, view, t))
      .when(Boolean(machine), (el) => el.child(div().text_size(11).font_family("JetBrains Mono").text_color(t.muted).child(machine)))
      .when(subs.length > 0, (el) => el.child(this.foldButton(a, subs, t)))
      .when(hovered, (el) => el.child(this.pinButton(a, t)))
      .when(!hovered, (el) => el.child(this.statusText(t, a.status, when ? duration(view.now - when) : null)));
  }

  // A tab with no agent, under its space in the lists view: its program and its name.
  // `tabPanes` is the pass's panesByTab (readView); a caller outside render reads its own.
  tabRow(w, tab, lit, t, tabPanes = panesByTab(panes())) {
    const mine = tabPanes.get(tab.id) ?? [];
    const l = lead(mine);
    // The tab's title, as Herdr's tab bar shows it.
    const name = tab.name;
    const prog = l?.program?.name;
    // A mod's pane runs no program, but any of them may publish its own icon in
    // shared("pane-heads"), as a file tab does, else the mod may publish one, as Awsome Tabs reads them.
    const mods = mine.filter((p) => p.mod);
    const heads = shared("pane-heads") ?? {};
    const head = heads[mods.find((p) => heads[p.pane]?.icon)?.pane];
    const pub = head ? { icon: head.icon, tint: !head.color } : { icon: shared("mod-icons")?.[mods[0]?.mod], tint: true };
    const pic = icon(l?.program, 16, t.dim) ?? icon(pub, 16, t.dim);
    return h_flex()
      .id(`tab-${tab.id}`)
      .px(8)
      .h(30)
      .flex_none()
      .rounded(8)
      .items_center()
      .gap(9)
      .when(lit, (el) => el.bg(t.selected))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => {
        run("space.select", { id: w.id });
        run("tab.select", { id: tab.id });
      })
      .child(pic ?? div().w(16).flex_none())
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(5)
          .items_center()
          .child(
            div()
              .min_w(0)
              .truncate()
              .text_color(lit ? t.foreground : t.muted)
              .child(name),
          )
          .when(Boolean(prog) && prog !== name, (el) => el.child(this.programName(prog, t))),
      );
  }

  // The program, quietly after a row's name under its space.
  programName(prog, t) {
    return div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(prog);
  }

  // With sub-agents, clicking the icon folds them.
  agentIcon(a, pic, subs) {
    return div()
      .id(`agent-fold-${a.address}`)
      .when(subs.length > 0, (el) =>
        el.on_click((_e, cx) => {
          cx.stop_propagation();
          this.toggleFold(a.address, cx);
        }),
      )
      .child(pic);
  }

  // What a row is called: its tab's title, as Herdr's tab bar shows it, or with
  // `agent_name: "title"` the terminal's live title, what the agent says it's doing.
  // Either falls back to the other. The icon says which agent it is.
  rowName(a, label) {
    const tab = a.tab_name || label;
    return this.nameBy === "title" ? clean(a.title) || tab : tab;
  }

  // The row's name, then quietly its space; nested under its space's row, its program.
  agentName(a, view, t) {
    const label = view.label(a);
    const namesSpace = !view.nested;
    const name = this.rowName(a, label);
    const prog = a.program?.name;
    const idle = a.status === "idle" && !a.focused;
    return (
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(5)
        .items_center()
        .child(
          div()
            .min_w(0)
            .max_w(namesSpace ? 140 : 200)
            .truncate()
            // The full name only when it's cut off (~7px a character of Geist 13; L20).
            .when(String(name).length * 7 > (namesSpace ? 140 : 200), (el) => el.tooltip(name))
            .text_color(idle ? t.muted : t.foreground)
            .child(name),
        )
        // The space, quietly after the name.
        .when(namesSpace && Boolean(a.space_name), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(a.space_name)))
        // Under its space, the program instead.
        .when(view.nested && Boolean(prog) && prog !== name, (el) => el.child(this.programName(prog, t)))
    );
  }

  // The fold chevron; folded, the count too, colored by the most urgent one.
  foldButton(a, subs, t) {
    const statuses = subs.map((s) => kidStatus(s.t, this.listed));
    const top = statuses.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
    const open = !this.folded.has(a.address);
    return div()
      .id(`fold-${a.address}`)
      .h(18)
      .px(3)
      .gap(3)
      .flex()
      .items_center()
      .rounded(4)
      .text_size(TEXT.caption)
      .text_color(open ? t.dim : (t[top] ?? t.dim))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.toggleFold(a.address, cx);
      })
      .child(Icon(`chevron-${open ? "down" : "right"}`, 11))
      .when(!open, (el) => el.child(String(subs.length)));
  }

  // The agent's menu, shared with awsome-menu (docs/REQUIREMENTS.md §4.2.7). Right-click selects and
  // focuses nothing: the menu's own Focus does that.
  agentMenu(terminal) {
    const size = (shared("awsome-menu.size") ?? {}).agent ?? { width: 260, height: 300 };
    openOverlay({ mod: "awsome-menu", kind: "popup", frame: "none", ...size, props: { scope: "agent", terminal } });
  }

  pinButton(a, t) {
    const pinned = a.pinned;
    return div()
      .id(`pin-${a.address}`)
      .flex_none()
      .p(2)
      .rounded(4)
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(pinned ? "Unpin" : "Pin to the top")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run("terminal.pin", { terminal: a.address, pinned: !pinned });
        // The row moves away from under the pointer, and no hover-out comes.
        this.hovered = null;
        cx.notify();
      })
      .child(Icon(pinned ? "pin-off" : "pin", 13));
  }
}
