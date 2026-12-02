import { machines, hc, watchFolder } from "herdr";
import { readCheckout } from "../git/checkouts.js";
import { duration } from "../settings.js";

const GIT_FALLBACK_MS = 60000;

const AT_ONCE = 6;

export const gitMethods = {
  due(now, snap) {
    const places = Object.create(null);
    for (const [id, fact] of snap.facts) places[id] = fact.key;
    const used = new Set(Object.values(places).filter((key) => JSON.parse(key)[1]));

    for (const key of Object.keys(this.git)) {
      if (used.has(key)) continue;
      delete this.git[key];
      delete this.checked[key];
      this.unsure.delete(key);
    }
    const due = new Set([...used].filter((key) => !(key in this.git)));

    this.addChangedBranches(due, now, snap.facts, places);
    this.addRevisited(due, places, used);
    this.addFinishedWork(due, snap.sp, snap.ps, places, used);
    this.addReconnected(due, used);
    this.addFallbacks(due, now, used);
    return due;
  },

  addChangedBranches(due, now, facts, places) {
    for (const [id, fact] of facts) {
      const key = places[id];
      const branch = fact.branch;
      const stale = branch && !this.unsure.has(key) && this.git[key]?.branch !== branch;
      if (stale && now - (this.checked[key] ?? 0) > 1000) due.add(key);
    }
  },

  addRevisited(due, places, used) {
    for (const [id, key] of Object.entries(places)) {
      if (this.at[id] && this.at[id] !== key && used.has(key)) due.add(key);
    }
    this.at = places;
  },

  addFinishedWork(due, spaceList, paneList, places, used) {
    const spaceByTab = {};
    for (const space of spaceList) {
      for (const tab of space.tabs ?? []) spaceByTab[tab.id] = space;
    }
    const busy = {};
    for (const pane of paneList) {
      if (!pane.terminal || !spaceByTab[pane.tab]) continue;
      busy[pane.pane] = pane.status === "working" || !(pane.program?.shell || pane.program?.agent);
      if (this.busy[pane.pane] && !busy[pane.pane]) {
        const key = places[spaceByTab[pane.tab].id];
        this.sameRepo(key, used).forEach((k) => due.add(k));
      }
    }
    this.busy = busy;
  },

  addReconnected(due, used) {
    for (const machine of machines()) {
      const ready = machine.layout === "ready";
      if (ready && this.ready[machine.name] === false) {
        for (const key of used) if (JSON.parse(key)[0] === machine.name) due.add(key);
      }
      this.ready[machine.name] = ready;
    }
  },

  addFallbacks(due, now, used) {
    const every = duration(this.settings.git.retry_after, GIT_FALLBACK_MS);
    for (const key of used) {
      const watched = this.git[key] || this.unsure.has(key);
      const shown = !this.folded.has(JSON.parse(key)[0]);
      if (watched && shown && now - (this.checked[key] ?? 0) > every) due.add(key);
    }
  },

  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  },

  refreshMachines(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["machine", "ls", "--json"]);
        if (r.code === 0) this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary);
      } catch {}
      cx.notify();
    });
  },

  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(
          Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
            while (next < keys.length) await this.check(keys[next++], cx);
          }),
        );
      }
      this.dropUnused();
      this.refreshing = false;
      cx.notify();
    });
  },

  dropUnused() {
    const used = new Set(
      Object.values(this.git)
        .filter(Boolean)
        .map((g) => JSON.parse(g.repo))
        .filter(([on]) => !on)
        .map(([, repo]) => repo),
    );
    for (const [repo, pending] of this.watching) {
      if (used.has(repo)) continue;
      pending.cancel?.();
      this.watching.delete(repo);
    }
  },

  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      const info = await readCheckout(cwd, on);
      this.git[key] = info;
      if (info && !on) this.watch(JSON.parse(info.repo)[1], cx);
    } catch {
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  },

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  },
};
