// The design kit: Herdr's own conventions, measured from its shipped mods, as
// tokens and small components, with only what this mod uses. UI only: values in,
// callbacks out. Components return ordinary elements, so callers can chain.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex, Popover, TextView } from "gpui-base";
import { theme, settings } from "herdr";
import { fileIcon, isLight } from "../files/file-icons.js";

// Plain px: Herdr scales a mod's sizes by zoom itself.
export const TEXT = { badge: 10, caption: 11, small: 12, tab: 12.8, body: 13 };
// One turn of a spinning icon, the speed of Herdr's own spinner.
export const SPIN_MS = 900;

export const codeFont = () => settings().font_family ?? "JetBrains Mono";
// The terminals' size, so a file reads like the terminal beside it.
export const codeSize = () => settings().font_size ?? 14;

export const Icon = (name, size = 14) =>
  svg(`mods/awsome-viewer/icons/${name}.svg`).size(size).flex_none();

// A file's or folder's icon: Awsome Icons' full-colour one when it's installed, else this
// mod's own, tinted. t: the theme the caller already holds, so a row asks Herdr for nothing more.
export function FileIcon({ icons, path, dir = false, open = false, color, t, size = 14 }) {
  const picture = fileIcon(icons, path, { dir, open, light: isLight(t.background) });
  return picture ? image(picture).size(size).flex_none() : Icon(dir ? "folder" : "file", size).text_color(color);
}

export function IconButton({
  id,
  icon,
  label,
  onClick,
  disabled = false,
  spinning = false,
  small = false,
}) {
  const t = theme();
  return div()
    .id(id)
    .size(small ? 22 : 26)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(6)
    .text_color(t.dim)
    .accessibility_label(label)
    .tooltip(label)
    .when(!disabled, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onClick(cx);
        }),
    )
    .child(spinning ? Icon(icon, 15).spin(SPIN_MS) : Icon(icon, small ? 13 : 15));
}

// Herdr's own pane-header button (mods/pane): a 14px icon in p3, radius 4, dim until the pointer
// is on it. `active` marks the chosen one of a pair, with the selected fill the file tree's
// tool buttons use. The icon is a Phosphor one from Awsome Icons, by name.
export function PaneButton({ id, icon, label, onClick, active = false }) {
  const t = theme();
  return div()
    .id(id)
    .p(3)
    .flex_none()
    .rounded(4)
    .cursor_pointer()
    .text_color(active ? t.foreground : t.dim)
    .when(active, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .accessibility_label(label)
    .tooltip(label)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    })
    .child(svg(`mods/awsome-icons/ui/${icon}.svg`).size(14));
}

// A small labelled action, for a row with room to say what it does.
export function TextButton({ id, icon, label, onClick, disabled = false, active = false }) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(22)
    .flex_none()
    .px(6)
    .gap(4)
    .items_center()
    .rounded(4)
    .text_size(TEXT.caption)
    .text_color(active ? t.foreground : t.dim)
    .when(active, (el) => el.bg(t.selected))
    .when(!disabled, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onClick(cx);
        }),
    )
    .when(Boolean(icon), (el) => el.child(Icon(icon, 12)))
    .child(label);
}

// The same, as the trigger of a menu.
export function MenuButton({ id, label }) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(26)
    .flex_none()
    .px(8)
    .gap(5)
    .items_center()
    .rounded(6)
    .border_1()
    .border_color(t.border)
    .text_size(TEXT.small)
    .cursor_pointer()
    .accessibility_label(label)
    .hover((s) => s.bg(t.hover))
    .child(label)
    .child(Icon("chevron-down", 11).text_color(t.dim));
}

export function Message(text, error = false) {
  const t = theme();
  return div()
    .flex_none()
    .p(8)
    .text_size(TEXT.small)
    .whitespace_normal()
    .text_color(error ? t.ansi1 : t.dim)
    .child(text);
}

// Rendered Markdown, selectable, in Herdr's own TextView, the way its PR mod shows a description.
export const Markdown = (id, text) =>
  TextView.markdown(id, text).text_size(TEXT.body).w_full().min_w(0).scrollable(false).selectable(true);

function MenuBody({ id, width, focus, children, onKey }) {
  const t = theme();
  return v_flex()
    .id(`${id}-menu`)
    .w(width)
    .max_h(300)
    .overflow_y_scrollbar()
    .p(5)
    .gap(1)
    .rounded(7)
    .border_1()
    .border_color(t.border)
    .bg(t.popover)
    .text_color(t.foreground)
    .track_focus(focus)
    .on_key_down(onKey)
    .children(children);
}

// A chooser: a trigger and a popup of `choices`, with arrow keys, Enter and Esc.
// Each choice is {id, label, detail?, disabled?, divided?}. `value` marks the current one.
export function Select({
  id,
  label,
  prefix,
  trigger,
  choices,
  value,
  open,
  index,
  focus,
  triggerFocus,
  width = 200,
  anchor = "top_right",
  accessibilityLabel,
  small = false,
  onOpenChange,
  onMove,
  onChoose,
}) {
  const t = theme();
  const enabled = choices.filter((c) => !c.disabled);
  const button =
    trigger ??
    h_flex()
      .id(`${id}-trigger`)
      .h(small ? 26 : 32)
      .flex_none()
      .px(small ? 8 : 10)
      .gap(6)
      .items_center()
      .rounded(small ? 6 : 8)
      .border_1()
      .border_color(t.border)
      .text_size(TEXT.small)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .when(Boolean(triggerFocus), (el) =>
        el.track_focus(triggerFocus).on_key_down((event, cx) => {
          if (!["enter", "space", "down", "up"].includes(event.key)) return;
          cx.stop_propagation();
          onOpenChange(!open, cx);
        }),
      )
      .when(Boolean(prefix), (el) => el.child(div().text_color(t.dim).child(prefix)))
      .child(div().flex_1().min_w(0).truncate().child(label))
      .child(Icon("chevron-down", 11).text_color(t.dim));
  const onKey = (event, cx) => {
    if (event.key === "escape") {
      cx.stop_propagation();
      onOpenChange(false, cx);
    } else if ((event.key === "up" || event.key === "down") && enabled.length) {
      cx.stop_propagation();
      onMove((index + (event.key === "down" ? 1 : enabled.length - 1)) % enabled.length, cx);
    } else if (event.key === "enter" && enabled[index]) {
      cx.stop_propagation();
      onChoose(enabled[index], cx);
    }
  };
  const highlighted = enabled[index]?.id;
  const options = choices.flatMap((choice) => [
    ...(choice.divided ? [div().h(1).my(4).flex_none().bg(t.border)] : []),
    v_flex()
      .id(`${id}-option-${choice.id}`)
      .flex_none()
      .min_h(31)
      .px(8)
      .py(5)
      .gap(1)
      .justify_center()
      .rounded(7)
      .text_size(TEXT.tab)
      .text_color(choice.disabled ? t.dim : t.foreground)
      .role("list_box_option")
      .aria_selected(choice.id === value)
      .when(choice.id === highlighted, (el) => el.aria_active_descendant().bg(t.selected))
      .when(!choice.disabled, (el) =>
        el
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => onChoose(choice, cx)),
      )
      .child(div().truncate().child(choice.label))
      .when(Boolean(choice.detail), (el) =>
        el.child(div().truncate().text_size(TEXT.caption).text_color(t.dim).child(choice.detail)),
      ),
  ]);
  return Popover.new(id)
    .accessibility_label(accessibilityLabel ?? label)
    .open(open)
    .anchor(anchor)
    .track_focus(focus)
    .on_open_change((value, cx) => onOpenChange(value, cx))
    .trigger(button)
    .when(open, (el) => el.content(MenuBody({ id, width, focus, children: options, onKey })));
}

