import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme } from "herdr";

export const CONFIRM = { width: 420, pad: 18, gap: 12, title: 15, text: 13, name: 20, button: 32, radius: 8, shown: 8 };

export function confirmHeight({ names = [], note, dontAsk = null }) {
  const lines = Math.min(names.length, CONFIRM.shown) + (names.length > CONFIRM.shown ? 1 : 0);
  let h = CONFIRM.pad * 2 + 24 + CONFIRM.gap + CONFIRM.button;
  if (lines) h += CONFIRM.gap + lines * CONFIRM.name + 12;
  if (note) h += CONFIRM.gap + 44;
  if (dontAsk !== null) h += CONFIRM.gap + 24;
  return h;
}

function inkOn(hex, t) {
  const lum = (h) => {
    const c = String(h ?? "")
      .replace("#", "")
      .slice(0, 6);
    const lin = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const [r, g, b] = [0, 2, 4].map((i) => lin(parseInt(c.slice(i, i + 2), 16)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  return ratio(t.foreground, hex) >= ratio(t.background, hex) ? t.foreground : t.background;
}

export function confirmKey(key, onConfirm, onCancel) {
  if (key === "enter") {
    onConfirm();
    return true;
  }
  if (key === "escape") {
    onCancel();
    return true;
  }
  return false;
}

export function confirmView({
  id,
  title,
  names = [],
  note,
  action,
  danger = true,
  dontAsk = null,
  onToggle,
  onConfirm,
  onCancel,
  mono,
  other = null,
  extra = null,
}) {
  const t = theme();
  const shown = names.slice(0, CONFIRM.shown),
    more = names.length - shown.length;
  const fill = danger ? t.blocked : t.accent;
  const button = (bid, label, bg, fg, border, act) =>
    h_flex()
      .id(bid)
      .h(CONFIRM.button)
      .px(14)
      .items_center()
      .rounded(CONFIRM.radius)
      .border_1()
      .border_color(border)
      .bg(bg)
      .text_color(fg)
      .cursor_pointer()
      .hover((s) => s.opacity(0.9))
      .on_click((_e, cx) => act(cx))
      .child(label);
  return v_flex()
    .id(id)
    .size_full()
    .p(CONFIRM.pad)
    .gap(CONFIRM.gap)
    .rounded(CONFIRM.radius)
    .bg(t.popover)
    .text_size(CONFIRM.text)
    .text_color(t.foreground)
    .child(
      v_flex()
        .flex_1()
        .min_h(0)
        .gap(CONFIRM.gap)
        .overflow_y_scrollbar()
        .child(div().text_size(CONFIRM.title).font_semibold().child(title))
        .when(shown.length > 0, (el) =>
          el.child(
            v_flex()
              .p(6)
              .rounded(6)
              .border_1()
              .border_color(t.border)
              .bg(t.raised)
              .font_family(mono ?? "JetBrains Mono")
              .children(shown.map((n) => div().h(CONFIRM.name).flex().items_center().px(4).truncate().child(n)))
              .when(more > 0, (l) =>
                l.child(
                  div().h(CONFIRM.name).flex().items_center().px(4).text_color(t.muted).tooltip(names.slice(CONFIRM.shown).join("\n")).child(`+${more} more`),
                ),
              ),
          ),
        )
        .when(Boolean(note), (el) => el.child(div().text_color(t.muted).child(note))),
    )
    .when(dontAsk !== null, (el) =>
      el.child(
        h_flex()
          .id(`${id}-ask`)
          .flex_none()
          .gap(8)
          .items_center()
          .cursor_pointer()
          .text_color(t.muted)
          .on_click((_e, cx) => onToggle?.(cx))
          .child(
            div()
              .size(14)
              .flex()
              .items_center()
              .justify_center()
              .rounded(3)
              .border_1()
              .border_color(dontAsk ? t.accent : t.input)
              .bg(dontAsk ? t.accent : t.popover)
              .when(Boolean(dontAsk), (el) => el.child(svg("mods/awsome-icons/ui/check.svg").size(10).text_color(t.accent_foreground))),
          )
          .child("Don’t ask again"),
      ),
    )
    .child(
      h_flex()
        .flex_none()
        .gap(8)
        .text_size(12)
        .when(Boolean(other), (el) =>
          el.child(
            button(
              `${id}-other`,
              other.label,
              other.danger ? t.blocked : t.raised,
              other.danger ? inkOn(t.blocked, t) : t.foreground,
              other.danger ? t.blocked : t.input,
              (cx) => other.onClick(cx),
            ),
          ),
        )
        .child(div().flex_1())
        .child(button(`${id}-no`, "Cancel", t.raised, t.foreground, t.input, (cx) => onCancel(cx)))
        .when(Boolean(extra), (el) => el.child(button(`${id}-extra`, extra.label, t.raised, t.foreground, t.input, (cx) => extra.onClick(cx))))
        .child(button(`${id}-yes`, action, fill, danger ? inkOn(fill, t) : t.accent_foreground, fill, (cx) => onConfirm(cx))),
    );
}
