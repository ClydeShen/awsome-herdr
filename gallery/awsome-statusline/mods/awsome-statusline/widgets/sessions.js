import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, notify, panes, props, run, spaces, terminals, theme } from "herdr";
import { collectHiddenSessions, formatSessionAge, formatSessionsChip, statusLabel } from "./sessions-model.js";

const LAYERS_ICON = "mods/awsome-statusline/icons/layers.svg";
const UI_ICON = (name) => `mods/awsome-icons/ui/${name}.svg`;
const POPUP_WIDTH = 384;
const GUTTER_W = 16;
const ACTIONS_W = 76;

function popupHeight(data) {
  const sections = data.background.length > 0 && data.settled.length > 0 ? 2 : 0;
  const rows = Math.max(1, data.total);
  const bodyH = rows * 44 + Math.max(0, rows - 1) * 2 + sections * 24;
  return Math.min(420, Math.max(144, 52 + bodyH + 16));
}

function activeTabId(focus) {
  if (focus?.pane?.tab) return focus.pane.tab;
  return focus?.space?.tabs?.find((t) => t.active)?.id ?? null;
}

function iconButton({ id, icon, tip, danger = false, onClick, t }) {
  const color = danger ? t.blocked : t.muted;
  return h_flex()
    .id(id)
    .size(24)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(5)
    .cursor_pointer()
    .tooltip(tip)
    .hover((s) => s.bg(t.hover))
    .on_click((e, cx) => {
      e.stop_propagation?.();
      onClick(cx);
    })
    .child(svg(UI_ICON(icon)).size(13).flex_none().text_color(color));
}

function textAction({ id, label, danger = false, onClick, t }) {
  return h_flex()
    .id(id)
    .h(24)
    .px(8)
    .flex_none()
    .items_center()
    .rounded(5)
    .border(1)
    .border_color(danger ? t.blocked : t.input)
    .bg(t.raised)
    .text_size(11.5)
    .font_medium()
    .text_color(danger ? t.blocked : t.foreground)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click((e, cx) => {
      e.stop_propagation?.();
      onClick(cx);
    })
    .child(label);
}

function renderStatusDot(status, t) {
  let fill = null;
  if (status === "blocked") fill = t.blocked;
  else if (status === "working") fill = t.working;
  else if (status === "done") fill = t.done;
  else if (status === "idle") fill = t.muted;
  const dot = div()
    .size(6)
    .rounded(3)
    .when(Boolean(fill), (el) => el.bg(fill))
    .when(!fill, (el) => el.border(1).border_color(t.dim));
  return h_flex().w(GUTTER_W).flex_none().items_center().justify_center().child(dot);
}

function renderMetaParts(parts, t) {
  if (!parts.length) return null;
  const children = [];
  parts.forEach((part, index) => {
    if (index > 0) children.push(div().text_size(11).text_color(t.dim).child("·"));
    children.push(
      div()
        .text_size(11)
        .text_color(part.color)
        .when(Boolean(part.medium), (el) => el.font_medium())
        .child(part.text),
    );
  });
  return h_flex().gap(5).items_center().children(children);
}

function backgroundMeta(item, t) {
  const parts = [];
  const label = statusLabel(item.status);
  if (label) {
    let color = t.muted;
    if (item.status === "blocked") color = t.blocked;
    else if (item.status === "working") color = t.working;
    else if (item.status === "done") color = t.done;
    parts.push({ text: label, color, medium: item.status === "blocked" || item.status === "working" });
  }
  if (item.sameTab) parts.push({ text: "This tab", color: t.accent, medium: true });
  else parts.push({ text: item.isSubagent ? "Sub-agent" : "Background", color: t.muted });
  if (item.folder && parts.length < 3) parts.push({ text: item.folder, color: t.dim });
  return renderMetaParts(parts, t);
}

function settledMeta(item, now, t) {
  const parts = [];
  const label = statusLabel(item.status);
  if (label) {
    const color = item.status === "blocked" ? t.blocked : t.muted;
    parts.push({ text: label, color, medium: item.status === "blocked" });
  }
  if (item.panes > 1) parts.push({ text: `${item.panes} panes`, color: t.muted });
  const age = formatSessionAge(item.settledAt, now);
  if (age && parts.length < 3) parts.push({ text: age, color: t.dim });
  if (!parts.length) parts.push({ text: "Settled", color: t.dim });
  return renderMetaParts(parts, t);
}

function activateSession(item) {
  closeOverlay(props().overlay);
  if (item.kind === "background") {
    run("terminal.peek", { terminal: item.address });
    return;
  }
  run("space.select", { id: item.spaceId });
  run("tab.select", { id: item.tabId });
}

function splitAllBackground(items) {
  closeOverlay(props().overlay);
  items.forEach((item, index) => {
    run("terminal.keep", { terminal: item.address, place: index % 2 === 0 ? "right" : "down" });
  });
}

function killSession(item, state, cx) {
  state.confirmId = null;
  if (item.kind === "background") {
    run("terminal.kill", { terminal: item.address });
    notify({ title: "Stopped terminal", body: item.title, timeout: 2000 });
  } else {
    run("tab.close", { id: item.tabId });
    notify({ title: "Closed tab", body: item.title, timeout: 2000 });
  }
  cx.notify();
}

function renderRowActions(item, state, t) {
  if (state.confirmId === item.id) {
    return h_flex()
      .gap(4)
      .flex_none()
      .items_center()
      .child(
        textAction({
          id: `sess-cancel-${item.id}`,
          label: "Cancel",
          t,
          onClick: (cx) => {
            state.confirmId = null;
            cx.notify();
          },
        }),
      )
      .child(
        textAction({
          id: `sess-confirm-${item.id}`,
          label: item.kind === "background" ? "Stop" : "Close",
          danger: true,
          t,
          onClick: (cx) => killSession(item, state, cx),
        }),
      );
  }
  if (item.kind === "background") {
    return h_flex()
      .w(ACTIONS_W)
      .gap(2)
      .flex_none()
      .items_center()
      .justify_end()
      .child(
        iconButton({
          id: `sess-split-${item.id}`,
          icon: "columns",
          tip: "Open in split pane",
          t,
          onClick: () => {
            closeOverlay(props().overlay);
            run("terminal.keep", { terminal: item.address, place: "right" });
          },
        }),
      )
      .child(
        iconButton({
          id: `sess-keep-${item.id}`,
          icon: "tabs",
          tip: "Keep as tab",
          t,
          onClick: () => {
            closeOverlay(props().overlay);
            run("terminal.keep", { terminal: item.address, place: "tab" });
          },
        }),
      )
      .child(
        iconButton({
          id: `sess-stop-${item.id}`,
          icon: "stop",
          tip: "Stop terminal",
          danger: true,
          t,
          onClick: (cx) => {
            state.confirmId = item.id;
            cx.notify();
          },
        }),
      );
  }
  return h_flex()
    .w(ACTIONS_W)
    .gap(2)
    .flex_none()
    .items_center()
    .justify_end()
    .child(div().size(24).flex_none())
    .child(
      iconButton({
        id: `sess-open-${item.id}`,
        icon: "tabs",
        tip: "Restore tab",
        t,
        onClick: () => activateSession(item),
      }),
    )
    .child(
      iconButton({
        id: `sess-close-${item.id}`,
        icon: "x",
        tip: "Close tab",
        danger: true,
        t,
        onClick: (cx) => {
          state.confirmId = item.id;
          cx.notify();
        },
      }),
    );
}

function rowTooltip(item) {
  if (item.kind === "background") {
    const parts = [item.address, "Click to peek"];
    if (item.cwd) parts.push(item.cwd);
    return parts.join(" · ");
  }
  return `${item.spaceName} · ${item.title}`;
}

function renderSessionRow(item, index, now, state, t) {
  const isFocused = state.cursor === index;
  const meta = item.kind === "background" ? backgroundMeta(item, t) : settledMeta(item, now, t);
  return h_flex()
    .id(`sess-row-${item.id}`)
    .h(44)
    .px(8)
    .gap(8)
    .flex_none()
    .items_center()
    .rounded(7)
    .border(1)
    .border_color(isFocused ? t.accent : t.popover)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .tooltip(rowTooltip(item))
    .on_click(() => activateSession(item))
    .child(renderStatusDot(item.status, t))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .child(div().truncate().text_size(12.5).font_medium().text_color(t.foreground).child(item.title))
        .when(Boolean(meta), (el) => el.child(meta)),
    )
    .child(renderRowActions(item, state, t));
}

function renderSectionLabel(text, t) {
  return div().pl(32).pr(8).pt(4).pb(2).flex_none().text_size(11).font_medium().text_color(t.dim).child(text);
}

function moveCursor(state, delta, len, cx) {
  let base = state.cursor;
  if (base < 0) base = delta > 0 ? -1 : 0;
  state.cursor = (base + delta + len) % len;
  cx.stop_propagation();
  cx.notify();
}

function handlePopupKey(event, items, state, cx) {
  if (event.key === "escape" && state.confirmId) {
    state.confirmId = null;
    cx.stop_propagation();
    cx.notify();
    return;
  }
  if (state.confirmId || !items.length) return;
  if (event.key === "down") return moveCursor(state, 1, items.length, cx);
  if (event.key === "up") return moveCursor(state, -1, items.length, cx);
  if (event.key === "enter" && state.cursor >= 0 && state.cursor < items.length) {
    cx.stop_propagation();
    activateSession(items[state.cursor]);
  }
}

function headerSummary(data) {
  const parts = [];
  if (data.background.length > 0) parts.push(`${data.background.length} bg`);
  if (data.settled.length > 0) parts.push(`${data.settled.length} settled`);
  return parts.join(" · ");
}

export const sessionsWidget = {
  id: "sessions",
  name: "Sessions",

  read({ focus, host }) {
    const machine = focus.machine ?? null;
    const spaceId = focus.space?.id ?? null;
    const tabId = activeTabId(focus);
    const data = collectHiddenSessions({
      terminals: terminals(),
      panes: panes(),
      spaces: spaces(),
      machine,
      spaceId,
      tabId,
    });
    const chip = formatSessionsChip(data);
    if (!chip) return null;
    return {
      icon: LAYERS_ICON,
      text: chip.text,
      active: chip.active,
      pin: chip.pin,
      tone: chip.tone,
      tip: chip.tip,
      onClick: () => {
        host.openWidgetPopup("sessions", POPUP_WIDTH, popupHeight(data), { machine, spaceId, tabId });
      },
    };
  },

  initPopup(state, p, cx) {
    state.machine = p.machine ?? null;
    state.spaceId = p.spaceId ?? null;
    state.tabId = p.tabId ?? null;
    state.confirmId = null;
    state.cursor = -1;
    state.focus = cx.focus_handle();
    state.focus.focus();
  },

  renderPopup(state) {
    const t = theme();
    const now = Date.now();
    const data = collectHiddenSessions({
      terminals: terminals(),
      panes: panes(),
      spaces: spaces(),
      machine: state.machine,
      spaceId: state.spaceId,
      tabId: state.tabId,
    });
    const flat = [...data.background, ...data.settled];
    const showHeaders = data.background.length > 0 && data.settled.length > 0;
    const summary = headerSummary(data);

    const rows = [];
    if (showHeaders) rows.push(renderSectionLabel("Background", t));
    data.background.forEach((item, idx) => rows.push(renderSessionRow(item, idx, now, state, t)));
    if (showHeaders) rows.push(renderSectionLabel("Settled", t));
    data.settled.forEach((item, idx) => rows.push(renderSessionRow(item, data.background.length + idx, now, state, t)));

    return v_flex()
      .id("statusline-sessions-popup")
      .size_full()
      .p(8)
      .gap(6)
      .rounded(10)
      .border(1)
      .border_color(t.border)
      .bg(t.popover)
      .shadow_md()
      .text_size(12.5)
      .text_color(t.foreground)
      .track_focus(state.focus)
      .on_key_down((event, cx) => handlePopupKey(event, flat, state, cx))
      .child(
        h_flex()
          .h(30)
          .px(8)
          .gap(8)
          .flex_none()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(h_flex().w(GUTTER_W).flex_none().items_center().justify_center().child(svg(LAYERS_ICON).size(14).flex_none().text_color(t.muted)))
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .gap(6)
              .items_center()
              .child(div().flex_none().font_semibold().text_size(12.5).child("Sessions"))
              .when(Boolean(summary), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(summary))),
          )
          .when(data.background.length >= 2, (el) =>
            el.child(
              h_flex()
                .w(ACTIONS_W)
                .flex_none()
                .justify_end()
                .child(
                  textAction({
                    id: "sess-split-all",
                    label: "Split all",
                    t,
                    onClick: () => splitAllBackground(data.background),
                  }),
                ),
            ),
          ),
      )
      .child(
        v_flex()
          .id("sessions-list")
          .flex_1()
          .min_h(0)
          .gap(2)
          .overflow_y_scrollbar()
          .when(flat.length === 0, (el) =>
            el.child(v_flex().flex_1().py(18).items_center().justify_center().child(div().text_size(12).text_color(t.muted).child("No hidden sessions"))),
          )
          .children(rows)
          .child(div().h(12).flex_none()),
      );
  },
};
