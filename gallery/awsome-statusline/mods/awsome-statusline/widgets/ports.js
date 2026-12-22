import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, exec, notify, setShared, shared, theme, window } from "herdr";
import { formatPortsChip, killListeningPort, openUrlCommand, scanListeningPorts } from "./ports-scan.js";

const PLUG_ICON = "mods/awsome-statusline/icons/plug.svg";
const UI_ICON = (name) => `mods/awsome-icons/ui/${name}.svg`;
const POLL_MS = 15000;
const PORTS_SYNC = "awsome-statusline.ports-sync";
const POPUP_WIDTH = 344;

function platformFor(machine) {
  return machine ? "linux" : (window()?.platform ?? "linux");
}

function popupHeight(count) {
  return Math.min(320, Math.max(118, 44 + Math.max(1, count) * 38 + 14));
}

function iconButton({ id, icon, tip, danger = false, spin = false, onClick, t }) {
  const iconEl = svg(UI_ICON(icon))
    .size(13)
    .flex_none()
    .text_color(danger ? t.blocked : t.muted);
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
    .on_click((_e, cx) => onClick(cx))
    .child(spin ? iconEl.spin(900) : iconEl);
}

function textAction({ id, label, danger = false, onClick, t }) {
  return h_flex()
    .id(id)
    .h(22)
    .px(8)
    .flex_none()
    .items_center()
    .rounded(5)
    .border(1)
    .border_color(danger ? t.blocked : t.input)
    .bg(t.raised)
    .text_size(11.5)
    .text_color(danger ? t.blocked : t.foreground)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onClick(cx))
    .child(label);
}

function runScan(state, cx, onDone) {
  if (state.scanning) return;
  const machine = state.machine ?? null;
  const platform = platformFor(machine);
  state.scanning = true;
  cx.notify();
  cx.spawn(async (cx) => {
    try {
      const next = await scanListeningPorts(platform, machine);
      if (state.closed || (state.machine ?? null) !== machine) return;
      state.ports = next;
      state.scanned = true;
      onDone?.(next);
    } finally {
      state.scanning = false;
      cx.notify();
    }
  });
}

function scheduleBarPoll(state, cx) {
  state.pollTimer?.cancel();
  state.pollTimer = cx.timer.after(POLL_MS, (cx) => {
    state.pollTimer = null;
    if (state.closed) return;
    if (window()?.active !== false) runScan(state, cx);
    scheduleBarPoll(state, cx);
  });
}

function renderPortRow(item, state, t) {
  const confirming = state.confirmPid === item.pid;
  const killing = state.killingPid === item.pid;
  const rowTip = `${item.address}:${item.port} · ${item.name} (PID ${item.pid})`;
  return h_flex()
    .id(`ports-row-${item.port}-${item.pid}`)
    .h(34)
    .px(8)
    .gap(8)
    .flex_none()
    .items_center()
    .rounded(6)
    .hover((s) => s.bg(t.hover))
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(8)
        .items_center()
        .tooltip(rowTip)
        .child(div().flex_none().font_semibold().text_color(t.foreground).child(`:${item.port}`))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(item.name))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(`PID ${item.pid}`)),
    )
    .when(killing, (el) => el.child(div().text_size(11).text_color(t.dim).child("Stopping…")))
    .when(!killing && confirming, (el) =>
      el.child(
        h_flex()
          .gap(4)
          .flex_none()
          .items_center()
          .child(
            textAction({
              id: `ports-cancel-${item.pid}`,
              label: "Cancel",
              t,
              onClick: (cx) => {
                state.confirmPid = null;
                cx.notify();
              },
            }),
          )
          .child(
            textAction({
              id: `ports-confirm-kill-${item.pid}`,
              label: "Stop",
              danger: true,
              t,
              onClick: (cx) => {
                state.confirmPid = null;
                state.killingPid = item.pid;
                cx.notify();
                cx.spawn(async (cx) => {
                  const res = await killListeningPort(item.pid, state.platform, state.machine);
                  if (state.closed) return;
                  state.killingPid = null;
                  if (res.ok) {
                    notify({ title: `Stopped :${item.port}`, body: `${item.name} (PID ${item.pid})`, level: "info", timeout: 2500 });
                    state.ports = state.ports.filter((p) => p.pid !== item.pid);
                    setShared(PORTS_SYNC, { at: Date.now(), machine: state.machine ?? null });
                    runScan(state, cx);
                  } else {
                    notify({ title: `Could not stop :${item.port}`, body: res.error, level: "error", timeout: 5000 });
                    cx.notify();
                  }
                });
              },
            }),
          ),
      ),
    )
    .when(!killing && !confirming, (el) =>
      el.child(
        h_flex()
          .gap(2)
          .flex_none()
          .items_center()
          .when(!state.machine, (row) =>
            row.child(
              iconButton({
                id: `ports-open-${item.port}-${item.pid}`,
                icon: "arrow-square-out",
                tip: `Open ${item.url} in browser`,
                t,
                onClick: () => {
                  const cmd = openUrlCommand(item.url, state.platform);
                  exec(cmd.program, cmd.args, {}).catch((e) =>
                    notify({ title: "Could not open browser", body: String(e?.message ?? e), level: "warning", timeout: 4000 }),
                  );
                },
              }),
            ),
          )
          .child(
            iconButton({
              id: `ports-copy-${item.port}-${item.pid}`,
              icon: "copy",
              tip: `Copy ${item.url}`,
              t,
              onClick: (cx) => {
                cx.write_to_clipboard(item.url);
                notify({ title: "Copied URL", body: item.url, timeout: 1500 });
              },
            }),
          )
          .child(
            iconButton({
              id: `ports-stop-${item.port}-${item.pid}`,
              icon: "stop",
              tip: `Stop ${item.name} on :${item.port}`,
              danger: true,
              t,
              onClick: (cx) => {
                state.confirmPid = item.pid;
                cx.notify();
              },
            }),
          ),
      ),
    );
}

export const portsWidget = {
  id: "ports",
  name: "Ports",

  init(state, cx) {
    state.ports = [];
    state.machine = null;
    state.scanning = false;
    state.scanned = false;
    state.closed = false;
    state.pollTimer = null;
    state.seenSync = shared(PORTS_SYNC)?.at ?? 0;
    if (checking()) return;
    runScan(state, cx);
    scheduleBarPoll(state, cx);
  },

  close(state) {
    state.closed = true;
    state.pollTimer?.cancel();
    state.pollTimer = null;
  },

  read({ focus, state, host, cx }) {
    const machine = focus.machine ?? null;
    const sync = shared(PORTS_SYNC);
    const machineChanged = state.machine !== machine;
    const syncChanged = Boolean(sync?.at && sync.at > (state.seenSync ?? 0));
    if (machineChanged) {
      state.machine = machine;
      state.ports = [];
      state.scanned = false;
    }
    if (syncChanged) state.seenSync = sync.at;
    if ((machineChanged || syncChanged) && cx && !checking()) {
      cx.spawn(async (cx) => {
        await null;
        if (!state.closed) runScan(state, cx);
      });
    }
    const { text, tip } = formatPortsChip(state.ports);
    return {
      icon: PLUG_ICON,
      text,
      tip,
      active: state.ports.length > 0,
      onClick: () => {
        host.openWidgetPopup("ports", POPUP_WIDTH, popupHeight(state.ports.length), {
          machine,
          platform: platformFor(machine),
          ports: state.ports,
        });
      },
    };
  },

  initPopup(state, p, cx) {
    state.machine = p.machine ?? null;
    state.platform = p.platform ?? platformFor(state.machine);
    state.ports = Array.isArray(p.ports) ? p.ports : [];
    state.scanning = false;
    state.scanned = state.ports.length > 0;
    state.confirmPid = null;
    state.killingPid = null;
    state.closed = false;
    state.focus = cx.focus_handle();
    state.focus.focus();
    if (!checking()) runScan(state, cx);
  },

  closePopup(state) {
    state.closed = true;
  },

  renderPopup(state) {
    const t = theme();
    const countText = state.ports.length ? String(state.ports.length) : "";
    const hostNote = state.machine ? ` · ${state.machine}` : "";
    return v_flex()
      .id("statusline-ports-popup")
      .size_full()
      .p(6)
      .gap(4)
      .rounded(8)
      .border(1)
      .border_color(t.border)
      .bg(t.popover)
      .shadow_md()
      .text_size(12.5)
      .text_color(t.foreground)
      .track_focus(state.focus)
      .on_key_down((event, cx) => {
        if (event.key === "escape" && state.confirmPid !== null) {
          state.confirmPid = null;
          cx.stop_propagation();
          cx.notify();
        }
      })
      .child(
        h_flex()
          .h(28)
          .px(6)
          .gap(6)
          .flex_none()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(svg(PLUG_ICON).size(13).flex_none().text_color(t.muted))
          .child(div().font_medium().text_size(12).child(`Listening ports${hostNote}`))
          .when(Boolean(countText), (el) => el.child(div().text_size(11).text_color(t.dim).child(countText)))
          .child(div().flex_1())
          .child(
            iconButton({
              id: "ports-refresh",
              icon: "arrows-clockwise",
              tip: state.scanning ? "Scanning ports…" : "Refresh listening ports",
              spin: state.scanning,
              t,
              onClick: (cx) => runScan(state, cx),
            }),
          ),
      )
      .child(
        v_flex()
          .id("ports-list")
          .flex_1()
          .min_h(0)
          .gap(2)
          .overflow_y_scrollbar()
          .when(state.ports.length === 0, (el) =>
            el.child(
              v_flex()
                .flex_1()
                .py(18)
                .items_center()
                .justify_center()
                .child(
                  div()
                    .text_size(12)
                    .text_color(t.muted)
                    .child(state.scanning ? "Scanning…" : "No listening ports"),
                ),
            ),
          )
          .children(state.ports.map((item) => renderPortRow(item, state, t)))
          .child(div().h(12).flex_none()),
      );
  },
};
