// The Files tree's entry lists: a create, rename or delete is shown at once (holds), and one entry
// is put into or taken out of a loaded folder. Mixed into FileTree.prototype (see main.js); `this` is the tree.
import { ancestors, sortEntries } from "./util.js";

export const entryMethods = {
  // A create, rename or delete moves its rows on screen at once, and the disk catches up behind
  // them. Until it has, a reload that reads the disk half-way must not take them back: a "hold" says
  // that `name` in `folder` is to be there (`add`, with its entry) or gone (`del`).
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

  // Puts an entry into a loaded folder (false if it is already there or the folder is not loaded).
  putEntry(folder, entry) {
    const list = this.entries.get(folder);
    if (!list || list.some((x) => x.name === entry.name)) return false;
    this.entries.set(folder, sortEntries([...list, entry]));
    for (const d of [...ancestors(folder ? `${folder}/x` : "x"), ""]) this.sizes.delete(d);
    return true;
  },

  // Takes an entry out of a loaded folder and returns it (null if it was not there).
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
