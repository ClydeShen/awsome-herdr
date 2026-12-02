import { machines, run } from "herdr";
import { spaceSortOf } from "./spaces-shared.js";

const stateOf = (tab) => (tab.status === "done" ? "idle" : (tab.status ?? null));

export const orderMethods = {
  parentsOf(sp, facts) {
    const known = sp.map((w) => ({ w, g: this.git[facts.get(w.id).key] })).filter((r) => r.g);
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

  ordered({ sp, facts } = this.snapshot()) {
    const ready = (w) => {
      if (this.shown.has(w.id) || facts.get(w.id).key in this.git) return true;
      const now = Date.now();
      this.born[w.id] ??= Date.now();
      return now - this.born[w.id] > 1500;
    };
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const list = sp.map((w, i) => ({ w, i, g: this.git[facts.get(w.id).key] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set();
    for (const r of list) {
      if (nested(r)) continue;
      const first = r.g && !r.g.linked && !placed.has(r.g.repo);
      const kids = first ? list.filter((k) => nested(k) && k.g.repo === r.g.repo) : [];
      out.push({ ...r, tree: null, kids: kids.length });
      if (!first) continue;
      placed.add(r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }

    const gathered = this.gatherGroups(out);
    this.nest(sp, gathered);
    return this.sorted(gathered.filter((r) => this.shown.has(r.w.id)));
  },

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

  applyOrder(order, target) {
    for (const m of this.planOrder(order, target)) run("space.move", { id: m.id, index: m.index });
  },

  orderingDue(now) {
    return (
      this.ordering && now - this.ordering.at >= 1000 && this.ordering.machines.every((name) => machines().some((m) => m.name === name && m.layout === "ready"))
    );
  },

  stampsDue(sp) {
    return sp.some((w) =>
      (w.tabs ?? []).some((tab) => {
        const was = this.changed[tab.id];
        return !(was && was.s === stateOf(tab));
      }),
    );
  },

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

    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    try {
      localStorage.setItem("spaces.changed", JSON.stringify(this.changed));
    } catch {}
  },

  since(w) {
    return Math.max(0, ...(w.tabs ?? []).map((tab) => this.changed[tab.id]?.at ?? 0));
  },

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
