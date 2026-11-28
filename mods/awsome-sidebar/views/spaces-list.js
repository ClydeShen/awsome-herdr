// The spaces list's selection (click, Ctrl and Shift, Esc), its header and sort menu, and the scroll that reveals the shown space.
import { v_flex, h_flex } from "gpui-base";
import { spaces, run, openOverlay, shared, setShared, window } from "herdr";
import { IconButton, Menu, MenuLabel, MenuOption } from "./ui.js";
import { SPACE_SORTS, spaceSortOf } from "./spaces-shared.js";

// A shown-space change this soon after a press in the list came from that press, so the
// row under the pointer stays where it is.
const CLICK_MS = 1000;

export const listMethods = {
  menu(w) {
    // Right-click on one of several selected spaces acts on all of them; anywhere else the
    // selection goes and the menu is the space's own (as in Explorer and Finder).
    const many = this.selected.size > 1 && this.selected.has(w.id);
    if (!many) this.selected = new Set();
    const scope = many ? "spaces" : "space";
    // The shared menu (awsome-menu), at the size it measured last time.
    const size = (shared("awsome-menu.size") ?? {})[scope] ?? (many ? { width: 220, height: 140 } : { width: 300, height: 620 });
    const ids = this.order.filter((id) => this.selected.has(id));
    openOverlay({ mod: "awsome-menu", kind: "popup", frame: "none", ...size, props: many ? { scope, spaces: ids } : { scope, space: w.id } });
  },

  isSelected(id) {
    return this.selected.size > 1 && this.selected.has(id);
  },

  // A click on a row: plain shows the space; Ctrl (Cmd on macOS) adds or removes it without
  // showing it; Shift takes the range from the anchor, in the list's order, on that machine.
  // Esc or a click on empty list space clears (focus goes to the list only while selecting).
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

  // The sort menu, then New space, for the header and the lists view's tab bar.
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

  // Once per change of the shown space, as from a key: scroll its group (its row, then its tabs
  // and agents) into view. The host scrolls as little as it can, so a group above lands with
  // the space's row at the top and one below with its last row at the bottom; a group already
  // on screen stays put. A change from a press in the list doesn't scroll. A space that isn't
  // listed, as in a folded machine, waits until it is.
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
    this.revealAt = at; // scrolled after the frame (settle)
  },
};
