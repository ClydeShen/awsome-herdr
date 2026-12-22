import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";
import { moveEntry, resolveMagneticTarget } from "./engine.js";

const HOLD_MS = 180;
const HOLD_MOVE_PX = 4;
const QUICK_DRAG_PX = 12;
const CHAR_WIDTH = 6.8;
const PREVIEW_LEFT_SPRING = { response: 95, damping: 0.9 };
const PREVIEW_TOP_SPRING = { response: 150, damping: 0.82 };
const POCKET_WIDTH_SPRING = { response: 170, damping: 0.86 };

const ratioIn = (event) => {
  const width = event.bounds?.width ?? 0;
  if (width <= 0) return 0.5;
  return Math.max(0, Math.min(1, (event.local_position?.x ?? width / 2) / width));
};

export function renderDropPocket(drag, t, host) {
  const w = Math.max(44, Math.min(180, Math.round(drag.chipWidth || 72)));
  return h_flex()
    .id("statusline-drop-pocket")
    .h(22)
    .w(w)
    .px(6)
    .items_center()
    .justify_center()
    .rounded(5)
    .border(1)
    .border_color(t.accent)
    .bg(t.hover)
    .opacity(0.65)
    .spring("width", POCKET_WIDTH_SPRING)
    .transition("opacity", { duration: 120, easing: "ease-out" })
    .on_mouse_move((event, cx) => host.hoverPocket(event, cx))
    .on_mouse_up("left", (_event, cx) => host.finishChipDrag(cx))
    .child(div().w(14).h(2).rounded(1).bg(t.accent));
}

export const dragMethods = {
  clearDragTimer() {
    this.dragHoldTimer?.cancel();
    this.dragHoldTimer = null;
  },

  dragActivated(drag, point) {
    const distance = Math.hypot(point.x - drag.start.x, point.y - drag.start.y);
    if (distance >= QUICK_DRAG_PX) return true;
    return (drag.ready || Date.now() - drag.pressedAt >= HOLD_MS) && distance >= HOLD_MOVE_PX;
  },

  beginChipDrag(entry, event, cx) {
    cx.stop_propagation();
    this.clearDragTimer();
    this.press = event;
    this.suppressClick = false;
    const zoom = settings().zoom || 1;
    const point = event.position;
    const chipWidth = (event.bounds?.width ?? 0) / zoom;
    const token = Date.now();
    this.drag = {
      key: entry.key,
      label: entry.text || entry.name || entry.key,
      icon: entry.icon ?? null,
      chipWidth: chipWidth > 20 ? chipWidth : Math.max(56, String(entry.text || entry.name || "").length * CHAR_WIDTH + 24),
      start: point,
      point,
      pressedAt: token,
      ready: false,
      active: false,
      target: null,
    };
    this.dragHoldTimer = cx.timer.after(HOLD_MS, (cx) => {
      this.dragHoldTimer = null;
      if (!this.drag || this.drag.pressedAt !== token) return;
      this.drag.ready = true;
      cx.notify();
    });
  },

  hoverChip(entry, side, event, cx) {
    const drag = this.drag;
    if (!drag) return;
    if (event.position) drag.point = event.position;
    const becameActive = !drag.active && this.dragActivated(drag, drag.point);
    if (becameActive) drag.active = true;
    if (!drag.active) return;
    const next = resolveMagneticTarget({
      leftKeys: this.lastDisplayLeft ?? [],
      rightKeys: this.lastDisplayRight ?? [],
      dragKey: drag.key,
      hoveredKey: entry.key,
      hoveredSide: side,
      ratio: ratioIn(event),
      currentTarget: drag.target,
    });
    const prev = drag.target;
    if (becameActive || prev?.side !== next?.side || prev?.key !== next?.key || prev?.after !== next?.after) {
      drag.target = next;
      cx.notify();
      return;
    }
    cx.notify();
  },

  hoverPocket(event, cx) {
    const drag = this.drag;
    if (!drag?.active) return;
    if (event.position) drag.point = event.position;
    cx.notify();
  },

  hoverSpacer(event, cx) {
    const drag = this.drag;
    if (!drag) return;
    if (event.position) drag.point = event.position;
    drag.active ||= this.dragActivated(drag, drag.point);
    if (!drag.active) return;
    const rightHalf = ratioIn(event) > 0.5;
    const next = rightHalf ? { side: "right", key: null, after: false } : { side: "left", key: null, after: true };
    const prev = drag.target;
    if (prev?.side !== next?.side || prev?.key !== next?.key || prev?.after !== next?.after) {
      drag.target = next;
    }
    cx.notify();
  },

  moveBarPointer(event, cx) {
    if (event.bounds) this.barBounds = event.bounds;
    const drag = this.drag;
    if (!drag) return;
    if (event.position) drag.point = event.position;
    drag.active ||= this.dragActivated(drag, drag.point);
    if (drag.active) cx.notify();
  },

  previewArrangement() {
    if (!this.drag?.active || !this.drag.target || !this.lastEntries?.length) return this.arrangement;
    return moveEntry(this.lastEntries, this.arrangement, this.drag.key, this.drag.target) ?? this.arrangement;
  },

  finishChipDrag(cx) {
    this.clearDragTimer();
    const drag = this.drag;
    this.drag = null;
    if (!drag) return false;
    if (!drag.active) {
      if (drag.ready) cx.notify();
      return false;
    }
    this.suppressClick = true;
    if (drag.target && this.lastEntries) {
      const next = moveEntry(this.lastEntries, this.arrangement, drag.key, drag.target);
      if (next) this.saveArrangement(next);
    }
    cx.notify();
    return true;
  },

  cancelChipDrag(cx) {
    this.clearDragTimer();
    if (!this.drag) return;
    this.drag = null;
    cx.notify();
  },

  consumeSuppressedClick() {
    if (!this.suppressClick) return false;
    this.suppressClick = false;
    return true;
  },

  dragPreview(t) {
    const drag = this.drag;
    if (!drag?.active || !drag.point) return null;
    const zoom = settings().zoom || 1;
    const width = Math.min(180, Math.max(56, Math.round(drag.chipWidth || String(drag.label).length * CHAR_WIDTH + 24)));
    const barLeft = (this.barBounds?.x ?? 0) / zoom;
    const x = drag.point.x / zoom - barLeft;
    const barW = this.width ?? 1200;
    const left = Math.max(4, Math.min(barW - width - 4, x - width / 2));
    return h_flex()
      .id("statusline-drag-preview")
      .absolute()
      .left(left)
      .top(2)
      .h(24)
      .w(width)
      .px(7)
      .gap(5)
      .items_center()
      .justify_center()
      .rounded(5)
      .border(1)
      .border_color(t.accent)
      .bg(t.raised)
      .shadow_md()
      .text_size(11.8)
      .text_color(t.foreground)
      .opacity(0.96)
      .spring("left", PREVIEW_LEFT_SPRING)
      .spring("top", PREVIEW_TOP_SPRING)
      .transition("opacity", { duration: 100, easing: "ease-out" })
      .when(Boolean(drag.icon), (el) => el.child(svg(drag.icon).size(12).flex_none().text_color(t.accent)))
      .child(div().min_w(0).truncate().child(String(drag.label)));
  },
};
