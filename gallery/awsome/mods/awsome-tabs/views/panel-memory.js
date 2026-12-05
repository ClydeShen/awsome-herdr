import { spaces, run, layout } from "herdr";
import { find } from "../actions/engine.js";

const RESTORE_MS = 1000;

export const panelMemoryMethods = {
  syncPanel(cx) {
    const memory = this.config().rememberPanels;
    if (!memory) return;
    const space = spaces().find((s) => s.active);
    const root = layout();
    const panel = find(root, memory.container);
    const body = find(root, memory.stack);
    if (!space || !panel || !body) return;
    const key = JSON.stringify([memory.container, memory.stack, space.id]);
    const now = panel.hidden ? null : body.active;
    if (key !== this.spaceKey) {
      const first = this.spaceKey === undefined;
      this.spaceKey = key;
      this.pending = null;
      if (!(first && !Object.prototype.hasOwnProperty.call(this.panels, key))) {
        const stored = this.panels[key];
        const want = body.children?.some((c) => c.id === stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + RESTORE_MS };
          this.later(cx, () => {
            if (want) {
              run("layout.select", { stack: memory.stack, child: want });
              run("layout.show", { id: memory.container });
            } else run("layout.hide", { id: memory.container });
          });

          cx.timer.after(RESTORE_MS, (cx) => cx.notify());
          return;
        }
      }
    }

    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[key] === now) return;
    this.panels[key] = now;
    this.later(cx, () => localStorage.setItem("panels", JSON.stringify(this.panels)), "panelsPending");
  },
};
