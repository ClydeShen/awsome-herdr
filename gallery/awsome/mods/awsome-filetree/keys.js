import { window } from "herdr";
import { undoLast } from "./editundo.js";
import { dirOf, join } from "./util.js";
import { copy, sendToAgent, askSend, openExternal } from "./menu-entries.js";
import { VIEWS } from "./look.js";

const MANY_BLOCKED_KEYS = new Set(["enter", "space", "p", "right", "l", "left", "h"]);

export const keyMethods = {
  move(rows, delta) {
    if (!rows.length) return;
    const at = rows.findIndex((r) => r.rel === this.cursor);
    const next = Math.max(0, Math.min(rows.length - 1, at < 0 ? (delta > 0 ? 0 : rows.length - 1) : at + delta));
    this.cursor = rows[next].rel;
    this.scroll.scroll_to_item(next);
  },

  goUp() {
    if (!this.root) return;
    const norm = this.root.split(String.fromCharCode(92)).join("/").replace(/[/]+$/, "");
    const at = norm.lastIndexOf("/");
    if (at < 0) return;
    let up = norm.slice(0, at);
    if (!up) up = "/";
    else if (/^[A-Za-z]:$/.test(up)) up += "/";
    this.follow = false;
    this.pinned = up;
    this.pinnedOn = this.on;
    this.cursor = norm.slice(at + 1);
    this.scrollTo = this.cursor;
  },
  enterFolder(rel, cx) {
    if (!this.root || !rel) return;
    if (this.query) this.clearSearch(cx);
    this.follow = false;
    this.pinned = join(this.root, rel);
    this.pinnedOn = this.on;
    this.cursor = "";
  },

  followPane() {
    this.follow = true;
    this.pinned = null;
  },

  command(name, cx) {
    const c = String(name ?? "").replace(/^awsome-filetree[.:]/, "");
    if (this.edit && ["rename", "trash", "undo", "copy", "paste"].includes(c)) return;

    if (this.view === "search" && ["rename", "trash", "undo", "into", "menu"].includes(c)) return;
    if (c === "up") this.goUp();
    else if (c === "follow") this.followPane();
    else if (c === "menu") {
      const cur = this.rows().find((r) => r.rel === this.cursor);
      if (this.sel.size > 1) this.openManyMenu();
      else if (cur) this.openMenu(cur.rel, Boolean(cur.e?.dir));
    } else if (c === "into") {
      const cur = this.rows().find((r) => r.rel === this.cursor);
      if (cur?.e?.dir) this.enterFolder(cur.rel, cx);
    } else if (c === "rename") {
      if (this.cursor) this.startEdit("rename", this.cursor, cx);
    } else if (c === "trash") {
      if (!this.typing) this.trashRequest(this.sel.size > 1 ? this.paths() : [this.cursor].filter(Boolean), cx);
    } else if (c === "copy" || c === "paste") {
      if (this.typing || this.file || this.view === "search") return;
      if (c === "copy") this.copyFilesRequest(this.sel.size > 1 ? this.paths() : [this.cursor].filter(Boolean), cx);
      else this.pasteFilesRequest(this.pasteTarget(), cx);
    } else if (c === "undo") undoLast(this, cx);
    else return;
    cx.notify();
  },

  keyTyping(k, rows, cx) {
    if (k === "escape") {
      if (this.query) this.clearSearch(cx);
      else this.handle.focus();
      return true;
    }
    if (k === "down" || k === "up") {
      this.move(rows, k === "down" ? 1 : -1);
      return true;
    }
    return false;
  },

  keyPreview(k) {
    if (k === "escape" || k === "left" || k === "h") {
      this.closePreview();
      return true;
    }
    if (k === "o" && !this.on) {
      openExternal(join(this.root, this.file)).catch(() => {});
      return true;
    }
    return false;
  },

  keyMultiSelect(k, shift, cx) {
    if (k === "y") {
      copy(cx, (shift ? this.paths().map((p) => join(this.root, p)) : this.paths()).join("\n"));
      return true;
    }
    if (k === "a") {
      askSend(
        cx,
        this.paths().map((p) => join(this.root, p)),
      );
      return true;
    }
    return MANY_BLOCKED_KEYS.has(k) ? false : null;
  },

  keyTreeAction(e, rows, cur, cx) {
    const k = e.key;
    const shift = e.modifiers.shift;
    const add = window()?.platform === "macos" ? e.modifiers.platform : e.modifiers.control;
    const navDelta =
      k === "up" || k === "k"
        ? -1
        : k === "down" || k === "j"
          ? 1
          : k === "pageup"
            ? -10
            : k === "pagedown"
              ? 10
              : k === "home"
                ? -rows.length
                : k === "end"
                  ? rows.length
                  : null;
    if (navDelta !== null) {
      const from = this.anchor || this.cursor;
      this.move(rows, navDelta);
      if (shift) {
        this.anchor = from;
        this.extendSelection(this.cursor, rows);
      } else this.anchor = this.cursor;
      return true;
    }
    if (k === "space" && add && cur) {
      this.toggleSelect(cur.rel);
      return true;
    }
    if (k === "/") {
      this.input.focus();
      return true;
    }
    if (k === ".") {
      this.showHidden = !this.showHidden;
      this.savePrefs();
      return true;
    }
    if (k === "escape") {
      this.cancelWait();
      if (this.query) this.clearSearch(cx);
      else if (this.sel.size) this.clearSelection();
      else this.hideSlot();
      return true;
    }
    if (this.sel.size > 1) {
      const multi = this.keyMultiSelect(k, shift, cx);
      if (multi !== null) return multi;
    }
    if (/^[1-9]$/.test(k) && VIEWS[Number(k) - 1]) {
      this.setView(VIEWS[Number(k) - 1][0], cx);
      return true;
    }
    if (!cur) return false;
    if ((k === "right" || k === "l") && cur.e.dir && !cur.open) this.toggle(cur.rel, cx);
    else if (k === "left" || k === "h") {
      if (cur.e.dir && cur.open && !this.hits) this.toggle(cur.rel, cx);
      else if (dirOf(cur.rel) || cur.depth) {
        this.cursor = dirOf(cur.rel);
        this.scrollTo = this.cursor;
      }
    } else if (k === "enter") {
      if (this.hits) this.jump(cx);
      else if (cur.e.dir) this.toggle(cur.rel, cx);
      else this.openFile(cur.rel, cx);
    } else if (k === "space") {
      if (cur.e.dir) this.toggle(cur.rel, cx);
      else this.previewSlot(cur.rel, cx, true);
    } else if (k === "p" && !cur.e.dir) this.previewSlot(cur.rel, cx, true);
    else if (k === "y") copy(cx, shift ? join(this.root, cur.rel) : cur.rel);
    else if (k === "a") sendToAgent(cx, join(this.root, cur.rel));
    else return false;
    return true;
  },

  key(e, cx) {
    if (this.drag?.active) {
      if (e.key === "escape") this.cancelDrag(cx);
      cx.stop_propagation();
      return;
    }
    if (this.edit) {
      if (e.key === "escape") {
        this.cancelEdit(cx);
        cx.stop_propagation();
      }
      return;
    }
    if (this.view === "search" && !this.file) {
      if (this.searchKey(e, cx)) {
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }
    const rows = this.rows();
    const cur = rows.find((r) => r.rel === this.cursor);
    const handled = this.typing ? this.keyTyping(e.key, rows, cx) : this.file ? this.keyPreview(e.key) : this.keyTreeAction(e, rows, cur, cx);
    if (!handled) return;
    cx.stop_propagation();
    cx.notify();
  },
};
