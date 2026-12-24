import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, setShared, shared, theme, window } from "herdr";
import { computePace, formatResetCountdown, formatUsageChip, meterToneKey, normalizePinned, togglePinned } from "./usage/model.js";
import { cacheToneKey } from "./usage/cache-hit.js";
import { fetchAllUsage } from "./usage/providers.js";

const GAUGE_ICON = "mods/awsome-statusline/icons/gauge.svg";
const REFRESH_ICON = "mods/awsome-icons/ui/arrows-clockwise.svg";
const CHECK_ICON = "mods/awsome-icons/ui/check.svg";
const USAGE_SYNC = "awsome-statusline.usage-sync";
const USAGE_PINNED = "awsome-statusline.usage-pinned";
const PINNED_STORAGE = "usage-pinned";
const POLL_MS = 300_000;
const POPUP_WIDTH = 384;
const BAR_WIDTH = 334;

function readPinnedStorage() {
  const fromShared = shared(USAGE_PINNED);
  if (Array.isArray(fromShared)) return normalizePinned(fromShared);
  try {
    return normalizePinned(JSON.parse(localStorage.getItem(PINNED_STORAGE) ?? "[]"));
  } catch {
    return [];
  }
}

function savePinned(list) {
  const next = normalizePinned(list);
  setShared(USAGE_PINNED, next);
  return next;
}

function updatedLabel(at, now = Date.now()) {
  if (!at) return "";
  const mins = Math.max(0, Math.floor((now - at) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ago`;
}

function popupHeight(reports) {
  if (!reports?.length) return 132;
  let h = 64;
  for (const r of reports) {
    const meterCount = r.meters?.length ?? 0;
    h += 48 + meterCount * 40 + Math.max(0, meterCount - 1) * 10 + 10;
  }
  return Math.min(520, Math.max(146, h));
}

function runFetch(state, cx, broadcast = false) {
  if (state.loading) return;
  const machine = state.machine ?? null;
  state.loading = true;
  cx.notify();
  cx.spawn(async (cx) => {
    try {
      const reports = await fetchAllUsage({ machine, previous: state.reports });
      if (state.closed || (state.machine ?? null) !== machine) return;
      state.reports = reports;
      state.updatedAt = Date.now();
      if (broadcast) setShared(USAGE_SYNC, { at: state.updatedAt, machine, reports });
    } finally {
      state.loading = false;
      cx.notify();
    }
  });
}

function schedulePoll(state, cx) {
  state.pollTimer?.cancel();
  state.pollTimer = cx.timer.after(POLL_MS, (cx) => {
    state.pollTimer = null;
    if (state.closed) return;
    if (window()?.active !== false) runFetch(state, cx);
    schedulePoll(state, cx);
  });
}

function renderBarMiniItem(item, explicit, t) {
  const barW = explicit ? 36 : 44;
  const fillW = Math.max(item.remainingPct > 0 ? 3 : 0, Math.round((barW * item.remainingPct) / 100));
  const color = t[meterToneKey(item.remainingPct)] ?? t.accent;
  return h_flex()
    .gap(5)
    .items_center()
    .flex_none()
    .when(explicit, (el) => el.child(div().text_size(11.5).text_color(t.muted).child(item.shortName)))
    .child(
      div()
        .w(barW)
        .h(5)
        .rounded(3)
        .bg(t.raised)
        .overflow_hidden()
        .child(div().h_full().w(fillW).rounded(3).bg(color).transition("width", { duration: 180, easing: "ease-out" })),
    )
    .child(div().text_size(11.5).text_color(t.foreground).child(`${item.remainingPct}%`));
}

function renderStatusBarContent(chip, t) {
  const iconColor = chip.tone ? (t[chip.tone] ?? t.foreground) : t.muted;
  if (chip.style !== "bar") {
    return h_flex().gap(6).items_center().child(svg(GAUGE_ICON).size(13).flex_none().text_color(iconColor)).child(div().child(chip.text));
  }
  return h_flex()
    .gap(8)
    .items_center()
    .child(svg(GAUGE_ICON).size(13).flex_none().text_color(iconColor))
    .children(chip.items.map((item) => renderBarMiniItem(item, chip.explicit, t)));
}

function renderPinCheckbox(report, pinned, onToggle, t) {
  return h_flex()
    .id(`usage-pin-${report.id}`)
    .size(20)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(4)
    .cursor_pointer()
    .tooltip(pinned ? "Hide from status bar" : "Show on status bar")
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onToggle(cx))
    .child(
      h_flex()
        .size(15)
        .items_center()
        .justify_center()
        .rounded(4)
        .border(1)
        .border_color(pinned ? t.accent : t.input)
        .bg(pinned ? t.accent : t.background)
        .when(pinned, (el) => el.child(svg(CHECK_ICON).size(10).flex_none().text_color(t.accent_foreground))),
    );
}

function renderMeter(meter, now, t) {
  const rem = meter.remainingPct ?? 0;
  const fillW = Math.max(rem > 0 ? 4 : 0, Math.round((BAR_WIDTH * rem) / 100));
  const color = t[meterToneKey(rem)] ?? t.accent;
  const reset = formatResetCountdown(meter.resetMs, now);
  const pace = computePace(meter, now);
  return v_flex()
    .gap(5)
    .flex_none()
    .child(
      h_flex()
        .gap(6)
        .items_center()
        .child(div().text_size(12).font_medium().text_color(t.foreground).child(meter.label))
        .when(Boolean(reset), (el) => el.child(div().text_size(11.5).text_color(t.muted).child(`· ${reset}`)))
        .child(div().flex_1())
        .when(pace === "fast", (el) => el.child(div().text_size(11).font_medium().text_color(t.ansi3).child("Fast")))
        .child(div().w(36).flex_none().text_right().text_size(12).font_semibold().text_color(t.foreground).child(`${rem}%`)),
    )
    .child(
      div()
        .w(BAR_WIDTH)
        .h(6)
        .rounded(3)
        .bg(t.raised)
        .overflow_hidden()
        .child(div().h_full().w(fillW).rounded(3).bg(color).transition("width", { duration: 180, easing: "ease-out" })),
    );
}

function renderProviderSection(report, state, now, t) {
  const hasCache = report.cacheHitPct !== null && report.cacheHitPct !== undefined;
  const pinned = state.pinned.includes(report.id);
  return v_flex()
    .id(`usage-provider-${report.id}`)
    .p(12)
    .gap(10)
    .flex_none()
    .rounded(8)
    .bg(t.surface)
    .border(1)
    .border_color(pinned ? t.accent : t.border)
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(
          renderPinCheckbox(
            report,
            pinned,
            (cx) => {
              state.pinned = savePinned(togglePinned(state.pinned, report.id));
              cx.notify();
            },
            t,
          ),
        )
        .child(div().font_semibold().text_size(13).text_color(t.foreground).child(report.name))
        .when(Boolean(report.plan), (el) => el.child(div().text_size(11).text_color(t.muted).child(report.plan)))
        .child(div().flex_1())
        .when(hasCache, (el) =>
          el.child(
            div()
              .id(`usage-cache-${report.id}`)
              .text_size(11)
              .font_medium()
              .text_color(t[cacheToneKey(report.cacheHitPct)] ?? t.muted)
              .tooltip("Prompt cache hit rate")
              .child(`Cache ${report.cacheHitPct}%`),
          ),
        )
        .when(Boolean(report.note), (el) => el.child(div().text_size(11).text_color(t.ansi3).child(report.note))),
    )
    .when((report.meters?.length ?? 0) > 0, (el) =>
      el.child(
        v_flex()
          .gap(10)
          .children((report.meters ?? []).map((m) => renderMeter(m, now, t))),
      ),
    );
}

export const usageWidget = {
  id: "usage",
  name: "Agent usage",

  init(state, cx) {
    state.reports = [];
    state.machine = null;
    state.loading = false;
    state.updatedAt = 0;
    state.closed = false;
    state.pollTimer = null;
    state.pinned = readPinnedStorage();
    state.seenSync = shared(USAGE_SYNC)?.at ?? 0;
    if (checking()) return;
    runFetch(state, cx);
    schedulePoll(state, cx);
  },

  close(state) {
    state.closed = true;
    state.pollTimer?.cancel();
    state.pollTimer = null;
  },

  read({ focus, state, host, settings, cx }) {
    const machine = focus.machine ?? null;
    const pinnedShared = shared(USAGE_PINNED);
    if (Array.isArray(pinnedShared)) {
      const nextPinned = normalizePinned(pinnedShared);
      if (JSON.stringify(nextPinned) !== JSON.stringify(state.pinned)) {
        state.pinned = nextPinned;
        localStorage.setItem(PINNED_STORAGE, JSON.stringify(nextPinned));
      }
    }
    const sync = shared(USAGE_SYNC);
    if (sync?.at && sync.at > (state.seenSync ?? 0) && (sync.machine ?? null) === machine) {
      state.seenSync = sync.at;
      state.reports = Array.isArray(sync.reports) ? sync.reports : state.reports;
      state.updatedAt = sync.at;
    }
    if (state.machine !== machine) {
      state.machine = machine;
      state.reports = [];
      state.updatedAt = 0;
      if (cx && !checking()) {
        cx.spawn(async (cx) => {
          await null;
          if (!state.closed) runFetch(state, cx);
        });
      }
    }
    const style = settings?.usage?.style ?? "bar";
    const chip = formatUsageChip(state.reports, { style, pinned: state.pinned });
    return {
      icon: GAUGE_ICON,
      text: chip.text,
      active: chip.active,
      pin: chip.pin,
      tone: chip.tone,
      tip: chip.tip,
      customWidth: chip.customWidth,
      renderContent: chip.items.length ? (t) => renderStatusBarContent(chip, t) : null,
      onClick: () => {
        host.openWidgetPopup("usage", POPUP_WIDTH, popupHeight(state.reports), {
          machine,
          reports: state.reports,
          updatedAt: state.updatedAt,
          pinned: state.pinned,
        });
      },
    };
  },

  initPopup(state, p, cx) {
    state.machine = p.machine ?? null;
    state.reports = Array.isArray(p.reports) ? p.reports : [];
    state.updatedAt = p.updatedAt ?? 0;
    state.pinned = normalizePinned(p.pinned ?? readPinnedStorage());
    state.loading = false;
    state.closed = false;
    state.focus = cx.focus_handle();
    state.focus.focus();
    const stale = !state.updatedAt || Date.now() - state.updatedAt > 60_000;
    if (!checking() && (stale || !state.reports.length)) runFetch(state, cx, true);
  },

  closePopup(state) {
    state.closed = true;
  },

  renderPopup(state) {
    const t = theme();
    const now = Date.now();
    const age = updatedLabel(state.updatedAt, now);
    const refreshIcon = svg(REFRESH_ICON).size(14).flex_none().text_color(t.muted);
    return v_flex()
      .id("statusline-usage-popup")
      .size_full()
      .p(12)
      .gap(10)
      .rounded(10)
      .border(1)
      .border_color(t.border)
      .bg(t.popover)
      .shadow_md()
      .text_size(12.5)
      .text_color(t.foreground)
      .track_focus(state.focus)
      .child(
        h_flex()
          .h(28)
          .pb(6)
          .gap(8)
          .flex_none()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(svg(GAUGE_ICON).size(14).flex_none().text_color(t.muted))
          .child(div().font_semibold().text_size(13).child("Agent usage"))
          .child(div().flex_1())
          .when(Boolean(age), (el) => el.child(div().text_size(11).text_color(t.dim).child(age)))
          .child(
            h_flex()
              .id("usage-refresh")
              .size(26)
              .flex_none()
              .items_center()
              .justify_center()
              .rounded(6)
              .cursor_pointer()
              .tooltip(state.loading ? "Refreshing…" : "Refresh usage")
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => runFetch(state, cx, true))
              .child(state.loading ? refreshIcon.spin(900) : refreshIcon),
          ),
      )
      .child(
        v_flex()
          .id("usage-list")
          .flex_1()
          .min_h(0)
          .gap(10)
          .overflow_y_scrollbar()
          .when(state.reports.length === 0, (el) =>
            el.child(
              v_flex()
                .flex_1()
                .py(24)
                .items_center()
                .justify_center()
                .child(
                  div()
                    .text_size(12.5)
                    .text_color(t.muted)
                    .child(state.loading ? "Checking usage…" : "No agent usage found"),
                ),
            ),
          )
          .children(state.reports.map((report) => renderProviderSection(report, state, now, t)))
          .child(div().h(12).flex_none()),
      );
  },
};
