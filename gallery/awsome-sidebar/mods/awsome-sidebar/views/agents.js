import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, panes, focused, spaces, run, theme, shared, setShared, setAgentOrder, window, checking, openOverlay, layoutOptions } from "herdr";
import { later } from "../later.js";
import { loadSettings } from "../settings.js";
import { DEFAULT_SETTINGS } from "../defaults.js";
import { helpersFolded, sinceOf, untimed } from "../look.js";
import { narrow, toggleSidebar } from "./sidebar-toggle.js";
import { TEXT, Icon, IconButton, GroupHeader, Menu, MenuLabel, MenuOption } from "./ui.js";

const clean = (s) =>
  (s ?? "")
    .replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "")
    .replace(/^\[ [!.] \] /, "")
    .trim();

function panesByTab(all) {
  const byTab = new Map();
  for (const p of all) {
    const list = byTab.get(p.tab);
    if (list) list.push(p);
    else byTab.set(p.tab, [p]);
  }
  return byTab;
}

function lead(mine = []) {
  const terminals = mine.filter((p) => p.terminal);
  return terminals.find((p) => p.program?.agent) ?? terminals.find((p) => p.focused) ?? terminals[0];
}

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

  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;

  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };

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

const sortOf = () => SORTS.find((s) => s.id === shared("agents.sort")) ?? SORTS[1];
const SECTION = { 4: "Needs you", 3: "Done", 2: "Working", 1: "Idle" };
const SECTION_STATUS = { 4: "blocked", 3: "done", 2: "working" };

const PREFIX = /(?:^|\/)(?:([A-Z][A-Z0-9]*)-\S|([A-Za-z][A-Za-z0-9]*)-\d)/;
export function namePrefix(...names) {
  for (const name of names) {
    const match = PREFIX.exec(name ?? "");
    if (match) return (match[1] ?? match[2]).toUpperCase();
  }
  return null;
}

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

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function agentLabel(tabs, paneByTab = new Map(), tabCounts = new Map()) {
  return (a) => {
    const tab = tabs.find((candidate) => candidate.id === a.tab);
    if (!tab) return a.title || a.program?.name || "";
    const pane = paneByTab.get(tab.id);
    const many = tabCounts.get(tab.id) > 1;
    return title(many ? { ...tab, named: false } : tab, many ? a : pane);
  };
}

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
    this.helperFolds = new Map();

    try {
      this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}");
    } catch {
      this.changed = {};
    }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};

    try {
      this.pendingPins = JSON.parse(localStorage.getItem("pins") ?? "[]");
    } catch {
      this.pendingPins = [];
    }
    if (!Array.isArray(this.pendingPins)) this.pendingPins = [];
    this.migratingPins = new Set();
    this.nameBy = DEFAULT_SETTINGS.agent_name;

    if (checking()) return;

    cx.timer.every(30000, (cx) => {
      if (window()?.active !== false) cx.notify();
    });

    cx.spawn(async (cx) => {
      const { settings } = await loadSettings("awsome-sidebar", DEFAULT_SETTINGS);
      this.nameBy = settings.agent_name;
      cx.notify();
    });
  }

  track(list, now) {
    let dirty = false;
    for (const a of untimed(list)) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;

    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  follow(cx, view) {
    const changed = untimed(view.agents).some((a) => this.changed[a.address]?.s !== (a.status === "done" ? "idle" : a.status));
    if (changed) later(this, cx, () => this.track(agents(), Date.now()), "trackPending");
    if (this.pinsDue(view.all)) later(this, cx, () => this.migratePins(terminals()), "pinsPending");
  }

  pinsDue(all) {
    if (!this.pendingPins.length) return false;
    const live = new Map(all.filter((t) => t.state === "live").map((t) => [t.address, t]));
    return this.pendingPins.some((address) => {
      const terminal = live.get(address);
      return Boolean(terminal) && (Boolean(terminal.labels?.["herdr.pinned"]) || !this.migratingPins.has(address));
    });
  }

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
    return sinceOf(a, this.changed);
  }

  rank(a) {
    return RANK[a.status] ?? 0;
  }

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

  tree(kids, addr, lead = []) {
    const list = kids.get(addr) ?? [];
    return list.flatMap((k, i) => {
      const last = i === list.length - 1;
      return [{ t: k, lines: [...lead, last ? "└" : "├"] }, ...this.tree(kids, k.address, [...lead, last ? "" : "│"])];
    });
  }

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

  statusDot(t, status) {
    const color = { working: t.working, blocked: t.blocked, done: t.done, idle: t.dim }[status] ?? t.dim;
    return div()
      .size(8)
      .flex_none()
      .rounded_full()
      .bg(color)
      .when(status === "working", (el) => el.loop("opacity", { from: 0.35, to: 1, period: 1200 }));
  }

  statusText(t, status, elapsed) {
    const [word, color] =
      status === "working" ? [elapsed, t.muted] : status === "blocked" ? ["needs you", t.blocked] : status === "done" ? ["done", t.done] : ["idle", t.dim];
    return div()
      .flex_none()
      .text_size(11)
      .text_color(color)
      .child(word ?? "");
  }

  render(cx, opts = {}) {
    const view = opts.view ?? this.readView();
    this.follow(cx, view);
    const t = theme();
    const order = view.list.map((a) => a.address);
    const orderKey = order.join("\0");
    if (orderKey !== this.lastAgentOrderKey) {
      this.lastAgentOrderKey = orderKey;
      setAgentOrder(order);
    }
    const rows = view.collapsed
      ? view.list.flatMap((a, i) => this.agentWithSubs(a, i, view, t))
      : view.groups.flatMap((group, index) => this.groupRows(group, index, view, t));

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.chrome)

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
      .when(view.collapsed, (el) => el.child(this.expandRow(t)));
  }

  readView() {
    const sort = sortOf();
    const all = terminals();
    const now = Date.now();
    const unordered = agents();
    const tabs = spaces().flatMap((s) => s.tabs);
    this.listed = new Map(unordered.map((a) => [a.address, a.status]));
    const kids = childrenByParent(all);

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

  urgencies(list, kids) {
    const ranks = (a) => this.tree(kids, a.address).map((s) => RANK[kidStatus(s.t, this.listed)] ?? 0);
    return new Map(list.map((a) => [a.address, Math.max(this.rank(a), ...ranks(a))]));
  }

  byUrgency(list, urgency) {
    const rankOf = (a) => urgency.get(a.address);
    return [...list].sort((x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq);
  }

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

  needsYou(subs) {
    return subs.some((s) => kidStatus(s.t, this.listed) === "blocked");
  }

  helpersShown(a, subs) {
    return !helpersFolded(this.helperFolds.get(a.address), layoutOptions().helpers, this.needsYou(subs));
  }

  toggleHelpers(a, subs, cx) {
    if (this.needsYou(subs)) return;
    this.helperFolds.set(a.address, this.helpersShown(a, subs));
    cx.notify();
  }

  heading(sort, t) {
    return h_flex()
      .pl(16)
      .pr(10)
      .h(32)
      .flex_none()
      .items_center()
      .justify_between()
      .child(div().text_size(11).font_medium().text_color(t.muted).child("Agents"))
      .child(this.renderSortMenu(sort));
  }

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
          .tooltip("Expand sidebar")
          .hover((s) => s.text_color(t.foreground))
          .on_click(toggleSidebar)
          .child("»"),
      );
  }

  groupRows(group, index, view, t) {
    const members = this.folded.has(group.id) ? [] : group.members.flatMap((a, i) => this.agentWithSubs(a, i, view, t));
    return [this.groupHeader(group, index, view, t), ...members];
  }

  groupHeader(group, index, view, t) {
    const folded = this.folded.has(group.id);
    const top = group.members.reduce((most, a) => ((RANK[a.status] ?? 0) > (RANK[most] ?? 0) ? a.status : most), null);
    const showTop = folded && !view.byPriority && top && top !== "idle";
    let tip = null;
    if (folded) {
      const counts = { working: 0, blocked: 0, done: 0, idle: 0 };
      for (const a of group.members) counts[a.status] = (counts[a.status] ?? 0) + 1;
      const parts = [
        counts.working ? `${counts.working} working` : "",
        counts.blocked ? `${counts.blocked} needs you` : "",
        counts.done ? `${counts.done} done` : "",
        counts.idle ? `${counts.idle} idle` : "",
      ].filter(Boolean);
      tip = parts.join(" · ") || `${group.members.length} ${group.members.length === 1 ? "agent" : "agents"}`;
    }
    return GroupHeader({
      id: group.id,
      label: group.label,
      labelColor: t[group.status],
      folded,
      mono: view.sort?.id === "grouped" || view.sort?.id === "parent",
      action: showTop ? this.statusDot(t, top) : null,
      tip,
      onClick: (cx) => this.toggleFold(group.id, cx),
    });
  }

  agentWithSubs(a, i, view, t) {
    if (view.collapsed) return [this.railRow(a, i, t)];
    const subs = this.tree(view.kids, a.address);
    const row = this.agentRow(a, subs, view, t);
    if (!this.helpersShown(a, subs)) return [row];
    return [row, ...subs.map((s) => this.subRow(t, s, view.shown, view.byPriority))];
  }

  railRow(a, i, t) {
    const name = a.pane_name || a.title || a.program?.name || "Agent";
    return h_flex()
      .id(`ag-${a.address}`)
      .h(26)
      .px(8)
      .flex_none()
      .items_center()
      .gap(4)
      .tooltip(`${name} · ${a.status}`)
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

  agentRow(a, subs, view, t) {
    const pic = icon(a.program, 16, t.muted);
    const hovered = this.hovered === a.address;
    const when = this.since(a);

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

  tabRow(w, tab, lit, t, tabPanes = panesByTab(panes())) {
    const mine = tabPanes.get(tab.id) ?? [];
    const l = lead(mine);

    const name = tab.name;
    const prog = l?.program?.name;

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

  programName(prog, t) {
    return div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(prog);
  }

  agentIcon(a, pic, subs) {
    return div()
      .id(`agent-fold-${a.address}`)
      .when(subs.length > 0, (el) =>
        el.on_click((_e, cx) => {
          cx.stop_propagation();
          this.toggleHelpers(a, subs, cx);
        }),
      )
      .child(pic);
  }

  rowName(a, label) {
    const tab = a.tab_name || label;
    return this.nameBy === "title" ? clean(a.title) || tab : tab;
  }

  agentName(a, view, t) {
    const label = view.label(a);
    const namesSpace = !view.nested;
    const name = this.rowName(a, label);
    const prog = a.program?.name;
    const idle = a.status === "idle" && !a.focused;
    return h_flex()
      .flex_1()
      .min_w(0)
      .gap(5)
      .items_center()
      .child(
        div()
          .min_w(0)
          .max_w(namesSpace ? 140 : 200)
          .truncate()

          .when(String(name).length * 7 > (namesSpace ? 140 : 200), (el) => el.tooltip(name))
          .text_color(idle ? t.muted : t.foreground)
          .child(name),
      )

      .when(namesSpace && Boolean(a.space_name), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(a.space_name)))

      .when(view.nested && Boolean(prog) && prog !== name, (el) => el.child(this.programName(prog, t)));
  }

  foldButton(a, subs, t) {
    const statuses = subs.map((s) => kidStatus(s.t, this.listed));
    const top = statuses.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
    const open = this.helpersShown(a, subs);
    const forced = this.needsYou(subs);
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
      .when(!forced, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.toggleHelpers(a, subs, cx);
      })
      .child(Icon(`chevron-${open ? "down" : "right"}`, 11))
      .when(!open, (el) => el.child(String(subs.length)));
  }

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

        this.hovered = null;
        cx.notify();
      })
      .child(Icon(pinned ? "pin-off" : "pin", 13));
  }
}
