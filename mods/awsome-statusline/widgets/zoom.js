import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { run, settings, theme, window } from "herdr";
import { keyFor } from "../key-caption.js";

const ZOOM_ICON = "mods/awsome-statusline/icons/zoom.svg";
const POPUP_WIDTH = 236;
const POPUP_HEIGHT = 82;

export function formatZoomChip(zoom = 1) {
  const pct = Math.round((zoom || 1) * 100);
  if (pct !== 100) {
    return { text: `${pct}%`, active: true, pin: true, tone: null, tip: `Zoom ${pct}%` };
  }
  return { text: "", active: false, pin: false, tone: null, tip: "Zoom (100%)" };
}

function keyTip(label, action, mac) {
  const cap = keyFor(action, mac, { section: "global" });
  return cap ? `${label} (${cap})` : label;
}

function stepButton({ id, label, tip, active = false, onClick, t }) {
  return h_flex()
    .id(id)
    .h(24)
    .px(8)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(5)
    .border(1)
    .border_color(active ? t.accent : t.input)
    .bg(t.raised)
    .text_size(12)
    .text_color(t.foreground)
    .cursor_pointer()
    .tooltip(tip)
    .hover((s) => s.bg(t.hover))
    .on_click(onClick)
    .child(label);
}

export const zoomWidget = {
  id: "zoom",
  name: "Zoom",

  read({ host }) {
    const chip = formatZoomChip(settings().zoom ?? 1);
    return {
      icon: ZOOM_ICON,
      ...chip,
      onClick: () => host.openWidgetPopup("zoom", POPUP_WIDTH, POPUP_HEIGHT),
    };
  },

  initPopup(state, _p, cx) {
    state.focus = cx.focus_handle();
    state.focus.focus();
  },

  renderPopup(state) {
    const t = theme();
    const mac = window()?.platform === "macos";
    const pct = Math.round((settings().zoom ?? 1) * 100);
    return v_flex()
      .id("statusline-zoom-popup")
      .size_full()
      .p(6)
      .gap(6)
      .rounded(8)
      .border(1)
      .border_color(t.border)
      .bg(t.popover)
      .shadow_md()
      .text_size(12.5)
      .text_color(t.foreground)
      .track_focus(state.focus)
      .child(
        h_flex()
          .h(26)
          .px(6)
          .gap(6)
          .flex_none()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(svg(ZOOM_ICON).size(13).flex_none().text_color(t.muted))
          .child(div().font_medium().text_size(12).child("Zoom"))
          .child(div().flex_1())
          .child(div().text_size(11).text_color(t.dim).child(`${pct}%`)),
      )
      .child(
        h_flex()
          .h(30)
          .px(6)
          .gap(8)
          .flex_none()
          .items_center()
          .child(div().flex_1().text_size(12).text_color(t.muted).child("Interface"))
          .child(
            h_flex()
              .gap(4)
              .flex_none()
              .items_center()
              .child(
                stepButton({
                  id: "zoom-out",
                  label: "-",
                  tip: keyTip("Zoom out", "app.zoom_out", mac),
                  t,
                  onClick: () => run("app.zoom_out"),
                }),
              )
              .child(
                stepButton({
                  id: "zoom-reset",
                  label: `${pct}%`,
                  tip: keyTip("Reset zoom", "app.zoom_reset", mac),
                  active: pct !== 100,
                  t,
                  onClick: () => run("app.zoom_reset"),
                }),
              )
              .child(
                stepButton({
                  id: "zoom-in",
                  label: "+",
                  tip: keyTip("Zoom in", "app.zoom_in", mac),
                  t,
                  onClick: () => run("app.zoom_in"),
                }),
              ),
          ),
      );
  },
};
