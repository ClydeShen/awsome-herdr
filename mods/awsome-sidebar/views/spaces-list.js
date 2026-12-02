import { v_flex, h_flex } from "gpui-base";
import { spaces, run, openOverlay, shared, setShared, window } from "herdr";
import { IconButton, Menu, MenuLabel, MenuOption } from "./ui.js";
import { SPACE_SORTS, spaceSortOf } from "./spaces-shared.js";

const CLICK_MS = 1000;

export const listMethods = {
  menu(w) {
    const many = this.selected.size > 1 && this.selected.has(w.id);
    if (!many) this.selected = new Set();
    const scope = many ? "spaces" : "space";

    const size = (shared("awsome-menu.size") ?? {})[scope] ?? (many ? { width: 220, height: 140 } : { width: 300, height: 620 });
    const ids = this.order.filter((id) => this.selected.has(id));
    openOverlay({ mod: "awsome-menu", kind: "popup", frame: "none", ...size, props: many ? { scope, spaces: ids } : { scope, space: w.id } });
  },

  isSelected(id) {
    return this.selected.size > 1 && this.selected.has(id);
  },

  click(w, e) {
    const m = e?.modifiers ?? {};
    const add = window()?.platform === "macos" ? m.platform : m.control;
    const machine = (x) => spaces().find((s) => s.id === x)?.machine ?? null;
    const shown = spaces().find((s) => s.active)?.id ?? null;
    if (m.shift) {
      const anchor = this.anchor ?? shown;
      const i = this.order.indexOf(anchor),
        j = this.order.indexOf(w.id);
      if (i !== -1 && j !== -1 && machine(anchor) === (w.machine ?? null)) {
        const [lo, hi] = i < j ? [i, j] : [j, i];
        this.selected = new Set(this.order.slice(lo, hi + 1).filter((id) => machine(id) === (w.machine ?? null)));
        this.listFocus.focus();
        return;
      }
    }
    if (add) {
      if (!this.selected.size && shown && machine(shown) === (w.machine ?? null)) this.selected.add(shown);
      if (this.selected.has(w.id)) this.selected.delete(w.id);
      else this.selected.add(w.id);
      this.anchor = w.id;
      this.listFocus.focus();
      return;
    }
    this.selected = new Set();
    this.anchor = w.id;
    run("space.select", { id: w.id });
  },

  newSpaceButton() {
    return IconButton({
      id: "space-new",
      icon: "plus",
      label: "New space",
      iconSize: 14,
      muted: true,
      onClick: () => run("space.new"),
    });
  },

  headerButtons(collapsed = false) {
    return h_flex()
      .gap(2)
      .items_center()
      .when(!collapsed, (el) => el.child(this.sortMenu()))
      .child(this.newSpaceButton());
  },

  sortMenu() {
    const sort = spaceSortOf();
    return Menu({
      id: "space-sort-menu",
      open: this.sortOpen,
      focus: this.sortFocus,
      onOpenChange: (open, cx) => {
        this.sortOpen = open;
        cx.notify();
      },
      trigger: IconButton({
        id: "space-sort",
        icon: sort.icon,
        label: `Sort spaces: ${sort.label}`,
        iconSize: 14,
        muted: true,
      }),
      children: [
        MenuLabel("Sort spaces"),
        ...SPACE_SORTS.map((s) =>
          MenuOption({
            id: `space-sort-${s.id}`,
            icon: s.icon,
            label: s.label,
            selected: s.id === sort.id,
            onClick: (cx) => {
              setShared("spaces.sort", s.id);
              this.sortOpen = false;
              cx.notify();
            },
          }),
        ),
      ],
    });
  },

  header(t, collapsed) {
    return h_flex()
      .h(32)
      .pl(16)
      .pr(10)
      .items_center()
      .justify_between()
      .text_size(11)
      .font_medium()
      .text_color(t.muted)
      .when(!collapsed, (el) => el.child("Spaces"))
      .child(this.headerButtons(collapsed));
  },

  body(t, collapsed, snap = this.snapshot()) {
    const rows = [...(this.above?.() ?? []), ...this.grouped(t, collapsed, snap)];
    this.revealShown(rows, snap.sp);
    return v_flex()
      .id("spaces-list")
      .flex_1()
      .min_h(0)
      .px(8)
      .pb(14)
      .gap(4)
      .overflow_y_scrollbar()
      .mode("always")
      .on_mouse_down("left", () => {
        this.clickedAt = Date.now();
      })
      .on_mouse_up("left", (_e, cx) => {
        if (!this.rowUp) this.selected = new Set();
        this.rowUp = false;
        this.endDrag(cx);
      })
      .track_focus(this.listFocus)
      .on_key_down((ev, cx) => {
        if (ev.key !== "escape") return;
        if (this.drag?.active) {
          cx.stop_propagation();
          this.endDrag(cx);
          return;
        }
        if (this.selected.size < 2) return;
        this.selected = new Set();
        cx.stop_propagation();
        cx.notify();
      })
      .track_scroll(this.listScroll)
      .children(rows);
  },

  revealShown(rows, sp) {
    const shown = sp.find((s) => s.active)?.id ?? null;
    if (shown !== this.lastShown) {
      this.lastShown = shown;
      this.revealing = shown !== null && Date.now() - this.clickedAt > CLICK_MS;
    }
    if (!this.revealing || !this.shownGroup) return;
    const at = rows.indexOf(this.shownGroup);
    if (at === -1) return;
    this.revealing = false;
    this.revealAt = at;
  },
};
