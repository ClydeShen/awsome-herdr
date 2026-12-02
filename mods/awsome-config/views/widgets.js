import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { S, UI } from "./shared.js";

export const widgetMethods = {
  iconButton(t, id, icon, tip, onClick, disabled = false) {
    return div()
      .id(id)
      .size(S.iconButton)
      .flex_none()
      .rounded(S.iconRadius)
      .flex()
      .items_center()
      .justify_center()
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(disabled, (el) => el.opacity(0.5))
      .when(!disabled, (el) =>
        el
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => onClick(cx)),
      )
      .child(svg(UI(icon)).size(S.icon).text_color(t.muted));
  },

  kbd(t, label) {
    return div()
      .h(20)
      .min_w(20)
      .px(4)
      .rounded(6)
      .bg(t.raised)
      .flex()
      .items_center()
      .justify_center()
      .text_size(11)
      .font_medium()
      .text_color(t.muted)
      .child(label);
  },

  button(t, id, label, onClick) {
    return div()
      .id(id)
      .flex_none()
      .px(12)
      .py(5)
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .cursor_pointer()
      .text_size(13)
      .text_color(t.foreground)
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => onClick(cx))
      .child(label);
  },

  toggle(t, id, on, onClick) {
    return div()
      .id(id)
      .w(36)
      .h(20)
      .rounded(10)
      .p(2)
      .cursor_pointer()
      .bg(on ? t.accent : t.hover)
      .flex()
      .when(on, (el) => el.justify_end())
      .on_click((_e, cx) => onClick(cx))
      .child(
        div()
          .w(16)
          .h(16)
          .rounded(8)
          .bg(on ? t.accent_foreground : t.muted),
      );
  },

  segments(t, id, choices, now, onPick) {
    return h_flex()
      .h(S.controlHeight)
      .p(2)
      .gap(2)
      .items_center()
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .children(
        Object.entries(choices).map(([value, label]) =>
          div()
            .id(`${id}-${value}`)
            .h_full()
            .px(9)
            .flex()
            .items_center()
            .rounded(5)
            .text_size(12.5)
            .whitespace_nowrap()
            .cursor_pointer()
            .when(now === value, (el) => el.bg(t.raised).text_color(t.foreground).border_1().border_color(t.border))
            .when(now !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
            .on_click((_e, cx) => onPick(value, cx))
            .child(label),
        ),
      );
  },
};
