import { ancestors, sortEntries } from "./util.js";

export const entryMethods = {
  hold(h) {
    this.holds ??= new Map();
    this.holds.set(`${h.kind}:${h.folder}/${h.name}`, h);
    return h;
  },

  release(...hs) {
    for (const h of hs) this.holds?.delete(`${h.kind}:${h.folder}/${h.name}`);
  },

  withHolds(path, list) {
    if (!this.holds?.size) return list;
    let out = list;
    for (const h of this.holds.values()) {
      if (h.folder !== path) continue;
      if (h.kind === "add" && !out.some((x) => x.name === h.entry.name)) out = sortEntries([...out, h.entry]);
      else if (h.kind === "del") out = out.filter((x) => x.name !== h.name);
    }
    return out;
  },

  putEntry(folder, entry) {
    const list = this.entries.get(folder);
    if (!list || list.some((x) => x.name === entry.name)) return false;
    this.entries.set(folder, sortEntries([...list, entry]));
    for (const d of [...ancestors(folder ? `${folder}/x` : "x"), ""]) this.sizes.delete(d);
    return true;
  },

  dropEntry(folder, name) {
    const list = this.entries.get(folder),
      at = list ? list.findIndex((x) => x.name === name) : -1;
    if (at < 0) return null;
    const entry = list[at];
    this.entries.set(
      folder,
      list.filter((x) => x !== entry),
    );
    for (const d of [...ancestors(folder ? `${folder}/x` : "x"), ""]) this.sizes.delete(d);
    return entry;
  },
};
