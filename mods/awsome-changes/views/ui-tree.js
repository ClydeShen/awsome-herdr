// Sidebar tree and group rows (docs/REQUIREMENTS.md §2.9).
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme } from "herdr";
import { PANEL as P, codeFont, UiIcon } from "./ui.js";

function chevronSlot(chevron, t) {
  if (chevron === null) return div().w(P.chevron).flex_none();
  return UiIcon(chevron ? "caret-down" : "caret-right", P.chevron).text_color(t.dim);
}

// A group's title (§2.9): the chevron in the content column, the label, a count, and actions that
// show while the pointer is on the row (`hovered`, kept by the caller through `onHover`).
export function GroupTitle({ id, open = true, title, count, actions = [], hovered = false, onHover, onClick }) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(P.title)
    .flex_none()
    .mx(P.inset)
    .px(P.rowPx)
    .gap(P.treeGap)
    .items_center()
    .rounded(P.radius)
    .text_size(P.titleText)
    .font_medium()
    .text_color(t.muted)
    .cursor_pointer()
    .on_hover((over, cx) => onHover?.(over, cx))
    .on_click((_e, cx) => onClick(cx))
    .child(UiIcon(open ? "caret-down" : "caret-right", P.chevron).text_color(t.dim))
    .child(h_flex().flex_shrink_1().min_w(0).gap(6).items_center().children(title))
    .when(count !== undefined && count !== null, (el) =>
      el.child(div().flex_none().px(5).rounded(P.radius).border_1().border_color(t.border).text_size(10).font_family(codeFont()).child(String(count))),
    )
    .child(div().flex_1())
    .when(hovered && actions.length > 0, (el) => el.child(h_flex().flex_none().gap(P.groupGap).children(actions)));
}

// A file or folder row (§2.9, the same row as Files' tree): guides, a chevron slot, the icon, the
// name in its status color, then a 64px slot for +N −N, or for `actions` while hovered.
// `flat`: a list without folders keeps no chevron slot, so its icons line up at the content line
// (x 10) with the icons around it (§4.5b B1).
export function TreeRow({
  id,
  depth = 0,
  chevron = null,
  flat = false,
  icon,
  name,
  color,
  strike = false,
  dir,
  delta,
  comments = 0,
  actions,
  selected,
  ringed = false,
  tip,
  onHover,
  onClick,
  onMenu,
}) {
  const t = theme();
  return (
    h_flex()
      .id(id)
      .relative()
      .h(P.tree)
      .flex_none()
      .pl(P.rowPx + depth * P.indent)
      .pr(P.rowPx)
      .gap(P.treeGap)
      .items_center()
      .rounded(P.radius)
      .cursor_pointer()
      .when(Boolean(selected), (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_hover((over, cx) => onHover?.(over, cx))
      .on_click((_e, cx) => onClick(cx))
      .when(Boolean(onMenu), (el) => el.on_mouse_down("right", (_e, cx) => onMenu(cx)))
      // The keyboard cursor: 1px accent inside the row, only while the panel has the keyboard (§2.3).
      .when(ringed, (el) => el.child(div().absolute().inset_0().rounded(P.radius).border_1().border_color(t.accent)))
      .children(
        Array.from({ length: depth }, (_, d) =>
          div()
            .absolute()
            .left(P.rowPx + d * P.indent + P.chevron / 2)
            .top(0)
            .bottom(0)
            .w(1)
            .bg(t.border),
        ),
      )
      .when(!flat, (el) => el.child(chevronSlot(chevron, t)))
      .child(icon)
      .child(
        div()
          .flex_none()
          .max_w(220)
          .truncate()
          .font_family(codeFont())
          .text_size(P.body)
          .text_color(color ?? t.foreground)
          .when(strike, (el) => el.line_through())
          .child(name),
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .font_family(codeFont())
          .text_size(P.secondary)
          .text_color(t.muted)
          .child(dir ?? ""),
      )
      .when(comments > 0, (el) =>
        el.child(
          h_flex()
            .flex_none()
            .gap(3)
            .items_center()
            .text_size(P.secondary)
            .font_family(codeFont())
            .text_color(t.muted)
            .child(UiIcon("chat-circle", 12).text_color(t.dim))
            .child(String(comments)),
        ),
      )
      .when(Boolean(actions), (el) => el.child(h_flex().w(P.delta).flex_none().justify_end().gap(P.groupGap).children(actions)))
      .when(!actions && Boolean(delta), (el) =>
        el.child(
          h_flex()
            .w(P.delta)
            .flex_none()
            .text_size(P.secondary)
            .font_family(codeFont())
            .child(
              div()
                .w(P.half)
                .text_right()
                .text_color(t.ansi2)
                .child(delta?.add ? `+${delta.add}` : ""),
            )
            .child(
              div()
                .w(P.half)
                .text_right()
                .text_color(t.ansi1)
                .child(delta?.del ? `−${delta.del}` : ""),
            ),
        ),
      )
  );
}
