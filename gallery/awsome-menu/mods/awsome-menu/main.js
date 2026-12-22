import { View, div } from "gpui-kit";
import { spaces, knownAgents, closeOverlay, props, exec, shared, setShared, checking, window } from "herdr";
import { menuView, menuFrame, menuNav } from "./menu.js";
import { loadSettings } from "./settings.js";
import { withRequest } from "./request-queue.js";
import { place, discoverTerminals, discoverTemplates, slimAgents, buildPlusEntries } from "./terminals.js";
import { MENUS, openLooks, groupEntry, groupEntries, manyEntries, renderLooks, renderClose } from "./spaces-menu.js";
import { agentEntries, renderKillAgent } from "./agent-menu.js";
import { statusEntries } from "./statusline-menu.js";
import { lookUpMachine, machineEntries } from "./machine-menu.js";

const NAME = "awsome-menu";
const DEFAULT_SETTINGS = { terminals: { hide: [], extra: [] } };
const CACHE_TTL = 10 * 60 * 1000;

const checked = new Map();
const repos = new Map();
const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export default class AwsomeMenu extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.nav = { at: -1, open: null, subAt: -1, hover: null };
    this.terminals = null;
    this.agents = null;
    this.templates = null;
    this.git = null;
    this.settings = DEFAULT_SETTINGS;

    const scope = this.scope();
    this.machine = null;
    if (scope === "machine" && !checking())
      cx.spawn(async (cx) => {
        this.machine = await lookUpMachine().catch(() => ({ addresses: [], user: "", ssh: null }));
        cx.notify();
      });
    if (checking() || (scope !== "plus" && scope !== "space")) return;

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
    this.templates = entry?.templates ?? null;
    this.git = repos.has(repoKey) ? repos.get(repoKey) : null;

    cx.spawn(async (cx) => {
      this.settings = (await loadSettings(NAME, DEFAULT_SETTINGS)).settings;
      cx.notify();
      if (!stale && !unknownRepo) return;
      if (stale) checked.set(machineKey, Date.now());
      const [terminals, agents, templates, git] = await Promise.all([
        stale ? discoverTerminals(s?.machine ?? undefined, folder).catch(() => this.terminals ?? []) : this.terminals,
        stale ? knownAgents({ on: s?.machine ?? null }).catch(() => this.agents ?? []) : this.agents,
        stale ? discoverTemplates(s?.machine ?? undefined).catch(() => this.templates ?? []) : this.templates,
        unknownRepo
          ? exec("git", ["rev-parse", "--is-inside-work-tree"], { cwd: folder || undefined, on: s?.machine ?? undefined, timeout: 10000 })
              .then((r) => r.code === 0)
              .catch(() => false)
          : repos.get(repoKey),
      ]);
      const next = { terminals, agents: slimAgents(agents), templates };
      const shown = { terminals: this.terminals, agents: this.agents ? slimAgents(this.agents) : null, templates: this.templates };
      const gitWas = this.git;
      if (unknownRepo) repos.set(repoKey, git);
      this.terminals = terminals;
      this.agents = agents;
      this.templates = templates;
      if (stale) {
        const cur = shared(`${NAME}.cache`) ?? {};
        const was = cur[machineKey];
        if (!was || !sameJSON(next, { terminals: was.terminals ?? null, agents: was.agents ?? null, templates: was.templates ?? null })) {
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

  request(owner, body) {
    setShared(`${owner}.requests`, withRequest(shared(`${owner}.requests`), NAME, body));
  }

  reportRendered(value) {
    const { at: _now, ...now } = value;
    const { at: _was, ...was } = shared(`${NAME}.rendered`) ?? {};
    if (this.reported && sameJSON(now, was)) return;
    this.reported = true;
    setShared(`${NAME}.rendered`, value);
  }

  render(cx) {
    const scope = this.scope();
    if (scope === "looks") return renderLooks(this);
    if (scope === "close") return renderClose(this);
    if (scope === "killagent") return renderKillAgent(this);
    const entries =
      scope === "spaces"
        ? manyEntries(this)
        : scope === "group"
          ? groupEntries(this)
          : scope === "statusline"
            ? statusEntries(this)
            : scope === "machine"
              ? machineEntries(this.machine, window()?.platform)
              : scope === "agent"
                ? agentEntries()
                : buildPlusEntries(this, { openLooks, groupEntry: (list) => groupEntry(this, list) });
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
          hovered: nav.hover,
          onHover: (id, hovered, cx) => {
            const next = hovered ? id : nav.hover === id ? null : nav.hover;
            if (nav.hover !== next) {
              nav.hover = next;
              cx.notify();
            }
          },
          onDismiss: () => this.dismiss(),
          bottom: Number(props()?.sitsAbove) || 0,
          onSize: (s) => this.reportRendered({ scope, width: Math.round(s.width), height: Math.round(s.height), expected: size, at: Date.now() }),
        }),
      );
  }
}
