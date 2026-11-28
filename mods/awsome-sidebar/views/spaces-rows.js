// The space rows: their grouping under machines, the name line and avatar, the compact rows, and the avatar colors and looks.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, shared, setShared } from "herdr";
import { Icon, Rail } from "./ui.js";
import { AVATAR_COLORS } from "./spaces-shared.js";

const rowHeight = () => 28; // SidebarMenuButton sm (docs/REQUIREMENTS.md 4.2.6)

// A space's look (Appearance, docs/REQUIREMENTS.md §4.2.2), kept by folder and machine in shared
// state by awsome-menu's picker: { color: an AVATAR_COLORS name, icon: an awsome-icons/ui name }.
export const LOOKS = "awsome-sidebar.looks";

export const lookKey = (w) => `${w.machine ?? ""}|${w.folder ?? ""}`;
const lookOf = (w) => (shared(LOOKS) ?? {})[lookKey(w)] ?? {};

// A colored space's row: its color at label.tint in design/tokens.json (8% dark, 4% light).
function tintOf(hex, t) {
  const c = String(t.chrome).slice(1, 7);
  const light = parseInt(c.slice(0, 2), 16) + parseInt(c.slice(2, 4), 16) + parseInt(c.slice(4, 6), 16) > 384;
  return `${hex}${light ? "0a" : "14"}`;
}

// A space speaks up only when something in it needs you.
function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}

function tone(t, status) {
  return t[status] ?? t.unknown;
}

export const rowMethods = {
  // The rows, under a header per machine once one isn't this computer.
  grouped(t, collapsed, snap = this.snapshot()) {
    const rows = this.ordered(snap);
    this.order = rows.map((r) => r.w.id);
    // Where each row stands among its family and group, for dragging (groups.js, layoutRows).
    this.headOf = {};
    this.famIds = {};
    this.famGroup = {};
    this.stripAfter = new Set();
    this.prevOf = {};
    for (const id of this.selected) if (!this.order.includes(id)) this.selected.delete(id);
    // The shown space's group, so the list can scroll to it.
    this.shownGroup = null;
    // `under`, set by the lists view, adds rows beneath a space: its tabs and agents. A space
    // and its rows are one child of the list, so scrolling to it brings in all of them.
    const draw = (r) => {
      const group = collapsed
        ? this.compact(r, t, snap.facts)
        : v_flex()
            .flex_none()
            .child(this.row(r, t, snap.facts))
            .children(this.under?.(r) ?? []);
      if (r.w.active) this.shownGroup = group;
      return [group];
    };
    const remote = [
      ...new Set([...rows.map((r) => r.w.machine).filter(Boolean), ...this.machines.map((m) => m.name), ...Object.keys(this.reconnecting)]),
    ].sort();
    if (!remote.length) {
      return this.machineLoading(null, snap.sp) && !rows.length ? [this.loadingRow(null, t, collapsed)] : this.layoutRows(rows, draw, t, collapsed);
    }
    return [null, ...remote].flatMap((m) => {
      const head = this.machineHeader(m, t, collapsed);
      const login = this.loginRow(m, t);
      const items = login ? [head, login] : [head];
      if (this.folded.has(m)) return items;
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      if (mine.length) return [...items, ...this.layoutRows(mine, draw, t, collapsed)];
      const placeholder = this.machineLoading(m, snap.sp) ? this.loadingRow(m, t, collapsed) : this.newSpaceRow(m, t, collapsed);
      return [...items, placeholder];
    });
  },

  // ── Expanded/compact rows and sidebar rendering ──────────────────────────

  row({ w, i, g, tree }, t, facts) {
    const status = this.checkoutStatus(w, facts);
    const hasPRLine = Boolean(status?.error);
    // One row is lit: under the lists view, the focused agent beneath takes it.
    const lit = w.active && !this.quiet?.(w);
    const height = rowHeight({ tree }) + (hasPRLine ? 22 : 0);
    const row = v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(8)
      .h(height)
      .flex_none()
      .justify_center()
      .rounded(8)
      .cursor_pointer()
      .when(lit || this.isSelected(w.id), (el) => el.bg(t.selected))
      .when(!lit && !this.isSelected(w.id), (el) => el.hover((s) => s.bg(t.hover)))
      .when(this.drag?.active && this.dragged(w), (el) => el.opacity(0.5))
      .on_mouse_down("right", () => this.menu(w))
      .child(this.rowTitle(w, g, tree, t, facts))
      .when(hasPRLine, (el) => el.child(this.prLine(w, t, Boolean(tree), facts)));
    // The current space: Primer's current-item indicator (TreeView/NavList aria-current), 4×24px, accent.
    if (lit)
      row.child(
        div()
          .absolute()
          .left(0)
          .top(Math.max(0, (height - 24) / 2))
          .w(4)
          .h(Math.min(24, height))
          .rounded(6)
          .bg(t.accent),
      );
    const line = this.lineOn(w, t);
    if (line) row.child(line);
    // A space in a group is the group's color; its own comes back when it leaves.
    const hue = this.famGroup[this.headOf[w.id] ?? w.id] ? null : AVATAR_COLORS[lookOf(w).color];
    // A colored space: its tint under the row, so hover and selected lie over it.
    const dragged = hue ? div().rounded(8).bg(tintOf(hue, t)).child(this.withDragging(row, w)) : this.withDragging(row, w);
    // Nested under the lists view, a worktree hangs from its main space's line.
    if (!(tree && this.under)) return dragged;
    return h_flex()
      .child(Rail(tree.startsWith("└") ? "└" : "├", 14))
      .child(dragged.flex_1().min_w(0));
  },

  // Press to select or start a drag (groups.js). A press that comes up in place is a click.
  withDragging(row, w) {
    return row
      .on_mouse_down("left", (e) => this.pressRow(w, e))
      .on_mouse_move((e, cx) => this.dragOver(e, cx, { row: w.id }))
      .on_mouse_up("left", (e, cx) => {
        const d = this.drag;
        this.rowUp = true;
        if (d?.active) this.drop(cx);
        else if (d?.id === w.id || (!d && this.pressed === w.id)) this.click(w, e);
        this.endDrag(cx);
      });
  },

  // Whether this row moves with the drag.
  dragged(w) {
    return (this.drag?.heads ?? []).some((h) => (this.famIds[h] ?? [h]).includes(w.id));
  },

  // A space: a 16px slot with an 8px dot (colors and icons come with Appearance, P1b), the name in
  // the code font, a dot when an agent needs you, and at the right the branch and ahead/behind.
  rowTitle(w, g, tree, t, facts) {
    return h_flex()
      .gap(8)
      .items_center()
      .when(Boolean(tree), (el) => el.when(!this.under, (e) => e.pl(22)).child(Icon("branch", 13).text_color(t.muted)))
      .when(!tree, (el) => el.child(this.avatar(w, t)))
      .child(
        // The full name only when it's cut off (7.8px a character of JetBrains Mono 13; L20).
        div()
          .flex_none()
          .max_w(150)
          .truncate()
          .when(w.name.length * 7.8 > 150, (el) => el.tooltip(w.name))
          .font_family("JetBrains Mono")
          .text_color(t.foreground)
          .child(w.name),
      )
      .when(w.status === "blocked", (el) => el.child(div().id(`needs-${w.id}`).size(8).flex_none().rounded_full().bg(t.blocked).tooltip("An agent needs you")))
      .child(this.branchName(g, w.name, t))
      .child(this.gitTail(g, w.active, t, w, facts));
  },

  // Its icon from Appearance, else an 8px dot.
  avatar(w, t) {
    const icon = lookOf(w).icon;
    if (icon) return svg(`mods/awsome-icons/ui/${icon}.svg`).size(16).flex_none().text_color(t.foreground);
    return h_flex().size(16).flex_none().items_center().justify_center().child(div().size(8).rounded_full().bg(t.muted));
  },

  compact({ w, i }, t, facts) {
    const badge = this.prBadge(w, t, true, facts);
    return h_flex()
      .id(`space-${w.id}`)
      .h(26)
      .flex_none()
      .justify_center()
      .gap(4)
      .when(w.active, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("space.select", { id: w.id }))
      .child(
        div()
          .text_color(w.active ? t.foreground : t.muted)
          .child(String(i + 1)),
      )
      .when(Boolean(badge), (el) => el.child(badge))
      .when(!badge, (el) => el.child(div().text_color(tone(t, w.status)).child(glyph(w.status))));
  },

  // The avatar colors every space should have, for Herdr's own space menus: kept ones stay, a new
  // one takes the least used. Null when the shared map already has them.
  colorsNext(sp) {
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const current = shared("space.colors") ?? {};
    const ids = new Set(sp.map((p) => p.id));
    const kept = Object.fromEntries(Object.entries(current).filter(([id]) => ids.has(id)));
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = (c) => Object.values(kept).filter((v) => v === c).length;
      kept[p.id] = palette.reduce((best, c) => (uses(c) < uses(best) ? c : best));
    }
    return JSON.stringify(kept) === JSON.stringify(current) ? null : kept;
  },

  // Run from follow() through later(): setShared itself schedules a redraw, so it is never in render.
  updateColors(sp) {
    const next = this.colorsNext(sp);
    if (next) setShared("space.colors", next);
  },

  // A color name from Appearance as its hex, and a hex as the tint behind a row or block.
  hueOf(name) {
    return AVATAR_COLORS[name];
  },

  tint(hex, t) {
    return tintOf(hex, t);
  },
};
