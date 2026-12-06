import { dirOf, baseOf } from "./util.js";

export const selectionMethods = {
  clearSelection(keep = false) {
    this.sel = keep && this.cursor ? new Set([this.cursor]) : new Set();
    this.anchor = keep ? this.cursor : "";
    if (!keep) this._cursor = "";
  },

  toggleSelect(rel) {
    const next = new Set(this.sel);
    if (!this.sel.size && this.cursor) next.add(this.cursor);
    if (next.has(rel)) next.delete(rel);
    else next.add(rel);
    this.sel = next;
    this.anchor = rel;
    this._cursor = rel;
  },

  extendSelection(rel, rows) {
    const from = this.anchor || this.cursor || rel;
    const i = rows.findIndex((r) => r.rel === from),
      j = rows.findIndex((r) => r.rel === rel);
    if (j < 0) return;
    if (i < 0) {
      this.sel = new Set([rel]);
      this.anchor = rel;
      this._cursor = rel;
      return;
    }
    const [lo, hi] = i < j ? [i, j] : [j, i];
    this.sel = new Set(rows.slice(lo, hi + 1).map((r) => r.rel));
    this.anchor = from;
    this._cursor = rel;
  },

  paths() {
    return [...this.sel];
  },

  pruneSelection() {
    if (!this.sel.size) return;
    const gone = (rel) => {
      const list = this.entries.get(dirOf(rel));
      return Boolean(list) && !list.some((e) => e.name === baseOf(rel));
    };
    const keep = [...this.sel].filter((rel) => !gone(rel));
    if (keep.length !== this.sel.size) this.sel = new Set(keep);
  },
};
