import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { S, UI } from "./shared.js";

export const widgetMethods = {
  // An icon button: 24px, a 16px muted icon, a tooltip always; disabled ones fade and do nothing.
  iconButton(t, id, icon, tip, onClick, disabled = false) {
    return div()
      .id(id)
      .size(S.iconButton)
      .flex_none()
      .rounded(S.iconRadius)
      .flex()
      .items_center()
      .justify_center()
      .tooltip(tip)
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
    // shadcn Kbd: h-5 min-w-5 px-1 rounded-sm bg-muted text-xs font-medium text-muted-foreground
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

  // Pieces, as Herdr's Settings draws them -------------------------------

  heading(t, text) {
    return div().pt(18).pb(2).text_size(12).font_semibold().text_color(t.dim).child(text.toUpperCase());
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

  // 28px tall like every other control, so rows line up (docs/REQUIREMENTS.md 3).
  segments(t, id, choices, now, onPick) {
    return h_flex()
      .h(28)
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
            .px(10)
            .flex()
            .items_center()
            .rounded(5)
            .text_size(13)
            .cursor_pointer()
            .when(now === value, (el) => el.bg(t.raised).text_color(t.foreground).border_1().border_color(t.border))
            .when(now !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
            .on_click((_e, cx) => onPick(value, cx))
            .child(label),
        ),
      );
  },
};
