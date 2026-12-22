import { View } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, focused, home, panes, props, run, spaces, theme, shared, setShared, openOverlay, settings } from "herdr";
import { menuFrame } from "./menu.js";
import { newRequests } from "./request-queue.js";
import { later as runLater } from "./later.js";
import { loadSettings } from "./settings.js";
import { RESET_LAYOUT_CHOICE, hiddenOf, toggleHidden, statusMenuChoices } from "./visibility.js";
import { BAR_PAD, arrangeEntries, gapBetween, hasCustomArrangement, normalizeArrangement, shrink } from "./engine.js";
import { resolveFocusedContext } from "./focus.js";
import { dragMethods } from "./drag.js";
import { renderChip, renderSpacer } from "./chip.js";
import { applyWheelZoom } from "./wheel-zoom.js";
import { BUILTIN_WIDGETS } from "./widgets/index.js";

const DEFAULT_SETTINGS = {
  usage: { style: "bar" },
};

const ITEMS = "awsome-statusline.items";
const CLICK = "awsome-statusline.click";
const HIDDEN = "awsome-statusline.hidden";
const SHOW_ITEM = "awsome-statusline.show";
const REQUESTS = "awsome-statusline.requests";
const LAST_WIDTH = "width";
const LAYOUT_KEY = "layout";

function readArrangement() {
  try {
    return normalizeArrangement(JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "null"));
  } catch {
    return null;
  }
}

class AwsomeStatusline extends View {
  init(given, cx) {
    const p = props() ?? given ?? {};
    if (p.popup) {
      this.popupWidget = BUILTIN_WIDGETS.find((w) => w.id === p.popup) ?? null;
      this.popupState = {};
      this.popupWidget?.initPopup?.(this.popupState, p, cx);
      return;
    }

    this.startedAt = Date.now();
    this.handled = {};
    this.widgetState = {};
    this.widgetMap = new Map();
    this.press = null;
    this.drag = null;
    this.dragHoldTimer = null;
    this.suppressClick = false;
    this.barBounds = null;
    this.lastEntries = [];
    this.wheelZoom = {};
    this.modSettings = DEFAULT_SETTINGS;
    this.arrangement = readArrangement();

    for (const widget of BUILTIN_WIDGETS) {
      const state = {};
      this.widgetState[widget.id] = state;
      this.widgetMap.set(widget.id, widget);
      widget.init?.(state, cx, this);
    }

    if (!checking()) {
      cx.spawn(async (cx) => {
        const { settings: loaded, problems } = await loadSettings("awsome-statusline", DEFAULT_SETTINGS);
        for (const problem of problems) console.warn(`awsome-statusline mod.json settings: ${problem}`);
        this.modSettings = loaded;
        cx.notify();
      });
    }

    const last = Number(localStorage.getItem(LAST_WIDTH));
    this.width = last > 0 ? last : null;
  }

  close() {
    if (this.popupWidget) {
      this.popupWidget.closePopup?.(this.popupState);
      return;
    }
    this.clearDragTimer();
    for (const widget of BUILTIN_WIDGETS) {
      widget.close?.(this.widgetState[widget.id], this);
    }
  }

  saveArrangement(next) {
    this.arrangement = normalizeArrangement(next);
    if (this.arrangement) localStorage.setItem(LAYOUT_KEY, JSON.stringify(this.arrangement));
    else localStorage.removeItem(LAYOUT_KEY);
  }

  openWidgetPopup(id, width, height, extra = {}) {
    if (!this.press) return;
    const zoom = settings().zoom || 1;
    const x = Math.max(8, this.press.position.x - (width * zoom) / 2);
    const barY = this.barBounds?.y ?? this.press.bounds.y;
    const y = Math.max(8, barY - height * zoom - 4);
    openOverlay({
      mod: "awsome-statusline",
      kind: "popup",
      frame: "none",
      at: { x, y },
      width,
      height,
      props: { popup: id, ...extra },
    });
  }

  openAboveBar(entries, props) {
    if (!this.press) return;
    const frame = menuFrame(entries);
    const zoom = settings().zoom || 1;
    const x = this.press.position.x;
    const y = this.press.bounds.y - frame.height * zoom;
    openOverlay({
      mod: "awsome-menu",
      kind: "popup",
      frame: "none",
      at: { x, y: Math.max(0, y) },
      ...frame,
      props: { ...props, sitsAbove: frame.height },
    });
  }

  openChoices(item, title, choices) {
    const entries = [{ title }, ...choices.map((ch) => (ch === "-" ? "-" : { id: ch.id, label: ch.label }))];
    this.openAboveBar(entries, { scope: "statusline", item, title, choices });
  }

  activateEntry(entry, cx) {
    if (entry.choices) {
      this.openChoices(entry.key, entry.tip ?? entry.text ?? entry.name ?? "", entry.choices);
      return;
    }
    if (entry.onClick) {
      entry.onClick(cx);
      return;
    }
    if (!entry.native) {
      setShared(CLICK, { item: entry.key, at: Date.now() });
    }
  }

  follow(cx) {
    const fresh = newRequests(shared(REQUESTS), this.handled, this.startedAt).filter((req) => req.kind === "click");
    if (!fresh.length) return;
    runLater(this, cx, (cx) => {
      let hidden = null;
      for (const r of fresh) {
        if (r.item === SHOW_ITEM) {
          if (r.choice === RESET_LAYOUT_CHOICE) {
            this.saveArrangement(null);
            continue;
          }
          hidden = toggleHidden(hidden ?? hiddenOf(shared(HIDDEN)), r.choice);
          continue;
        }
        const widget = this.widgetMap.get(r.item);
        if (widget?.onChoice) {
          widget.onChoice(r.choice, this.widgetState[r.item], cx, this);
          continue;
        }
        setShared(CLICK, { item: r.item, choice: r.choice, at: Date.now() });
      }
      if (hidden) setShared(HIDDEN, hidden);
    });
  }

  collectEntries(focus, cx) {
    const builtins = [];
    for (const widget of BUILTIN_WIDGETS) {
      const data = widget.read({ space: focus.space, focus, state: this.widgetState[widget.id], host: this, settings: this.modSettings, cx });
      if (!data) continue;
      builtins.push({
        ...data,
        key: widget.id,
        name: data.name ?? widget.name ?? widget.id,
        native: true,
      });
    }
    const map = shared(ITEMS) ?? {};
    const external = Object.entries(map).flatMap(([mod, items]) =>
      (Array.isArray(items) ? items : []).map((it) => ({
        ...it,
        key: `${mod}.${it.id}`,
        name: it.name ?? it.id,
        native: false,
      })),
    );
    return [...builtins, ...external];
  }

  render(cx) {
    if (this.popupWidget) return this.popupWidget.renderPopup(this.popupState, cx);
    this.follow(cx);
    const t = theme();
    const focus = resolveFocusedContext({ focused: focused(), panes: panes(), spaces: spaces(), home: home() });
    const rawEntries = this.collectEntries(focus, cx);
    const committed = arrangeEntries(rawEntries, this.arrangement);
    this.lastEntries = committed.all;
    const display = arrangeEntries(rawEntries, this.previewArrangement());
    this.lastDisplayLeft = display.left.map((e) => e.key);
    this.lastDisplayRight = display.right.map((e) => e.key);

    const hidden = hiddenOf(shared(HIDDEN));
    const showMenu = () => this.openChoices(SHOW_ITEM, "Status bar", statusMenuChoices(committed.all, hidden, hasCustomArrangement(this.arrangement)));
    const shownLeft = display.left.filter((e) => !hidden.includes(e.key));
    const shownRight = display.right.filter((e) => !hidden.includes(e.key));

    const avail = this.width == null ? Infinity : this.width - BAR_PAD * 2;
    const modeOf = shrink(shownLeft, shownRight, avail);
    const visible = (list) => list.filter((e) => modeOf(e) !== "hidden");
    const row = (list, side) =>
      visible(list).map((e, i, a) => {
        const el = renderChip(e, modeOf(e), side, t, this);
        return i ? el.ml(gapBetween(a[i - 1], e)) : el;
      });
    const preview = this.dragPreview(t);

    return h_flex()
      .relative()
      .size_full()
      .px(BAR_PAD)
      .items_center()
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(11.8)
      .text_color(t.muted)
      .on_mouse_down("left", (e) => {
        this.press = e;
      })
      .on_mouse_down("right", (e, cx) => {
        this.press = e;
        this.cancelChipDrag(cx);
        showMenu();
      })
      .on_mouse_move((e, cx) => this.moveBarPointer(e, cx))
      .on_scroll_wheel((e, cx) => applyWheelZoom(this, e, cx, run))
      .on_window_mouse_move((e, cx) => this.moveBarPointer(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.finishChipDrag(cx))
      .on_size_change((s, cx) => {
        const width = s.width / (settings().zoom || 1);
        if (width !== this.width) {
          this.width = width;
          localStorage.setItem(LAST_WIDTH, String(width));
          cx.notify();
        }
      })
      .child(h_flex().items_center().children(row(shownLeft, "left")))
      .child(renderSpacer(t, this))
      .child(h_flex().items_center().children(row(shownRight, "right")))
      .when(Boolean(preview), (el) => el.child(preview));
  }
}

Object.assign(AwsomeStatusline.prototype, dragMethods);

export default AwsomeStatusline;
