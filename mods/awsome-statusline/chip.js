import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { renderDropPocket } from "./drag.js";

function toneColor(tone, t) {
  if (!tone) return null;
  return t[tone] ?? null;
}

export function renderChip(entry, mode, side, t, host) {
  const drag = host.drag;
  if (drag?.active && drag.key === entry.key) {
    return renderDropPocket(drag, t, host);
  }
  const holdingSelf = Boolean(drag?.ready && !drag.active && drag.key === entry.key);
  const color = toneColor(entry.tone, t);
  const iconColor = color ?? (entry.active ? t.foreground : t.dim);
  const clickable = Boolean(entry.onClick || entry.choices || !entry.native);
  const customContent = mode === "full" && typeof entry.renderContent === "function" ? entry.renderContent(t) : null;
  return h_flex()
    .id(`statusline-${entry.key}`)
    .relative()
    .px(6)
    .py(2)
    .gap(6)
    .items_center()
    .rounded(5)
    .border(1)
    .border_color(holdingSelf ? t.accent : t.chrome)
    .when(holdingSelf, (el) => el.bg(t.raised).shadow_sm().opacity(0.85))
    .when(Boolean(color), (el) => el.text_color(color))
    .when(clickable && !holdingSelf, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(color ?? t.foreground)))
    .when(Boolean(entry.tip) && !drag?.active, (el) => el.tooltip(entry.tip))
    .transition("opacity", { duration: 120, easing: "ease-out" })
    .on_mouse_down("left", (event, cx) => host.beginChipDrag(entry, event, cx))
    .on_mouse_move((event, cx) => host.hoverChip(entry, side, event, cx))
    .on_mouse_up("left", (_event, cx) => host.finishChipDrag(cx))
    .on_click((_event, cx) => {
      if (host.consumeSuppressedClick()) return;
      host.activateEntry(entry, cx);
    })
    .when(Boolean(entry.icon) && !customContent, (el) => el.child(svg(entry.icon).size(13).flex_none().text_color(iconColor)))
    .when(Boolean(customContent), (el) => el.child(customContent))
    .when(!customContent && mode === "full" && Boolean(entry.text), (el) => el.child(entry.text));
}

export function renderSpacer(t, host) {
  const drag = host.drag;
  const dropLeftEnd = Boolean(drag?.active && drag.target && !drag.target.key && drag.target.side === "left");
  const dropRightStart = Boolean(drag?.active && drag.target && !drag.target.key && drag.target.side === "right");
  return div()
    .id("statusline-spacer")
    .relative()
    .flex_1()
    .h_full()
    .min_w(12)
    .on_mouse_move((event, cx) => host.hoverSpacer(event, cx))
    .on_mouse_up("left", (_event, cx) => host.finishChipDrag(cx))
    .when(dropLeftEnd, (el) => el.child(div().absolute().left(2).top(4).bottom(4).w(2).rounded(1).bg(t.accent)))
    .when(dropRightStart, (el) => el.child(div().absolute().right(2).top(4).bottom(4).w(2).rounded(1).bg(t.accent)));
}
