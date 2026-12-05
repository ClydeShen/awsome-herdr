import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex, Popover, TextView } from "gpui-base";
import { theme, settings } from "herdr";
import { fileIcon, isLight } from "../files/file-icons.js";
import { HSCROLL_BAR_HEIGHT, HSCROLL_TRACK_PAD, offsetFromTrackClick, thumbMetrics } from "../hscroll.js";

export const TEXT = { badge: 10, caption: 11, small: 12, tab: 12.8, body: 13 };

export const SPIN_MS = 900;

export const zoomScale = () => settings().zoom || 1;

export const codeFont = () => settings().font_family ?? "JetBrains Mono";

export const codeSize = () => settings().font_size ?? 14;

export const Icon = (name, size = 14) => svg(`mods/awsome-viewer/icons/${name}.svg`).size(size).flex_none();

export function FileIcon({ icons, path, dir = false, open = false, color, t, size = 14 }) {
  const picture = fileIcon(icons, path, { dir, open, light: isLight(t.background) });
  return picture ? image(picture).size(size).flex_none() : Icon(dir ? "folder" : "file", size).text_color(color);
}

export function IconButton({ id, icon, label, onClick, disabled = false, spinning = false, small = false }) {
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
    .when(Boolean(onClick), (el) =>
      el.on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
      }),
    )
    .child(svg(`mods/awsome-icons/ui/${icon}.svg`).size(14));
}

export function TextButton({ id, icon, label, tip = null, onClick, disabled = false, active = false }) {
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
    .when(Boolean(tip), (el) => el.tooltip(tip))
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

export const Markdown = (id, text) => TextView.markdown(id, text).text_size(TEXT.body).w_full().min_w(0).scrollable(false).selectable(true);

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
      .when(Boolean(choice.detail), (el) => el.child(div().truncate().text_size(TEXT.caption).text_color(t.dim).child(choice.detail))),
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

export function HScrollbar({ id, offset, contentW, viewportW, trackW, dragging, hovered, onHover, onStartDrag }) {
  const metrics = thumbMetrics({ offset, contentW, viewportW, trackW });
  if (!metrics) return null;
  const t = theme();
  let thumbColor = t.dim;
  if (dragging) thumbColor = t.foreground;
  else if (hovered) thumbColor = t.muted;
  return div()
    .id(id)
    .h(HSCROLL_BAR_HEIGHT)
    .w_full()
    .flex_none()
    .relative()
    .bg(t.background)
    .border_t(1)
    .border_color(t.border)
    .cursor_pointer()
    .on_hover((over, cx) => onHover?.(over, cx))
    .on_mouse_down("left", (e, cx) => {
      cx.stop_propagation();
      const zoom = zoomScale();
      const localX = (e.local_position?.x ?? 0) / zoom;
      const screenX = (e.position?.x ?? 0) / zoom;
      const thumbStart = HSCROLL_TRACK_PAD + metrics.thumbX;
      const thumbEnd = thumbStart + metrics.thumbW;
      const inside = localX >= thumbStart && localX <= thumbEnd;
      const jumped = inside ? null : offsetFromTrackClick(localX, metrics);
      onStartDrag(
        {
          startX: screenX,
          startOffset: inside ? offset : jumped,
          maxThumbX: metrics.maxThumbX,
          maxOffset: metrics.maxOffset,
          jumped,
        },
        cx,
      );
    })
    .child(
      div()
        .absolute()
        .top(2)
        .left(HSCROLL_TRACK_PAD + metrics.thumbX)
        .w(metrics.thumbW)
        .h(6)
        .rounded(3)
        .bg(thumbColor),
    );
}
