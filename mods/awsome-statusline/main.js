// Awsome Statusline: the window's bottom bar (docs/REQUIREMENTS.md §4.9). It draws Herdr's own
// items (machine, branch, agent count, command hint) and the items other mods register in
// shared("awsome-statusline.items") as { "<mod>": [ item ] }. A click on an item is written to
// shared("awsome-statusline.click") for its owner; an item with choices opens awsome-menu's
// statusline scope instead, and the chosen row is written there. Right-click anywhere on the bar
// opens the same menu, titled "Status bar", with every item on the bar as a choice: a check on
// the shown ones, and picking one toggles it. The hidden keys live in shared("awsome-statusline.hidden")
// (visibility.js); only this mod writes that key. docs/REQUIREMENTS.md §4.9.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, theme, run, window, keys, shared, setShared, openOverlay, settings, readTextFile, appHome, checking } from "herdr";
import { menuFrame } from "./menu.js";
import { hiddenOf, toggleHidden, visibilityChoices } from "./visibility.js";

const ITEMS = "awsome-statusline.items";
const CLICK = "awsome-statusline.click";
const HIDDEN = "awsome-statusline.hidden";
// The reserved item key of the status bar's own menu; its requests toggle HIDDEN, not CLICK.
const SHOW_ITEM = "awsome-statusline.show";
// Awsome Changes' request table (§4.0): a click on the branch asks it for its checkout picker (§4.11).
const CHANGES_REQUESTS = "awsome-changes.requests";
// awsome-menu's status choices come here as requests (docs/REQUIREMENTS.md §4.0); see follow().
const REQUESTS = "awsome-statusline.requests";
const REQUEST_GRACE_MS = 5000;
const LAST_WIDTH = "width";
const ICON = (name) => `mods/awsome-statusline/icons/${name}.svg`;

// Sizes in px, estimated for the shrink decision: about 6.6 per character at 11.8, the 13px icon
// with its 6px gap, a chip's 6px padding on each side. Gaps: 16 between Herdr's items, 4 between
// chips, 10 between the two (so text is 16 from text everywhere, with a chip's own padding).
const CHAR_PX = 6.6,
  ICON_PX = 13,
  DOT_PX = 6,
  GAP_PX = 6,
  CHIP_PAD = 6,
  BAR_PAD = 14;
const gapBetween = (a, b) => (a.native && b.native ? 16 : a.native || b.native ? 10 : 4);

// e.dot is the width of a drawn dot in place of an icon (the agents item); it is drawn, not an icon.
function widthOf(e, mode) {
  const text = mode === "icon" ? 0 : (e.text ?? "").length * CHAR_PX;
  const icon = e.dot ? DOT_PX : e.icon ? ICON_PX : 0;
  return icon + (icon && text ? GAP_PX : 0) + text + (e.native ? 0 : CHIP_PAD * 2);
}

// What each item shows at this width, as a map key -> "full" | "icon" | "hidden" (missing: "full").
// Steps, in order (§4.9 "Shrinking"): the right side's chips by ascending keep (icon only, or hidden
// when they have no icon), then the left's the same way; then the chips still showing are hidden by
// ascending keep. Before the first chip with keep 90 or more is hidden, the machine's name goes.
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

// Herdr's own label: the icon (13) and the text, 6 apart. Icon-only drops the text.
const iconLabel = (icon, text, mode) => {
  const row = h_flex().gap(6).items_center().child(svg(icon).size(13));
  return mode === "icon" ? row : row.child(text);
};

// A contributed item: a chip with the hover look of Herdr's Esc chip (§4.9).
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

// A choice-less item writes its click for its owner. An item with choices opens the menu beside the
// pointer, with the item's name as its title; the chosen row comes back through the click key.
function click(c) {
  if (!c.choices) {
    setShared(CLICK, { item: c.key, at: Date.now() });
    return;
  }
  openChoices(c.key, c.tip ?? c.text ?? "", c.choices);
}

// awsome-menu's statusline scope, beside the pointer; the chosen row comes back as a request.
function openChoices(item, title, choices) {
  const entries = [{ title }, ...choices.map((ch) => (ch === "-" ? "-" : { id: ch.id, label: ch.label }))];
  openOverlay({ mod: "awsome-menu", kind: "popup", frame: "none", at: "pointer", ...menuFrame(entries), props: { scope: "statusline", item, title, choices } });
}

export default class AwsomeStatusline extends View {
  init(_props, cx) {
    this.startedAt = Date.now();
    this.handled = {};
    // The branch is clickable only when Awsome Changes is there to switch it (§4.0 rule 1).
    this.hasChanges = false;
    if (!checking())
      cx.spawn(async (cx) => {
        this.hasChanges = Boolean(await readTextFile(`${appHome()}/mods/awsome-changes/mod.json`).catch(() => null));
        cx.notify();
      });
    // Before the first size report, the last one: the bar starts at the width it had, instead of
    // drawing every item and then shrinking. Only the very first run has none (all items, once).
    const last = Number(localStorage.getItem(LAST_WIDTH));
    this.width = last > 0 ? last : null;
  }

  // The branch as a button: a click asks Awsome Changes for its checkout picker (VS Code's status bar
  // branch). Negative margins keep the text where the plain label sits.
  branchChip(branch, t) {
    return h_flex()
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
      .on_click(() => setShared(CHANGES_REQUESTS, { ...shared(CHANGES_REQUESTS), "awsome-statusline": { kind: "checkout", n: Date.now() } }))
      .child(svg(ICON("branch")).size(13))
      .child(branch);
  }

  // Runs first in render. A requester (awsome-menu) writes its own entry in REQUESTS; a new entry is
  // handled once, and its click is written after the frame. Only this bar's own click key is written.
  follow(cx) {
    const fresh = [];
    for (const [from, req] of Object.entries(shared(REQUESTS) ?? {})) {
      const n = Number(req?.n);
      if (!Number.isFinite(n) || n < this.startedAt - REQUEST_GRACE_MS || n <= (this.handled[from] ?? 0)) continue;
      this.handled[from] = n;
      if (req.kind === "click") fresh.push(req);
    }
    if (!fresh.length) return;
    cx.spawn(async (_cx) => {
      await null;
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

  // The palette key as actually bound, not a hardcoded one; without a binding the hint stays
  // useful ("commands") instead of lying.
  hint(_t) {
    const mac = window()?.platform === "macos";
    const mod = { cmd: mac ? "⌘" : "Ctrl+", ctrl: mac ? "⌃" : "Ctrl+", shift: mac ? "⇧" : "Shift+", alt: mac ? "⌥" : "Alt+", option: mac ? "⌥" : "Alt+" };
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
    const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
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
    const hint = this.hint(t);

    const natives = [
      {
        key: "machine",
        name: "Machine",
        native: true,
        order: 10,
        icon: ICON(machine ? "server" : "monitor"),
        text: machine ?? "This computer",
        draw: (mode) => iconLabel(ICON(machine ? "server" : "monitor"), machine ?? "This computer", mode),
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
            .gap(6)
            .items_center()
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

    // Every item on the bar, hidden or not, in bar order: the menu lists all of them.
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
      .on_mouse_down("right", () => showMenu())
      .on_size_change((s, cx) => {
        // on_size_change reports window px (AGENTS.md "Event positions and on_size_change sizes are window px"); this.width is kept in design px.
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
