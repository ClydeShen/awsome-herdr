// Form and popup controls for Awsome Changes.
import { div } from "gpui-kit";
import { h_flex, v_flex, Popover, Textarea } from "gpui-base";
import { theme } from "herdr";
import { TEXT, RADIUS, SIZE, SPIN_MS, PANEL as P, Icon, UiIcon } from "./ui.js";

// The one text button (§2.2): raised background, 1px input border, foreground text, the hover
// layer on top; 24 high in a panel (shadcn Button size sm), radius 6, text 12.
export function TextButton({ id, label, onClick, disabled = false, primary = false, tip = null }) {
  const t = theme();
  const isPrimary = primary && !disabled;
  const fallbackColor = disabled ? t.dim : t.foreground;
  const textColor = isPrimary ? t.accent_foreground : fallbackColor;
  return h_flex()
    .id(id)
    .h(24)
    .flex_none()
    .px(10)
    .items_center()
    .justify_center()
    .rounded(6)
    .bg(isPrimary ? t.accent : t.raised)
    .when(!isPrimary, (el) => el.border_1().border_color(t.input ?? t.border))
    .text_size(P.text)
    .text_color(textColor)
    .when(Boolean(tip), (el) => el.tooltip(tip))
    .when(!disabled, (el) =>
      el
        .cursor_pointer()
        .hover((s) => (isPrimary ? s.opacity(0.9) : s.bg(t.hover)))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onClick(cx);
        }),
    )
    .child(label);
}

// A multi-line field, the look of Herdr's commit message field.
// Embedded fields share the surrounding border with their action button.
export function TextBox({ id, state, focused, label, height = 84, embedded = false }) {
  const t = theme();
  return Textarea.new(state)
    .id(id)
    .w_full()
    .h(height)
    .px(10)
    .pt(7)
    .pb(7)
    .rounded(RADIUS.button)
    .when(!embedded, (el) => el.border_1().border_color(focused ? t.accent : t.border))
    .when(embedded, (el) => el.flex_1().min_w(0))
    .text_size(TEXT.small)
    .text_color(t.foreground)
    .accessibility_label(label);
}

// A primary action and, joined to it, the trigger for choosing another one.
// `spinning`: an operation runs (§4.11), the icon turns as Herdr's spinner does.
export function SplitButton({ id, icon, label, enabled, reason, onClick, menu, spinning = false, tip = null }) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(SIZE.button)
    .w_full()
    .gap(1)
    .items_center()
    .text_size(TEXT.small)
    .child(
      h_flex()
        .id(`${id}-main`)
        .h_full()
        .flex_1()
        .min_w(0)
        .px(14)
        .gap(7)
        .items_center()
        .justify_center()
        .rounded_l(RADIUS.button)
        .bg(t.raised)
        .border_1()
        .border_color(t.input)
        .text_color(enabled ? t.foreground : t.dim)
        .accessibility_label(label)
        .when(!enabled && Boolean(reason), (el) => el.tooltip(reason))
        .when(enabled && Boolean(tip), (el) => el.tooltip(tip))
        .when(enabled, (el) =>
          el
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => onClick(cx)),
        )
        .child(spinning ? UiIcon(icon, 14).spin(SPIN_MS) : UiIcon(icon, 14))
        .child(label),
    )
    .child(menu);
}

export function SplitTrigger({ id, label }) {
  const t = theme();
  return div()
    .id(id)
    .w(30)
    .h(SIZE.button)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded_r(RADIUS.button)
    .bg(t.raised)
    .border_1()
    .border_color(t.input)
    .text_color(t.foreground)
    .cursor_pointer()
    .accessibility_label(label)
    .tooltip(label)
    .hover((s) => s.bg(t.hover))
    .child(Icon("chevron-down", 12));
}

// A popup anchored to its trigger.
export function Menu({ id, open, onOpenChange, focus, trigger, children, width = 200, anchor = "top_right" }) {
  const t = theme();
  const body = v_flex()
    .id(`${id}-body`)
    .w(width)
    .p(5)
    .gap(1)
    .rounded(RADIUS.row)
    .border_1()
    .border_color(t.border)
    .bg(t.popover)
    .text_color(t.foreground)
    .track_focus(focus)
    .on_key_down((event, cx) => {
      if (event.key !== "escape") return;
      cx.stop_propagation();
      onOpenChange(false, cx);
    })
    .children(children);
  return Popover.new(id)
    .open(open)
    .anchor(anchor)
    .track_focus(focus)
    .on_open_change((value, cx) => onOpenChange(value, cx))
    .trigger(trigger)
    .when(open, (el) => el.content(body));
}

export function MenuOption({ id, icon, label, selected, onClick }) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(SIZE.menu)
    .flex_none()
    .px(8)
    .gap(9)
    .items_center()
    .rounded(RADIUS.row)
    .cursor_pointer()
    .text_size(TEXT.menu)
    .role("menu_item_radio")
    .aria_selected(Boolean(selected))
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onClick(cx))
    .child((icon.includes("/") ? UiIcon(icon, 14) : Icon(icon, 14)).text_color(t.muted))
    .child(div().flex_1().child(label))
    .when(selected, (el) => el.child(Icon("check", 14)));
}
