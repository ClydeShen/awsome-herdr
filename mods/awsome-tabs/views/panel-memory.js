// Which panel each space had open, restored when you return to the space.
import { spaces, run, layout } from "herdr";
import { find } from "../actions/engine.js";

// How long a restore may take to reach the layout before the saved choice is taken again.
const RESTORE_MS = 1000;

export const panelMemoryMethods = {
  // ── Per-space panel memory ───────────────────────────────────────────────

  // Called from follow() in render: compares, and queues the commands and the save with later().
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
          // Frame back once the wait is over, so the pending restore is judged then.
          cx.timer.after(RESTORE_MS, (cx) => cx.notify());
          return;
        }
      }
    }
    // Commands are queued. Let a restore reach the layout before saving again,
    // or the old visible panel would overwrite the preference we just restored.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[key] === now) return;
    this.panels[key] = now;
    this.later(cx, () => localStorage.setItem("panels", JSON.stringify(this.panels)), "panelsPending");
  },
};
