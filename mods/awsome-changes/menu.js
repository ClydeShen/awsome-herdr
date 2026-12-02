import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme } from "herdr";
import { keyFor } from "./key-caption.js";

export const MENU = { margin: 6, pad: 5, radius: 8, row: 31, title: 24, px: 8, gap: 9, itemRadius: 7, text: 12.8, icon: 14, keys: 11, sep: 9, sepInset: 7 };

export function menuHeight(entries) {
  const rows = entries.filter((e) => e !== "-" && !e.title).length;
  const titles = entries.filter((e) => e !== "-" && e.title).length;
  const seps = entries.filter((e) => e === "-").length;
  return MENU.margin * 2 + 2 + MENU.pad * 2 + rows * MENU.row + titles * MENU.title + seps * MENU.sep;
}
export function menuWidth(entries) {
  const items = entries.filter((e) => e !== "-").map((e) => (e.title ? { label: e.title } : e));
  const label = Math.max(0, ...items.map((e) => e.label.length)) * 7.2;
  const keys = Math.max(0, ...items.map((e) => (e.keys ? e.keys.length * 7.4 + 24 : 0)));
  const w = MENU.margin * 2 + 2 + MENU.pad * 2 + MENU.px * 2 + MENU.icon + MENU.gap + label + keys;
  return Math.round(Math.min(340, Math.max(180, w)));
}

const entryHeight = (e) => (e === "-" ? MENU.sep : e.title ? MENU.title : MENU.row);

function subTop(entries, i) {
  return entries.slice(0, i).reduce((sum, e) => sum + entryHeight(e), 0);
}

const subLeft = (entries) => menuWidth(entries) - MENU.margin * 2 - 4;

export function menuFrame(entries) {
  let width = menuWidth(entries),
    height = menuHeight(entries);
  entries.forEach((e, i) => {
    if (!e || !e.submenu) return;
    width = Math.max(width, subLeft(entries) + menuWidth(e.submenu));
    height = Math.max(height, subTop(entries, i) + menuHeight(e.submenu));
  });
  return { width, height };
}

export function tidy(entries) {
  const out = [];
  for (const e of entries) {
    if (!e) continue;
    if (e === "-" && (out.length === 0 || out[out.length - 1] === "-")) continue;
    out.push(e);
  }
  while (out[out.length - 1] === "-") out.pop();
  return out;
}

export { keyFor };

export function menuKey(entries, at, key, run, close) {
  const live = entries.map((e, i) => (e !== "-" && !e.title && !e.disabled ? i : -1)).filter((i) => i >= 0);
  if (key === "escape") {
    close();
    return at;
  }
  if (key === "enter") {
    const e = entries[at];
    if (e && e !== "-" && !e.title && !e.disabled) run(e);
    return at;
  }
  if (key !== "up" && key !== "down") return null;
  if (!live.length) return at;
  const k = live.indexOf(at);
  if (k < 0) return key === "down" ? live[0] : live[live.length - 1];
  return live[(k + (key === "down" ? 1 : live.length - 1)) % live.length];
}

const alpha = (hex, a) =>
  `${String(hex).slice(0, 7)}${Math.round(a * 255)
    .toString(16)
    .padStart(2, "0")}`;
const darkTheme = (t) => {
  const c = String(t.popover).slice(1, 7);
  return parseInt(c.slice(0, 2), 16) + parseInt(c.slice(2, 4), 16) + parseInt(c.slice(4, 6), 16) < 384;
};

export function menuNav(state, entries, key, run, close) {
  const live = (list) => list.map((e, i) => (e !== "-" && !e.title && !e.disabled ? i : -1)).filter((i) => i >= 0);
  const step = (list, at, down) => {
    const l = live(list);
    if (!l.length) return at;
    const k = l.indexOf(at);
    if (k < 0) return down ? l[0] : l[l.length - 1];
    return l[(k + (down ? 1 : l.length - 1)) % l.length];
  };
  const parent = state.open ? entries.find((e) => e && e.id === state.open) : null;
  if (parent) {
    const sub = parent.submenu;
    if (key === "left" || key === "escape") {
      state.open = null;
      return true;
    }
    if (key === "up" || key === "down") {
      state.subAt = step(sub, state.subAt, key === "down");
      return true;
    }
    if (key === "enter" || key === "right") {
      const e = sub[state.subAt];
      if (e && e !== "-" && !e.title && !e.disabled) run(e);
      return true;
    }
    return false;
  }
  if (key === "escape") {
    close();
    return true;
  }
  if (key === "up" || key === "down") {
    state.at = step(entries, state.at, key === "down");
    return true;
  }
  const e = entries[state.at];
  if ((key === "enter" || key === "right") && e && e.submenu && !e.disabled) {
    state.open = e.id;
    state.subAt = live(e.submenu)[0] ?? -1;
    return true;
  }
  if (key === "enter" && e && e !== "-" && !e.title && !e.disabled) {
    run(e);
    return true;
  }
  return false;
}

export function menuView({ id, entries, at, run, t: given, open = null, subAt = -1, onOpen, onDismiss, onSize }) {
  const t = given ?? theme();
  const dangerBg = alpha(t.blocked, darkTheme(t) ? 0.2 : 0.1);
  const box = (bid, list, cursor, inner) =>
    div()
      .id(bid)
      .w(menuWidth(list))
      .h(menuHeight(list))
      .p(MENU.margin)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(
        v_flex()
          .size_full()
          .p(MENU.pad)
          .rounded(MENU.radius)
          .border_1()
          .border_color(t.border)
          .bg(t.popover)
          .shadow_md()
          .text_color(t.foreground)
          .text_size(MENU.text)
          .children(
            list.map((e, i) => {
              if (e === "-") return div().flex_none().mx(MENU.sepInset).my(4).h(1).bg(t.border);
              if (e.title)
                return div().h(MENU.title).flex_none().flex().items_center().px(MENU.px).text_size(11).font_medium().text_color(t.muted).child(e.title);
              const hot = e.danger ? dangerBg : t.hover;
              const lit = (i === cursor && !e.disabled) || (inner && e.submenu && e.id === open);
              return h_flex()
                .id(`${bid}-${e.id}`)
                .h(MENU.row)
                .flex_none()
                .px(MENU.px)
                .gap(MENU.gap)
                .items_center()
                .rounded(MENU.itemRadius)
                .text_color(e.danger ? t.blocked : t.foreground)
                .when(Boolean(e.disabled), (el) => el.opacity(0.5))
                .when(!e.disabled, (el) =>
                  el
                    .cursor_pointer()
                    .hover((s) => s.bg(hot))
                    .on_click((_ev, cx) => (e.submenu ? onOpen?.(e.id, cx) : run(e, cx))),
                )
                .when(Boolean(inner && onOpen), (el) =>
                  el.on_hover((h, cx) => {
                    if (h && !e.disabled) onOpen(e.submenu ? e.id : null, cx);
                  }),
                )
                .when(lit, (el) => el.bg(hot))
                .when(Boolean(e.disabled && e.reason), (el) => el.tooltip(e.reason))
                .child(
                  e.image
                    ? image(e.image).size(MENU.icon).flex_none()
                    : e.icon
                      ? svg(e.icon)
                          .size(MENU.icon)
                          .flex_none()
                          .text_color(e.danger ? t.blocked : t.muted)
                      : div().w(MENU.icon).flex_none(),
                )
                .child(div().flex_1().min_w(0).truncate().child(e.label))
                .when(Boolean(e.submenu), (el) => el.child(svg("mods/awsome-icons/ui/caret-right.svg").size(14).flex_none().text_color(t.muted)))
                .when(Boolean(e.keys && !e.submenu), (el) => el.child(div().flex_none().ml(16).text_size(MENU.keys).text_color(t.dim).child(e.keys)));
            }),
          ),
      );
  const k = open ? entries.findIndex((e) => e && e.id === open) : -1;
  const sub = k >= 0 ? entries[k].submenu : null;

  const frame = menuFrame(entries);

  return div()
    .id(id)
    .w(frame.width)
    .h(frame.height)
    .relative()
    .when(Boolean(onSize), (el) => el.on_size_change((size, cx) => onSize(size, cx)))
    .on_mouse_down("left", (_e, cx) => onDismiss?.(cx))
    .child(
      div()
        .absolute()
        .left(0)
        .top(0)
        .child(box(`${id}-main`, entries, at, true)),
    )
    .when(Boolean(sub), (el) =>
      el.child(
        div()
          .absolute()
          .left(subLeft(entries))
          .top(subTop(entries, k))
          .child(box(`${id}-sub`, sub, subAt, false)),
      ),
    );
}
