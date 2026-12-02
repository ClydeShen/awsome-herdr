import { View, div } from "gpui-kit";
import { spaces, panes, agents, terminals, knownAgents, run, openOverlay, closeOverlay, props, window, exec, notify, shared, setShared, checking } from "herdr";
import { menuView, menuFrame, menuNav, keyFor, tidy } from "./menu.js";
import { pickerView, pickerFrame, pickerCells, pickerNav } from "./picker.js";
import { confirmView, confirmHeight, confirmKey, CONFIRM } from "./confirm.js";
import { agentItems } from "./agent-entries.js";
import { loadSettings } from "./settings.js";

const NAME = "awsome-menu";
const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;
const SHELL = "icons/shell.svg";
const MONO = "JetBrains Mono";
const BACKSLASH = String.fromCharCode(92);
const DEFAULT_SETTINGS = { terminals: { hide: [], extra: [] } };

const MENUS = ["space", "plus", "spaces", "group", "statusline", "agent"];

const LOOKS = "awsome-sidebar.looks";
const lookKey = (s) => `${s.machine ?? ""}|${s.folder ?? ""}`;

const GROUPS = "awsome-sidebar.groups";
const groupData = () => {
  const g = shared(GROUPS) ?? {};
  return { list: Array.isArray(g.list) ? g.list : [], of: g.of && typeof g.of === "object" ? g.of : {} };
};

function request(owner, body) {
  const table = shared(`${owner}.requests`) ?? {};
  const n = Math.max(Date.now(), (table[NAME]?.n ?? 0) + 1);
  setShared(`${owner}.requests`, { ...table, [NAME]: { ...body, n } });
}

const ids = (list) => list.map((s) => s.id);

const CACHE_TTL = 10 * 60 * 1000;

const checked = new Map();
const repos = new Set();
const slimAgents = (list) => list.map(({ key, name, icon, tint, run: argv, installed }) => ({ key, name, icon, tint, run: argv, installed }));
const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function reportRendered(view, value) {
  const { at: _now, ...now } = value;
  const { at: _was, ...was } = shared(`${NAME}.rendered`) ?? {};
  if (view.reported && sameJSON(now, was)) return;
  view.reported = true;
  setShared(`${NAME}.rendered`, value);
}

function place(s) {
  const tabs = new Set((s?.tabs ?? []).map((t) => t.id));
  return panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s?.folder || "";
}

async function discoverTerminals(on, cwd) {
  const platform = window()?.platform;
  const out = [];
  const opt = { on, cwd: cwd || undefined, timeout: 10000 };
  if (!on && platform === "windows") {
    const [r, w] = await Promise.all([
      exec("where.exe", ["pwsh", "powershell", "cmd", "bash"], opt).catch(() => null),
      exec("wsl.exe", ["-l", "-q"], opt).catch(() => null),
    ]);
    const found = String(r?.stdout ?? "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const has = (exe) => found.find((p) => p.toLowerCase().endsWith(BACKSLASH + exe));
    if (has("pwsh.exe")) out.push({ id: "pwsh", label: "PowerShell 7", argv: ["pwsh"] });
    if (has("powershell.exe")) out.push({ id: "powershell", label: "Windows PowerShell", argv: ["powershell"] });
    if (has("cmd.exe")) out.push({ id: "cmd", label: "Command Prompt", argv: ["cmd"] });
    const gitBash = found.find((p) => /git/i.test(p) && p.toLowerCase().endsWith(BACKSLASH + "bash.exe"));
    if (gitBash) out.push({ id: "gitbash", label: "Git Bash", argv: [gitBash, "--login", "-i"] });
    const distros = String(w?.stdout ?? "")
      // oxlint-disable-next-line no-control-regex -- wsl.exe's distro list can carry NUL bytes, which this strips
      .replace(/\u0000/g, "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((d) => d && !/^docker-desktop/i.test(d));
    for (const d of distros) out.push({ id: `wsl-${d}`, label: d, argv: ["wsl.exe", "-d", d], tag: "WSL" });
    if (out[0]) out[0].default = true;
  } else {
    const [r, sh] = await Promise.all([exec("cat", ["/etc/shells"], opt).catch(() => null), exec("sh", ["-c", 'printf %s "$SHELL"'], opt).catch(() => null)]);
    const mine = String(sh?.stdout ?? "").trim();
    const seen = new Set();
    for (const path of String(r?.stdout ?? "")
      .split(/\r?\n/)
      .map((l) => l.trim())) {
      if (!path.startsWith("/")) continue;
      const base = path.split("/").pop();
      if (seen.has(base)) continue;
      seen.add(base);
      out.push({ id: base, label: base, argv: [path], default: path === mine });
    }
    out.sort((a, b) => Number(Boolean(b.default)) - Number(Boolean(a.default)));
    if (!out.length) out.push({ id: "default", label: "Default terminal", default: true });
  }
  return out;
}

function readAgent(address) {
  const agent = agents().find((a) => a.address === address) ?? null;
  const terms = terminals();
  const term = terms.find((t) => t.address === address) ?? null;
  if (!agent && !term) return null;
  const all = panes();
  const parent = term?.parent || null;
  const pane = agent?.pane || all.find((p) => p.terminal === address)?.pane || null;
  return {
    name: agent?.title || term?.name || agent?.program?.name || address,
    status: agent?.status ?? term?.status ?? null,
    facts: {
      pane,
      parent,
      parentName: terms.find((t) => t.address === parent)?.name || parent || "",
      pinned: agent ? agent.pinned : Boolean(term?.labels?.["herdr.pinned"]),
      cwd: all.find((p) => p.pane === pane)?.cwd ?? null,
    },
  };
}

const killText = (status) => ({ names: [], note: status === "blocked" ? "It needs you. Closing stops it." : "It is working. Closing stops it." });

export default class AwsomeMenu extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.nav = { at: -1, open: null, subAt: -1 };

    const s = this.space();
    const machineKey = s?.machine ?? "local";
    const entry = (shared(`${NAME}.cache`) ?? {})[machineKey] ?? null;
    const lastCheck = Math.max(entry?.at ?? 0, checked.get(machineKey) ?? 0);
    const stale = !entry || Date.now() - lastCheck > CACHE_TTL;
    const folder = place(s);
    const repoKey = `${machineKey}|${folder}`;
    const unknownRepo = !repos.has(repoKey);
    this.terminals = entry?.terminals ?? null;
    this.agents = entry?.agents ?? null;
    this.git = repos.has(repoKey) ? true : null;
    this.settings = DEFAULT_SETTINGS;

    if (checking() || this.scope() === "agent") return;
    cx.spawn(async (cx) => {
      this.settings = (await loadSettings(NAME, DEFAULT_SETTINGS)).settings;
      cx.notify();
      if (!stale && !unknownRepo) return;
      if (stale) checked.set(machineKey, Date.now());
      const [terminals, agents, git] = await Promise.all([
        stale ? discoverTerminals(s?.machine ?? undefined, folder).catch(() => this.terminals ?? []) : this.terminals,
        stale ? knownAgents({ on: s?.machine ?? null }).catch(() => this.agents ?? []) : this.agents,
        unknownRepo
          ? exec("git", ["rev-parse", "--is-inside-work-tree"], { cwd: folder || undefined, on: s?.machine ?? undefined, timeout: 10000 })
              .then((r) => r.code === 0)
              .catch(() => false)
          : true,
      ]);
      const next = { terminals, agents: slimAgents(agents) };
      const shown = { terminals: this.terminals, agents: this.agents ? slimAgents(this.agents) : null };
      const gitWas = this.git;
      if (git === true) repos.add(repoKey);
      this.terminals = terminals;
      this.agents = agents;
      this.git = git;
      if (stale) {
        const cur = shared(`${NAME}.cache`) ?? {};
        const was = cur[machineKey];
        if (!was || !sameJSON(next, { terminals: was.terminals ?? null, agents: was.agents ?? null })) {
          setShared(`${NAME}.cache`, { ...cur, [machineKey]: { ...next, at: Date.now() } });
        }
      }
      if (!sameJSON(next, shown) || git !== gitWas) cx.notify();
    });
  }

  space() {
    const id = props()?.space;
    return spaces().find((s) => s.id === id) ?? spaces().find((s) => s.active) ?? null;
  }

  dismiss() {
    closeOverlay(props().overlay);
  }

  scope() {
    const s = props()?.scope;
    return [...MENUS, "looks", "close", "killagent"].includes(s) ? s : "plus";
  }

  chosen() {
    const ids = new Set(props()?.spaces ?? (props()?.space ? [props().space] : []));
    return spaces().filter((s) => ids.has(s.id));
  }

  openLooks(list) {
    const of = groupData().of;
    const parts = { colors: list.some((s) => !of[lookKey(s)]), icons: true };
    openOverlay({ mod: NAME, kind: "popup", frame: "none", at: "pointer", ...pickerFrame(parts), props: { scope: "looks", spaces: list.map((s) => s.id) } });
  }

  openGroupLooks(id) {
    openOverlay({
      mod: NAME,
      kind: "popup",
      frame: "none",
      at: "pointer",
      ...pickerFrame({ colors: true, icons: false }),
      props: { scope: "looks", groups: [id] },
    });
  }

  groupEntry(list) {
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
          run: () => request("awsome-sidebar", { kind: "join", spaces: ids(list), group: g.id }),
        })),
        mine.length ? "-" : null,
        { id: "g-new", label: "New group\u2026", icon: UI("plus"), run: () => request("awsome-sidebar", { kind: "newGroup", spaces: ids(list) }) },
        list.some((s) => d.of[lookKey(s)])
          ? { id: "g-out", label: "Remove from group", icon: UI("x"), run: () => request("awsome-sidebar", { kind: "join", spaces: ids(list), group: null }) }
          : null,
      ]),
    };
  }

  groupEntries() {
    const g = groupData().list.find((x) => x.id === props()?.group);
    if (!g) return [];
    return tidy([
      { id: "rename", label: "Rename", icon: UI("pencil-simple"), run: () => request("awsome-sidebar", { kind: "rename", group: g.id }) },
      { id: "looks", label: "Appearance\u2026", icon: UI("paint-brush"), run: () => this.openGroupLooks(g.id) },
      {
        id: "fold",
        label: g.folded ? "Expand" : "Collapse",
        icon: UI(g.folded ? "caret-down" : "arrows-in-line-vertical"),
        run: () => request("awsome-sidebar", { kind: "fold", group: g.id, folded: !g.folded }),
      },
      "-",
      { id: "ungroup", label: "Ungroup", icon: UI("x"), run: () => request("awsome-sidebar", { kind: "ungroup", group: g.id }) },
    ]);
  }

  pick(kind, value) {
    const gs = props()?.groups;
    if (gs?.length) request("awsome-sidebar", { kind: "groupColor", groups: gs, value });
    else request("awsome-sidebar", { kind: "look", spaces: ids(this.chosen()), part: kind, value });
  }

  current(list) {
    const gs = props()?.groups;
    if (gs?.length) return { color: groupData().list.find((g) => g.id === gs[0])?.color ?? null, icon: null };
    const looks = shared(LOOKS) ?? {};
    const all = list.map((s) => looks[lookKey(s)] ?? {});
    const same = (f) => (all.length && all.every((l) => (l[f] ?? null) === (all[0][f] ?? null)) ? (all[0][f] ?? null) : null);
    return { color: same("color"), icon: same("icon") };
  }

  manyEntries() {
    const list = this.chosen();
    const paths = list.map(place).filter(Boolean);
    return tidy([
      { id: "looks", label: "Appearance\u2026", icon: UI("paint-brush"), run: () => this.openLooks(list) },
      this.groupEntry(list),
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
            height: confirmHeight(this.closeText(list)),
            props: { scope: "close", spaces: list.map((s) => s.id) },
          }),
      },
    ]);
  }

  closeText(list) {
    const busy = list.flatMap((s) => s.tabs ?? []).filter((t) => t.status === "working" || t.status === "blocked").length;
    return { names: list.map((s) => s.name), note: busy ? `${busy} ${busy === 1 ? "agent is" : "agents are"} still working.` : null };
  }

  agentEntries() {
    const terminal = props()?.terminal;
    const r = readAgent(terminal);
    if (!r) return [];
    const mac = window()?.platform === "macos";
    return agentItems({ ...r.facts, status: r.status }).map((e) => {
      if (e === "-") return e;
      const keys = e.act === "rename" ? keyFor("pane.rename", mac) : null;
      return { ...e, icon: e.icon && (e.icon.includes("/") ? e.icon : UI(e.icon)), keys, run: (cx) => this.agentAct(e, terminal, r, cx) };
    });
  }

  agentAct(e, terminal, r, cx) {
    const { pane, pinned, cwd } = r.facts;
    if (e.act === "focus") run("agent.focus", { terminal });
    else if (e.act === "keep") run("terminal.keep", { terminal, place: "tab" });
    else if (e.act === "rename") run("pane.rename", { pane });
    else if (e.act === "pin") run("terminal.pin", { terminal, pinned: !pinned });
    else if (e.act === "park") run("terminal.park", { terminal });
    else if (e.act === "copy") {
      cx.write_to_clipboard(cwd);
      notify({ title: "Copied", body: cwd, level: "info", timeout: 2000 });
    } else if (e.act === "close") {
      if (e.ask)
        openOverlay({
          mod: NAME,
          kind: "dialog",
          width: CONFIRM.width,
          height: confirmHeight(killText(r.status)),
          props: { scope: "killagent", terminal },
        });
      else run("terminal.kill", { terminal });
    }
  }

  statusEntries() {
    const p = props();
    return tidy([
      { title: p.title },
      ...p.choices.map((c) =>
        c === "-"
          ? "-"
          : {
              id: c.id,
              label: c.label,
              icon: c.checked ? UI("check") : undefined,
              run: () => request("awsome-statusline", { kind: "click", item: p.item, choice: c.id }),
            },
      ),
    ]);
  }

  entries() {
    const s = this.space(),
      sid = s?.id;
    const scope = this.scope();
    const mac = window()?.platform === "macos";
    const reveal = mac ? "Reveal in Finder" : window()?.platform === "windows" ? "Reveal in File Explorer" : "Open in file manager";
    const hide = new Set((this.settings.terminals.hide ?? []).map((n) => String(n).toLowerCase()));
    const extra = (this.settings.terminals.extra ?? [])
      .map((line, i) => {
        const at = String(line).indexOf(":");
        const label = at > 0 ? String(line).slice(0, at).trim() : String(line).trim();
        const argv = (at > 0 ? String(line).slice(at + 1) : String(line)).trim().split(/\s+/).filter(Boolean);
        return { id: `extra-${i}`, label, argv };
      })
      .filter((t) => t.label && t.argv.length);
    const terms = [...(this.terminals ?? []), ...extra].filter((t) => !hide.has(t.label.toLowerCase()));
    const agents = this.agents ?? [];
    const folder = place(s);
    const say = (title) => (e) => notify({ title, body: String(e?.message ?? e), level: "error" });
    let n = 0;
    const agentEntry = (a) => {
      const digit = a.installed && n < 9 ? String(++n) : null;
      return {
        id: `a-${a.key}`,
        label: a.name,
        digit,
        image: a.icon && !a.tint ? a.icon : undefined,
        icon: a.icon && a.tint ? a.icon : undefined,
        keys: a.installed ? digit : "Not installed",
        disabled: !a.installed,
        reason: a.installed ? null : `${a.name} is not installed`,
        run: () => run("tab.new", { name: a.name, space: sid, argv: a.run }),
      };
    };
    return tidy([
      { title: "Terminals" },
      ...(this.terminals === null ? [{ id: "t-wait", label: "Looking for shells…", icon: SHELL, disabled: true }] : []),
      ...terms.map((t) => ({
        id: `t-${t.id}`,
        label: t.label,
        icon: SHELL,
        keys: t.default ? "Default" : t.tag,
        run: () => run("tab.new", t.default ? { space: sid } : { name: t.label, space: sid, argv: t.argv }),
      })),
      "-",
      { title: "Agents" },
      ...(this.agents === null ? [{ id: "a-wait", label: "Checking installed agents…", disabled: true }] : []),
      ...agents.filter((a) => a.installed).map(agentEntry),
      ...(agents.some((a) => !a.installed)
        ? [
            {
              id: "a-more",
              label: "More agents",
              icon: UI("dots-three"),
              submenu: [{ title: "Not installed" }, ...agents.filter((a) => !a.installed).map(agentEntry)],
            },
          ]
        : []),
      "-",
      {
        id: "wt-new",
        label: "New worktree…",
        icon: UI("git-branch"),
        disabled: this.git !== true,
        reason: this.git === false ? "Not a Git repository" : "Checking Git…",
        run: () => openOverlay({ mod: "worktree", kind: "dialog", width: 460, height: 280, props: { space: sid, folder, action: "new" } }),
      },
      {
        id: "wt-open",
        label: "Open worktree…",
        icon: UI("tree-structure"),
        disabled: this.git !== true,
        reason: this.git === false ? "Not a Git repository" : "Checking Git…",
        run: () => openOverlay({ mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: sid, folder, action: "open" } }),
      },
      ...(scope === "space"
        ? [
            "-",
            { id: "rename", label: "Rename", icon: UI("pencil-simple"), keys: keyFor("space.rename", mac), run: () => run("space.rename", { id: sid }) },
            { id: "looks", label: "Appearance\u2026", icon: UI("paint-brush"), run: () => this.openLooks([s]) },
            this.groupEntry([s]),
            {
              id: "reveal",
              label: reveal,
              icon: UI("folder-open"),
              disabled: !folder || Boolean(s?.machine),
              reason: s?.machine ? "The space is on another machine" : "The space has no folder",
              run: () => revealFolder(folder).catch(say("Could not open the folder")),
            },
            {
              id: "copy",
              label: "Copy path",
              icon: UI("copy"),
              disabled: !folder,
              reason: "The space has no folder",
              run: (cx) => {
                cx.write_to_clipboard(folder);
                notify({ title: "Copied", body: folder, level: "info", timeout: 2000 });
              },
            },
            "-",
            { id: "close", label: "Close space…", icon: UI("x"), danger: true, run: () => run("space.close", { id: sid }) },
          ]
        : []),
    ]);
  }

  render(cx) {
    const scope = this.scope();
    if (scope === "looks") return this.renderLooks();
    if (scope === "close") return this.renderClose();
    if (scope === "killagent") return this.renderKillAgent();
    const entries =
      scope === "spaces"
        ? this.manyEntries()
        : scope === "group"
          ? this.groupEntries()
          : scope === "statusline"
            ? this.statusEntries()
            : scope === "agent"
              ? this.agentEntries()
              : this.entries();
    const size = menuFrame(entries);
    const known = shared(`${NAME}.size`) ?? {};

    if (known[scope]?.width !== size.width || known[scope]?.height !== size.height) {
      cx.spawn(async (_cx) => {
        await null;
        setShared(`${NAME}.size`, { ...shared(`${NAME}.size`), [scope]: size });
      });
    }
    const go = (e, cx) => {
      this.dismiss();
      e.run(cx);
    };
    const nav = this.nav;
    return div()
      .size_full()
      .track_focus(this.handle)
      .on_key_down((ev, cx) => {
        const digit = !nav.open && /^[1-9]$/.test(ev.key) ? entries.find((e) => e.digit === ev.key) : null;
        if (digit) {
          cx.stop_propagation();
          go(digit, cx);
          return;
        }
        if (
          !menuNav(
            nav,
            entries,
            ev.key,
            (e) => go(e, cx),
            () => this.dismiss(),
          )
        )
          return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(
        menuView({
          id: NAME,
          entries,
          at: nav.at,
          run: go,
          open: nav.open,
          subAt: nav.subAt,
          onOpen: (id, cx) => {
            if (nav.open !== id) {
              nav.open = id;
              nav.subAt = -1;
              cx.notify();
            }
          },
          onDismiss: () => this.dismiss(),
          onSize: (s) => reportRendered(this, { scope, width: Math.round(s.width), height: Math.round(s.height), expected: size, at: Date.now() }),
        }),
      );
  }
}

Object.assign(AwsomeMenu.prototype, {
  renderLooks() {
    const hues = Object.entries(shared("awsome-sidebar.hues") ?? {});
    const cur = this.current(this.chosen());
    const of = groupData().of;
    const parts = props()?.groups ? { colors: true, icons: false } : { colors: this.chosen().some((s) => !of[lookKey(s)]), icons: true };
    const cells = pickerCells({ hues, ...parts });
    const nav = this.nav;
    const pick = (c) => this.pick(c.kind, c.value);
    return div()
      .size_full()
      .track_focus(this.handle)
      .on_key_down((ev, cx) => {
        if (!pickerNav(nav, cells, ev.key, pick, () => this.dismiss())) return;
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
          onPick: (kind, value) => this.pick(kind, value),
          onDismiss: () => this.dismiss(),
          onSize: (s) =>
            reportRendered(this, { scope: "looks", width: Math.round(s.width), height: Math.round(s.height), expected: pickerFrame(parts), at: Date.now() }),
        }),
      );
  },

  renderClose() {
    const list = this.chosen();
    const text = this.closeText(list);
    const yes = () => {
      this.dismiss();
      for (const s of list) run("space.close", { id: s.id, confirmed: true });
    };
    const size = { width: CONFIRM.width, height: confirmHeight(text) };
    return div()
      .w(size.width)
      .h(size.height)
      .track_focus(this.handle)
      .on_size_change((s) => reportRendered(this, { scope: "close", width: Math.round(s.width), height: Math.round(s.height), expected: size, at: Date.now() }))
      .on_key_down((ev, cx) => {
        if (confirmKey(ev.key, yes, () => this.dismiss())) cx.stop_propagation();
      })
      .child(
        confirmView({
          id: `${NAME}-close`,
          title: `Close ${list.length} spaces?`,
          ...text,
          action: "Close spaces",
          danger: true,
          onConfirm: yes,
          onCancel: () => this.dismiss(),
          mono: MONO,
        }),
      );
  },

  renderKillAgent() {
    const terminal = props()?.terminal;
    const r = readAgent(terminal);
    const text = killText(r?.status);
    const size = { width: CONFIRM.width, height: confirmHeight(text) };
    const yes = () => {
      this.dismiss();
      run("terminal.kill", { terminal });
    };
    return div()
      .w(size.width)
      .h(size.height)
      .track_focus(this.handle)
      .on_size_change((s) =>
        reportRendered(this, { scope: "killagent", width: Math.round(s.width), height: Math.round(s.height), expected: size, at: Date.now() }),
      )
      .on_key_down((ev, cx) => {
        if (confirmKey(ev.key, yes, () => this.dismiss())) cx.stop_propagation();
      })
      .child(
        confirmView({
          id: `${NAME}-killagent`,
          title: `Close ${r?.name ?? "agent"}?`,
          ...text,
          action: "Close agent",
          danger: true,
          onConfirm: yes,
          onCancel: () => this.dismiss(),
          mono: MONO,
        }),
      );
  },
});

async function revealFolder(abs) {
  const platform = window()?.platform;
  const opt = { cwd: abs, timeout: 10000 };
  if (platform === "macos") await exec("open", ["--", abs], opt);
  else if (platform === "windows") await exec("explorer.exe", [abs.split("/").join(BACKSLASH)], opt);
  else await exec("xdg-open", [abs], opt);
}
