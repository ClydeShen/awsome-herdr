// The spaces list's order: worktrees nested under their main space, the moves that make it so, the sort and the change stamps.
import { spaces, machines, panes, run } from "herdr";
import { checkoutKey } from "../git/checkouts.js";
import { spaceSortOf } from "./spaces-shared.js";

// The state of a tab for Recent: done and idle count as one.
const stateOf = (tab) => (tab.status === "done" ? "idle" : (tab.status ?? null));

export const orderMethods = {
  // ── Space navigation and worktree/machine grouping ────────────────────────

  // Tells the agents block, a separate copy, which main space each space belongs
  // to: the repository's open main checkout, else the repository's folder name.
  // follow() publishes it when it differs from the shared copy.
  parentsOf(sp, ps) {
    const known = sp.map((w) => ({ w, g: this.git[checkoutKey(w, ps)] })).filter((r) => r.g);
    const parents = {};
    for (const { w, g } of known) {
      const main = known.find((r) => r.g.repo === g.repo && !r.g.linked);
      const folder = JSON.parse(g.repo)[1]
        .replace(/\/\.git\/?$/, "")
        .split("/")
        .pop();
      parents[w.id] = { key: g.repo, label: main?.w.name || folder };
    }
    return parents;
  },

  // Spaces in order, each worktree space moved under its main checkout's.
  ordered() {
    const sp = spaces();
    const ps = panes();
    const ready = (w) =>
      this.shown.has(w.id) ||
      checkoutKey(w, ps) in this.git ||
      Date.now() - (this.born[w.id] ??= Date.now()) > 1500;
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const list = sp.map((w, i) => ({ w, i, g: this.git[checkoutKey(w, ps)] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      const first = r.g && !r.g.linked && !placed.has(r.g.repo);
      const kids = first ? list.filter((k) => nested(k) && k.g.repo === r.g.repo) : [];
      out.push({ ...r, tree: null, kids: kids.length });
      if (!first) continue;
      placed.add(r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    // A group's spaces sit together, and Herdr's own order nests the worktrees too, so the model
    // and the list agree and the number keys pick the space the row shows.
    const gathered = this.gatherGroups(out);
    this.nest(sp, gathered);
    return this.sorted(gathered.filter((r) => this.shown.has(r.w.id)));
  },

  // Move Herdr's spaces so each worktree sits under its main checkout, as
  // Herdr's own sidebar does. The batch is planned here and run after the frame
  // (settle, runMoves): render never runs a command. A write that lost a race is
  // tried again once the machines answer.
  nest(sp, out) {
    const order = sp.map((w) => w.id);
    const target = out.map((r) => r.w.id);
    const key = JSON.stringify([order, target, machines()]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
      this.moves = [];
      return;
    }
    if (this.ordering?.key === key && !this.orderingDue(Date.now())) return;
    this.moves = this.planOrder(order, target);
    this.ordering = {
      key,
      at: Date.now(),
      machines: [...new Set(this.moves.map((m) => sp.find((s) => s.id === m.id)?.machine ?? null))],
    };
  },

  // The space.move commands that turn `order` into `target`, simulated so every later index counts
  // the earlier moves.
  planOrder(order, target) {
    const now = [...order];
    const moves = [];
    for (let i = 0; i < target.length; i++) {
      const from = now.indexOf(target[i]);
      if (from === i || from === -1) continue;
      moves.push({ id: target[i], index: i + 1 });
      now.splice(i, 0, now.splice(from, 1)[0]);
    }
    return moves;
  },

  // Runs the moves now. Only for an event (a drop in groups.js), never from render.
  applyOrder(order, target) {
    for (const m of this.planOrder(order, target)) run("space.move", { id: m.id, index: m.index });
  },

  // The last batch is tried again when the machines that hold the spaces can
  // answer, and not before: a write that Herdr dropped must not be repeated
  // on every redraw.
  orderingDue(now) {
    return (
      this.ordering &&
      now - this.ordering.at >= 1000 &&
      this.ordering.machines.every((name) =>
        machines().some((m) => m.name === name && m.layout === "ready"),
      )
    );
  },

  // Whether track would stamp something: a tab not seen before, or whose state changed.
  stampsDue(sp) {
    return sp.some((w) =>
      (w.tabs ?? []).some((tab) => {
        const was = this.changed[tab.id];
        return !(was && was.s === stateOf(tab));
      }),
    );
  },

  // Stamps tabs whose state changed. Done and idle count as one: looking at a space whose
  // agent finished turns done into idle, and looking isn't anything happening in it. A tab
  // seen for the first time starts at Herdr's own stamp (0 when nothing has changed since
  // Herdr started). Run from follow() through later(), never from render.
  track(sp, now) {
    let dirty = false;
    const listed = new Set();
    for (const w of sp)
      for (const tab of w.tabs ?? []) {
        listed.add(tab.id);
        const s = stateOf(tab);
        const was = this.changed[tab.id];
        if (was && was.s === s) continue;
        const at = was ? now : Math.max(0, tab.changed_at ?? 0, tab.working_since ?? 0);
        this.changed[tab.id] = { s, at };
        dirty = true;
      }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    for (const [k, c] of Object.entries(this.changed))
      if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    try {
      localStorage.setItem("spaces.changed", JSON.stringify(this.changed));
    } catch {}
  },

  // When something in a space last changed state, or 0 when nothing is known.
  since(w) {
    return Math.max(0, ...(w.tabs ?? []).map((tab) => this.changed[tab.id]?.at ?? 0));
  },

  // The rows in the picked order. A main space and its worktrees move together, the worktrees
  // still under it in the same order; for Recent the group goes by its latest change. Ties
  // keep Herdr's order. While a row is pressed the order holds still, so the row under the
  // pointer stays the one pressed.
  sorted(rows) {
    const sort = spaceSortOf().id;
    if (sort === "manual") {
      this.frozen = null;
      return rows;
    }
    const groups = [];
    for (const r of rows) {
      if (!r.tree) groups.push([]);
      groups.at(-1).push(r);
    }
    const head = (g) => g[0].w.id;
    let keyed;
    if (this.pressed !== null && this.frozen) {
      const at = new Map(this.frozen.map((id, n) => [id, n]));
      keyed = groups.map((g) => ({ g, k: at.get(head(g)) ?? at.size }));
      keyed.sort((a, b) => a.k - b.k);
    } else if (sort === "name") {
      keyed = groups.map((g) => ({ g, k: g[0].w.name }));
      keyed.sort((a, b) => a.k.localeCompare(b.k, undefined, { sensitivity: "base" }));
    } else {
      keyed = groups.map((g) => ({ g, k: Math.max(...g.map((r) => this.since(r.w))) }));
      keyed.sort((a, b) => b.k - a.k);
    }
    this.frozen = keyed.map(({ g }) => head(g));
    return keyed.flatMap(({ g }) => g);
  },
};
