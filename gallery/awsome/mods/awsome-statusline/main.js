import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, theme, run, window, shared, setShared, openOverlay, settings, readTextFile, appHome, checking } from "herdr";
import { keyFor } from "./key-caption.js";
import { menuFrame } from "./menu.js";
import { newRequests, withRequest } from "./request-queue.js";
import { later as runLater } from "./later.js";
import { hiddenOf, toggleHidden, visibilityChoices } from "./visibility.js";

const ITEMS = "awsome-statusline.items";
const CLICK = "awsome-statusline.click";
const HIDDEN = "awsome-statusline.hidden";

const SHOW_ITEM = "awsome-statusline.show";

const CHANGES_REQUESTS = "awsome-changes.requests";

const REQUESTS = "awsome-statusline.requests";
const LAST_WIDTH = "width";
const ICON = (name) => `mods/awsome-statusline/icons/${name}.svg`;

function agentStatusTip(list) {
  const counts = { working: 0, blocked: 0, idle: 0, done: 0 };
  for (const a of list) counts[a.status] = (counts[a.status] ?? 0) + 1;
  return [
    counts.working ? `${counts.working} working` : "",
    counts.blocked ? `${counts.blocked} needs you` : "",
    counts.done ? `${counts.done} done` : "",
    counts.idle ? `${counts.idle} idle` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

const CHAR_PX = 6.6,
  ICON_PX = 13,
  DOT_PX = 6,
  GAP_PX = 6,
  CHIP_PAD = 6,
  BAR_PAD = 14;
const gapBetween = (a, b) => (a.native && b.native ? 16 : a.native || b.native ? 10 : 4);

function widthOf(e, mode) {
  const text = mode === "icon" ? 0 : (e.text ?? "").length * CHAR_PX;
  const icon = e.dot ? DOT_PX : e.icon ? ICON_PX : 0;
  return icon + (icon && text ? GAP_PX : 0) + text + (e.native ? 0 : CHIP_PAD * 2);
}

function shrink(left, right, avail) {
  const modes = new Map();
  const modeOf = (e) => modes.get(e.key) ?? "full";
  const shown = (list) => list.filter((e) => modeOf(e) !== "hidden");
  const sized = (list) => shown(list).reduce((sum, e, i, a) => sum + (i ? gapBetween(a[i - 1], e) : 0) + widthOf(e, modeOf(e)), 0);
  const fits = () => sized(left) + sized(right) <= avail;
  const chipsOf = (list) => list.filter((e) => !e.native);
  const byKeep = (list) => [...list].sort((a, b) => a.keep - b.keep);
  const steps = [];
  let machineDone = false;
  const hide = (e, to) => {
    if (to === "hidden" && e.keep >= 90 && !machineDone) {
      machineDone = true;
      steps.push(["machine", "icon"]);
    }
    steps.push([e.key, to]);
  };
  for (const e of byKeep(chipsOf(right))) hide(e, e.icon ? "icon" : "hidden");
  for (const e of byKeep(chipsOf(left))) hide(e, e.icon ? "icon" : "hidden");
  for (const e of byKeep([...chipsOf(right), ...chipsOf(left)].filter((e) => e.icon))) hide(e, "hidden");
  for (const [key, to] of steps) {
    if (fits()) break;
    modes.set(key, to);
  }
  return modeOf;
}

const iconLabel = (icon, text, mode) => {
  const row = h_flex().gap(6).items_center().child(svg(icon).size(13));
  return mode === "icon" ? row : row.child(text);
};

function chip(c, mode, t, click) {
  return h_flex()
    .id(`statusline-${c.key}`)
    .px(6)
    .py(2)
    .gap(6)
    .items_center()
    .rounded(5)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .when(Boolean(c.tip), (el) => el.tooltip(c.tip))
    .on_click(() => click(c))
    .when(Boolean(c.icon), (el) =>
      el.child(
        svg(c.icon)
          .size(13)
          .text_color(c.active ? t.foreground : t.dim),
      ),
    )
    .when(mode === "full" && Boolean(c.text), (el) => el.child(c.text));
}

function click(c) {
  if (!c.choices) {
    setShared(CLICK, { item: c.key, at: Date.now() });
    return;
  }
  openChoices(c.key, c.tip ?? c.text ?? "", c.choices);
}

let press = null;

function openAboveBar(entries, props) {
  const frame = menuFrame(entries);
  const zoom = settings().zoom || 1;
  const x = press.position.x;
  const y = press.bounds.y - frame.height * zoom;
  openOverlay({ mod: "awsome-menu", kind: "popup", frame: "none", at: { x, y: Math.max(0, y) }, ...frame, props: { ...props, sitsAbove: frame.height } });
}

function openChoices(item, title, choices) {
  const entries = [{ title }, ...choices.map((ch) => (ch === "-" ? "-" : { id: ch.id, label: ch.label }))];
  openAboveBar(entries, { scope: "statusline", item, title, choices });
}

const FULL_ROW = { label: "x".repeat(40) };
const FULL_TITLE = { title: "x".repeat(40) };
const MACHINE_ENTRIES = [FULL_TITLE, FULL_ROW, FULL_ROW, FULL_ROW, FULL_ROW, "-", FULL_ROW, FULL_ROW];

function openMachine() {
  openAboveBar(MACHINE_ENTRIES, { scope: "machine" });
}

export default class AwsomeStatusline extends View {
  init(_props, cx) {
    this.startedAt = Date.now();
    this.handled = {};

    this.hasChanges = false;
    if (!checking())
      cx.spawn(async (cx) => {
        this.hasChanges = Boolean(await readTextFile(`${appHome()}/mods/awsome-changes/mod.json`).catch(() => null));
        cx.notify();
      });

    const last = Number(localStorage.getItem(LAST_WIDTH));
    this.width = last > 0 ? last : null;
  }

  branchChip(branch, t) {
    return div().child(
      h_flex()
        .id("statusline-branch")
        .mx(-6)
        .px(6)
        .py(2)
        .gap(6)
        .items_center()
        .rounded(5)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(`${branch}, Checkout branch…`)
        .on_click(() => setShared(CHANGES_REQUESTS, withRequest(shared(CHANGES_REQUESTS), "awsome-statusline", { kind: "checkout" })))
        .child(svg(ICON("branch")).size(13))
        .child(branch),
    );
  }

  machineChip(machine, tip, mode, t) {
    return div().child(
      h_flex()
        .id("statusline-machine")
        .mx(-6)
        .px(6)
        .py(2)
        .gap(6)
        .items_center()
        .rounded(5)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(`${tip}, Connect a phone…`)
        .on_click(() => openMachine())
        .child(iconLabel(ICON(machine ? "server" : "monitor"), machine ?? "This computer", mode)),
    );
  }

  follow(cx) {
    const fresh = newRequests(shared(REQUESTS), this.handled, this.startedAt).filter((req) => req.kind === "click");
    if (!fresh.length) return;
    runLater(this, cx, () => {
      let hidden = null;
      for (const r of fresh) {
        if (r.item !== SHOW_ITEM) {
          setShared(CLICK, { item: r.item, choice: r.choice, at: Date.now() });
          continue;
        }
        hidden = toggleHidden(hidden ?? hiddenOf(shared(HIDDEN)), r.choice);
      }
      if (hidden) setShared(HIDDEN, hidden);
    });
  }

  hint() {
    const key = keyFor("app.palette", window()?.platform === "macos", { section: "global" });
    return key ? `${key}  commands` : "commands";
  }

  render(cx) {
    this.follow(cx);
    const t = theme();
    const space = spaces().find((s) => s.active);
    const list = agents();
    const needs = list.filter((a) => a.status === "blocked").length;
    const count = `${list.length} ${list.length === 1 ? "agent" : "agents"}`;
    const needText = `· ${needs} ${needs === 1 ? "needs" : "need"} you`;
    const machine = space?.machine ?? null;
    const branch = space?.branch ?? null;
    const hint = this.hint();

    const machineTip = space?.folder ? `${machine ?? "This computer"} · ${space.folder}` : (machine ?? "This computer");
    const agentTip = agentStatusTip(list);

    const natives = [
      {
        key: "machine",
        name: "Machine",
        native: true,
        order: 10,
        icon: ICON(machine ? "server" : "monitor"),
        text: machine ?? "This computer",
        draw: (mode) => this.machineChip(machine, machineTip, mode, t),
      },
      ...(branch
        ? [
            {
              key: "branch",
              name: "Branch",
              native: true,
              order: 20,
              icon: ICON("branch"),
              text: branch,
              draw: () => (this.hasChanges ? this.branchChip(branch, t) : iconLabel(ICON("branch"), branch, "full")),
            },
          ]
        : []),
      {
        key: "agents",
        name: "Agents",
        native: true,
        order: 100,
        dot: true,
        text: needs ? `${count} ${needText}` : count,
        draw: () =>
          h_flex()
            .id("statusline-agents")
            .gap(6)
            .items_center()
            .when(Boolean(agentTip), (el) => el.tooltip(agentTip))
            .child(div().size(6).rounded(3).bg(t.dim))
            .child(count)
            .when(needs > 0, (el) => el.child(div().text_color(t.blocked).child(needText))),
      },
    ];
    const palette = {
      key: "palette",
      name: "Command hint",
      native: true,
      text: hint,
      draw: () =>
        div()
          .id("palette")
          .text_color(t.dim)
          .cursor_pointer()
          .tooltip("Open command palette")
          .hover((s) => s.text_color(t.foreground))
          .on_click(() => run("app.palette"))
          .child(hint),
    };

    const map = shared(ITEMS) ?? {};
    const chips = Object.entries(map).flatMap(([mod, items]) =>
      (Array.isArray(items) ? items : []).map((it) => ({
        ...it,
        key: `${mod}.${it.id}`,
        name: it.name ?? it.id,
        keep: it.keep ?? 50,
        native: false,
        draw: (mode) => chip({ ...it, key: `${mod}.${it.id}` }, mode, t, click),
      })),
    );
    const byOrder = (a, b) => a.order - b.order;
    const left = [...natives, ...chips.filter((c) => c.side !== "right")].sort(byOrder);
    const right = [...chips.filter((c) => c.side === "right").sort(byOrder), palette];

    const everything = [...left, ...right];
    const hidden = hiddenOf(shared(HIDDEN));
    const showMenu = () => openChoices(SHOW_ITEM, "Status bar", visibilityChoices(everything, hidden));
    const shownLeft = left.filter((e) => !hidden.includes(e.key));
    const shownRight = right.filter((e) => !hidden.includes(e.key));

    const avail = this.width == null ? Infinity : this.width - BAR_PAD * 2;
    const modeOf = shrink(shownLeft, shownRight, avail);
    const shown = (list) => list.filter((e) => modeOf(e) !== "hidden");
    const row = (list) =>
      shown(list).map((e, i, a) => {
        const el = e.draw(modeOf(e));
        return i ? el.ml(gapBetween(a[i - 1], e)) : el;
      });

    return h_flex()
      .size_full()
      .px(BAR_PAD)
      .items_center()
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(11.8)
      .text_color(t.muted)
      .on_mouse_down("left", (e) => (press = e))
      .on_mouse_down("right", (e) => {
        press = e;
        showMenu();
      })
      .on_size_change((s, cx) => {
        const width = s.width / (settings().zoom || 1);
        if (width !== this.width) {
          this.width = width;
          localStorage.setItem(LAST_WIDTH, String(width));
          cx.notify();
        }
      })
      .child(h_flex().items_center().children(row(shownLeft)))
      .child(div().flex_1())
      .child(h_flex().items_center().children(row(shownRight)));
  }
}
