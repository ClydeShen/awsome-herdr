import { div } from "gpui-kit";
import { run, openOverlay, props, notify, shared } from "herdr";
import { tidy } from "./menu.js";
import { pickerView, pickerFrame, pickerCells, pickerNav } from "./picker.js";
import { confirmView, confirmHeight, confirmKey, CONFIRM } from "./confirm.js";
import { place } from "./terminals.js";

const NAME = "awsome-menu";
export const MENUS = ["space", "plus", "spaces", "group", "statusline", "machine", "agent"];
const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;
const MONO = "JetBrains Mono";

export const LOOKS = "awsome-sidebar.looks";
export const GROUPS = "awsome-sidebar.groups";
export const lookKey = (s) => `${s.machine ?? ""}|${s.folder ?? ""}`;
export const ids = (list) => list.map((s) => s.id);

export function groupData() {
  const g = shared(GROUPS) ?? {};
  return { list: Array.isArray(g.list) ? g.list : [], of: g.of && typeof g.of === "object" ? g.of : {} };
}

export function openLooks(list) {
  const of = groupData().of;
  const parts = { colors: list.some((s) => !of[lookKey(s)]), icons: true };
  openOverlay({ mod: NAME, kind: "popup", frame: "none", at: "pointer", ...pickerFrame(parts), props: { scope: "looks", spaces: list.map((s) => s.id) } });
}

export function openGroupLooks(id) {
  openOverlay({
    mod: NAME,
    kind: "popup",
    frame: "none",
    at: "pointer",
    ...pickerFrame({ colors: true, icons: false }),
    props: { scope: "looks", groups: [id] },
  });
}

export function groupEntry(view, list) {
  const d = groupData();
  const machine = list[0]?.machine ?? null;
  const mixed = list.some((s) => (s.machine ?? null) !== machine);
  const mine = d.list.filter((g) => (g.machine ?? null) === machine);
  const now = new Set(list.map((s) => d.of[lookKey(s)] ?? null));
  return {
    id: "group",
    label: "Group",
    icon: UI("folder-simple"),
    disabled: mixed,
    reason: "The spaces are on different machines",
    submenu: tidy([
      ...mine.map((g) => ({
        id: `g-${g.id}`,
        label: g.name || "Untitled",
        icon: now.size === 1 && now.has(g.id) ? UI("check") : undefined,
        run: () => view.request("awsome-sidebar", { kind: "join", spaces: ids(list), group: g.id }),
      })),
      mine.length ? "-" : null,
      { id: "g-new", label: "New group\u2026", icon: UI("plus"), run: () => view.request("awsome-sidebar", { kind: "newGroup", spaces: ids(list) }) },
      list.some((s) => d.of[lookKey(s)])
        ? {
            id: "g-out",
            label: "Remove from group",
            icon: UI("x"),
            run: () => view.request("awsome-sidebar", { kind: "join", spaces: ids(list), group: null }),
          }
        : null,
    ]),
  };
}

export function groupEntries(view) {
  const g = groupData().list.find((x) => x.id === props()?.group);
  if (!g) return [];
  return tidy([
    { id: "rename", label: "Rename", icon: UI("pencil-simple"), run: () => view.request("awsome-sidebar", { kind: "rename", group: g.id }) },
    { id: "looks", label: "Appearance\u2026", icon: UI("paint-brush"), run: () => openGroupLooks(g.id) },
    {
      id: "fold",
      label: g.folded ? "Expand" : "Collapse",
      icon: UI(g.folded ? "caret-down" : "arrows-in-line-vertical"),
      run: () => view.request("awsome-sidebar", { kind: "fold", group: g.id, folded: !g.folded }),
    },
    "-",
    { id: "ungroup", label: "Ungroup", icon: UI("x"), run: () => view.request("awsome-sidebar", { kind: "ungroup", group: g.id }) },
  ]);
}

export function closeText(list) {
  const busy = list.flatMap((s) => s.tabs ?? []).filter((t) => t.status === "working" || t.status === "blocked").length;
  const who = busy === 1 ? "agent is" : "agents are";
  return { names: list.map((s) => s.name), note: busy ? `${busy} ${who} still working.` : null };
}

export function manyEntries(view) {
  const list = view.chosen();
  const paths = list.map(place).filter(Boolean);
  return tidy([
    { id: "looks", label: "Appearance\u2026", icon: UI("paint-brush"), run: () => openLooks(list) },
    groupEntry(view, list),
    {
      id: "copy",
      label: "Copy path",
      icon: UI("copy"),
      disabled: !paths.length,
      reason: "The spaces have no folders",
      run: (cx) => {
        cx.write_to_clipboard(paths.join(String.fromCharCode(10)));
        notify({ title: "Copied", body: `${paths.length} paths`, level: "info", timeout: 2000 });
      },
    },
    "-",
    {
      id: "close",
      label: `Close ${list.length} spaces\u2026`,
      icon: UI("x"),
      danger: true,
      run: () =>
        openOverlay({
          mod: NAME,
          kind: "dialog",
          width: CONFIRM.width,
          height: confirmHeight(closeText(list)),
          props: { scope: "close", spaces: list.map((s) => s.id) },
        }),
    },
  ]);
}

export function pickLook(view, kind, value) {
  const gs = props()?.groups;
  if (gs?.length) view.request("awsome-sidebar", { kind: "groupColor", groups: gs, value });
  else view.request("awsome-sidebar", { kind: "look", spaces: ids(view.chosen()), part: kind, value });
}

export function currentLook(list) {
  const gs = props()?.groups;
  if (gs?.length) return { color: groupData().list.find((g) => g.id === gs[0])?.color ?? null, icon: null };
  const looks = shared(LOOKS) ?? {};
  const all = list.map((s) => looks[lookKey(s)] ?? {});
  const same = (f) => (all.length && all.every((l) => (l[f] ?? null) === (all[0][f] ?? null)) ? (all[0][f] ?? null) : null);
  return { color: same("color"), icon: same("icon") };
}

export function renderLooks(view) {
  const hues = Object.entries(shared("awsome-sidebar.hues") ?? {});
  const cur = currentLook(view.chosen());
  const of = groupData().of;
  const parts = props()?.groups ? { colors: true, icons: false } : { colors: view.chosen().some((s) => !of[lookKey(s)]), icons: true };
  const cells = pickerCells({ hues, ...parts });
  const nav = view.nav;
  const pick = (c) => pickLook(view, c.kind, c.value);
  return div()
    .size_full()
    .track_focus(view.handle)
    .on_key_down((ev, cx) => {
      if (!pickerNav(nav, cells, ev.key, pick, () => view.dismiss())) return;
      cx.stop_propagation();
      cx.notify();
    })
    .child(
      pickerView({
        id: `${NAME}-looks`,
        hues,
        ...parts,
        color: cur.color,
        icon: cur.icon,
        at: nav.at,
        onPick: (kind, value) => pickLook(view, kind, value),
        onDismiss: () => view.dismiss(),
        onSize: (s) =>
          view.reportRendered({ scope: "looks", width: Math.round(s.width), height: Math.round(s.height), expected: pickerFrame(parts), at: Date.now() }),
      }),
    );
}

export function renderClose(view) {
  const list = view.chosen();
  const text = closeText(list);
  const yes = () => {
    view.dismiss();
    for (const s of list) run("space.close", { id: s.id, confirmed: true });
  };
  const size = { width: CONFIRM.width, height: confirmHeight(text) };
  return div()
    .w(size.width)
    .h(size.height)
    .track_focus(view.handle)
    .on_size_change((s) => view.reportRendered({ scope: "close", width: Math.round(s.width), height: Math.round(s.height), expected: size, at: Date.now() }))
    .on_key_down((ev, cx) => {
      if (confirmKey(ev.key, yes, () => view.dismiss())) cx.stop_propagation();
    })
    .child(
      confirmView({
        id: `${NAME}-close`,
        title: `Close ${list.length} spaces?`,
        ...text,
        action: "Close spaces",
        danger: true,
        onConfirm: yes,
        onCancel: () => view.dismiss(),
        mono: MONO,
      }),
    );
}
