import { View } from "gpui-kit";
import { appHome, readTextFile, layout, shared, setShared, nextCommand, props, notify, openOverlay, spaces, agents, checking } from "herdr";
import { later as runLater } from "./later.js";
import { loadSettings } from "./settings.js";
import { buttons, execute } from "./actions/engine.js";
import { requiredMod } from "./actions/toolbar.js";
import { panelMemoryMethods } from "./views/panel-memory.js";
import { arrangementMethods } from "./views/arrangement.js";
import { dragMethods, DRAG_KEY, DRAG_TIMEOUT_MS } from "./views/drags.js";
import { tabBarMethods } from "./views/tab-bar.js";
import { menuMethods } from "./views/menu.js";
import { nameMethods } from "./actions/names.js";

const DEFAULT_SETTINGS = {
  tabs: { max_width: 170, drag_delay: "0ms", auto_name: true, middle_click_close: true },
  menu: { width: 240 },
};

const DEFAULTS = {
  rememberPanels: { container: "panel", stack: "panel-body" },
  buttons: [
    {
      id: "files",
      label: "Files",
      icon: "file",
      when: { node: "files" },
      action: { type: "panel", container: "panel", stack: "panel-body", target: "files" },
    },
    {
      id: "changes",

      label: "Git",
      icon: "mods/awsome-icons/ui/git-branch.svg",
      when: { node: "changes" },
      action: { type: "panel", container: "panel", stack: "panel-body", target: "changes" },
    },
  ],
};

class Tabs extends View {
  config() {
    return { ...DEFAULTS, ...props() };
  }

  init(_props, cx) {
    this.settings = DEFAULT_SETTINGS;
    this.tabDrag = null;
    this.actionPoint = null;
    this.actionSeen = 0;
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    this.panels = {};
    this.installedMods = null;
    try {
      const saved = JSON.parse(localStorage.getItem("panels") ?? "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) this.panels = saved;
    } catch {}

    if (checking()) return;
    cx.spawn(async (cx) => {
      const root = layout();
      const needed = [...new Set((this.config().buttons ?? []).map((b) => requiredMod(b, root)).filter((m) => m?.startsWith("awsome-")))];
      const found = await Promise.all(needed.map(async (mod) => ((await readTextFile(`${appHome()}/mods/${mod}/mod.json`).catch(() => null)) ? mod : null)));
      this.installedMods = new Set(found.filter(Boolean));
      cx.notify();
    });
    cx.spawn(async (cx) => {
      const { settings, problems } = await loadSettings("awsome-tabs", DEFAULT_SETTINGS);
      this.settings = settings;
      this.settingsReady = true;
      for (const problem of problems) console.warn(`awsome-tabs mod.json settings: ${problem}`);
      cx.notify();
    });
    if (this.config().mode !== "overflow") {
      cx.spawn(async (cx) => {
        for (;;) {
          const command = await nextCommand();
          try {
            this.command(command);
          } catch (error) {
            notify({ title: "Awsome Tabs", body: String(error.message ?? error), level: "error" });
          }
          cx.notify();
        }
      });
    }
  }

  follow(cx) {
    this.syncPanel(cx);
    this.nameTabs(cx);
    this.watchDrag(cx);
  }

  later(cx, fn, flag) {
    runLater(this, cx, fn, flag);
  }

  watchDrag(cx) {
    const drag = shared(DRAG_KEY);
    if (!drag || this.dragWatch) return;
    this.dragWatch = true;
    cx.timer.after(Math.max(0, DRAG_TIMEOUT_MS - this.actionAge(drag)), (cx) => this.checkDrag(cx));
  }

  checkDrag(cx) {
    this.dragWatch = false;
    const drag = shared(DRAG_KEY);
    if (!drag) return;
    if (this.actionAge(drag) <= DRAG_TIMEOUT_MS) {
      this.watchDrag(cx);
      return;
    }
    if (drag.scope === this.toolbarScope()) setShared(DRAG_KEY, null);
  }

  entries() {
    return buttons(this.config(), layout(), this.installedMods);
  }

  command(command) {
    if (command === "overflow") return this.openActions(this.toolbar().overflow);

    if (command.startsWith("check-open:")) {
      const named = command.slice(11),
        shown = spaces().find((s) => s.active);
      const ids = spaces()
        .filter((s) => (s.machine ?? null) === (shown?.machine ?? null))
        .slice(0, 2)
        .map((s) => s.id);

      const group = (shared("awsome-sidebar.groups")?.list ?? [])[0]?.id;
      const scope = named === "grouplooks" ? "looks" : named;
      return openOverlay({
        mod: "awsome-menu",
        kind: scope === "close" ? "dialog" : "popup",
        frame: "none",
        width: 600,
        height: 700,
        props: {
          scope,
          space: shown?.id,
          spaces: ids,
          group,
          groups: named === "grouplooks" && group ? [group] : undefined,
          terminal: scope === "agent" ? agents()[0]?.address : undefined,
        },
      });
    }
    if (command === "space-menu") {
      const size = (shared("awsome-menu.size") ?? {}).space ?? { width: 300, height: 620 };
      return openOverlay({ mod: "awsome-menu", kind: "popup", frame: "none", ...size, props: { scope: "space", space: spaces().find((s) => s.active)?.id } });
    }
    if (!command.startsWith("button:")) return;
    const entry = this.entries().find((button) => button.id === command.slice(7));
    if (entry) this.act(entry.action);
  }

  act(action) {
    try {
      execute(action);
    } catch (error) {
      notify({ title: "Awsome Tabs", body: String(error.message ?? error), level: "error" });
    }
  }
}

Object.assign(Tabs.prototype, panelMemoryMethods, arrangementMethods, dragMethods, tabBarMethods, menuMethods, nameMethods);

export default Tabs;
