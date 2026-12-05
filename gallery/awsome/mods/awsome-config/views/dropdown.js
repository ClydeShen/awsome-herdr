import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Select, Popup } from "gpui-base";
import { S, I } from "./shared.js";

export const dropdownMethods = {
  dropdown(t, id, label, choices, now, onPick) {
    const entries = Object.entries(choices);
    const open = this.openMenu === id;
    const setOpen = (value, cx) => {
      this.openMenu = value ? id : null;
      this.menuIndex = Math.max(
        0,
        entries.findIndex(([v]) => v === now),
      );

      if (value) this.menuFocus.focus();
      else this.handle.focus();
      cx.notify();
    };
    const pick = (value, cx) => {
      setOpen(false, cx);
      if (value !== now) onPick(value, cx);
    };
    const trigger = h_flex()
      .id(`${id}-trigger`)
      .h(S.controlHeight)
      .w(S.controlWide)
      .px(10)
      .gap(6)
      .items_center()
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .text_size(13)
      .text_color(t.foreground)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => setOpen(!open, cx))
      .child(
        div()
          .flex_1()
          .truncate()
          .child(choices[now] ?? String(now ?? "")),
      )
      .child(svg(I("chevron-down")).size(12).text_color(t.dim));
    const menu = v_flex()
      .id(`${id}-menu`)
      .w(200)
      .max_h(300)
      .overflow_y_scrollbar()
      .p(5)
      .gap(1)
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.popover)
      .track_focus(this.menuFocus)
      .on_key_down((e, cx) => {
        const k = e.key;
        if (k === "escape") setOpen(false, cx);
        else if (k === "up" || k === "down") {
          this.menuIndex = (this.menuIndex + (k === "down" ? 1 : entries.length - 1)) % entries.length;
          cx.notify();
        } else if (k === "enter" || k === "space") pick(entries[this.menuIndex][0], cx);
        else return;
        cx.stop_propagation();
      })
      .children(
        entries.map(([value, label], i) =>
          h_flex()
            .id(`${id}-option-${value}`)
            .h(30)
            .px(8)
            .gap(8)
            .items_center()
            .rounded(6)
            .text_size(13)
            .text_color(t.foreground)
            .cursor_pointer()
            .role("list_box_option")
            .aria_selected(value === now)
            .when(i === this.menuIndex, (el) => el.aria_active_descendant().bg(t.selected))
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => pick(value, cx))
            .child(div().flex_1().truncate().child(label))
            .when(value === now, (el) => el.child(svg(I("check")).size(12).text_color(t.accent))),
        ),
      );

    return Select.new(id)
      .accessibility_label(label)
      .open(open)
      .when(open, (el) => el.track_focus(this.triggerFocus))
      .content_focus_handle(this.menuFocus)
      .on_open_change((value, cx) => setOpen(value, cx))
      .child(
        Popup.new(`${id}-popup`, trigger)
          .anchor("top_right")
          .when(open, (el) => el.content(menu)),
      );
  },

  stepper(t, id, value, step, onStep) {
    const b = (k, label, by) =>
      div()
        .id(`${id}-${k}`)
        .w(28)
        .h(28)
        .flex()
        .items_center()
        .justify_center()
        .cursor_pointer()
        .text_size(15)
        .text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => onStep(by, cx))
        .child(label);
    return h_flex()
      .items_center()
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .overflow_hidden()
      .child(b("minus", "−", -step))
      .child(div().min_w(56).px(6).text_size(13).text_color(t.foreground).flex().justify_center().child(String(value)))
      .child(b("plus", "+", step));
  },
};
