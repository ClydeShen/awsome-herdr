// Row selection in the Files tree: Ctrl, Shift and the selection bar. Mixed into FileTree.prototype (see main.js); `this` is the tree.
import { dirOf, baseOf } from "./util.js";

export const selectionMethods = {
  // Several rows selected: the way back. Esc, a click on empty space, the bar's x and any plain
  // click all end up here or in the cursor setter. `keep` leaves the cursor row selected.
  clearSelection(keep = false) {
    this.sel = keep && this.cursor ? new Set([this.cursor]) : new Set();
    this.anchor = keep ? this.cursor : "";
    if (!keep) this._cursor = "";
  },

  // Ctrl (Cmd on macOS) adds a row to the selection or takes it out, without opening it.
  toggleSelect(rel) {
    const next = new Set(this.sel);
    if (!this.sel.size && this.cursor) next.add(this.cursor);
    if (next.has(rel)) next.delete(rel);
    else next.add(rel);
    this.sel = next;
    this.anchor = rel;
    this._cursor = rel;
  },

  // Shift: every visible row from the anchor to this one, in the order they are drawn.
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

  // Two or more rows: the selection bar shows, the menu is the several-rows one.
  paths() {
    return [...this.sel];
  },

  // A file deleted or renamed outside leaves the selection. A row whose folder isn't loaded is
  // kept: nothing says it is gone. Fewer than two rows left and the bar goes by itself.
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
