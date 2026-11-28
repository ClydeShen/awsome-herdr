// The Files tree's keyboard: the cursor, folder navigation (up, into, follow) and the key commands from keys.json.
// Mixed into FileTree.prototype (see main.js); `this` is the tree.
import { window } from "herdr";
import { undoLast } from "./editundo.js";
import { dirOf, join } from "./util.js";
import { copy, sendToAgent, askSend, openExternal } from "./menu-entries.js";
import { VIEWS } from "./look.js";

export const keyMethods = {
  // ── keyboard ─────────────────────────────────────────────────────────────────────────
  move(rows, delta) {
    if (!rows.length) return;
    const at = rows.findIndex((r) => r.rel === this.cursor);
    const next = Math.max(0, Math.min(rows.length - 1, at < 0 ? (delta > 0 ? 0 : rows.length - 1) : at + delta));
    this.cursor = rows[next].rel;
    this.scroll.scroll_to_item(next);
  },

  // The root moves up one folder, or into one of its folders. Both stop following the focused pane.
  goUp() {
    if (!this.root) return;
    const norm = this.root.split(String.fromCharCode(92)).join("/").replace(/[/]+$/, ""); // both separators, no trailing one
    const at = norm.lastIndexOf("/");
    if (at < 0) return; // already at a drive or filesystem root
    let up = norm.slice(0, at);
    if (!up) up = "/";
    else if (/^[A-Za-z]:$/.test(up)) up += "/"; // "C:" alone means the drive's current folder
    this.follow = false;
    this.pinned = up;
    this.pinnedOn = this.on;
    this.cursor = norm.slice(at + 1);
    this.scrollTo = this.cursor; // select the folder we just left, like Explorer
  },
  enterFolder(rel, cx) {
    if (!this.root || !rel) return;
    if (this.query) this.clearSearch(cx);
    this.follow = false;
    this.pinned = join(this.root, rel);
    this.pinnedOn = this.on;
    this.cursor = "";
  },

  // Back to following the focused pane: the way back from goUp / enterFolder / Open as root.
  followPane() {
    this.follow = true;
    this.pinned = null;
  },

  // Key commands bound in keys.json's "mod:awsome-filetree" section (defaults in mod.schema.json).
  command(name, cx) {
    const c = String(name ?? "").replace(/^awsome-filetree[.:]/, "");
    if (this.edit && ["rename", "trash", "undo"].includes(c)) return;
    // The keys that act on the tree's cursor row do nothing while the Search view shows.
    if (this.view === "search" && ["rename", "trash", "undo", "into", "menu"].includes(c)) return;
    if (c === "up") this.goUp();
    else if (c === "follow") this.followPane();
    else if (c === "menu") {
      // Shift+F10, as in Windows and VS Code: the menu of the row under the keyboard cursor.
      const cur = this.rows().find((r) => r.rel === this.cursor);
      if (this.sel.size > 1) this.openManyMenu();
      else if (cur) this.openMenu(cur.rel, Boolean(cur.e?.dir));
    } else if (c === "into") {
      const cur = this.rows().find((r) => r.rel === this.cursor);
      if (cur?.e?.dir) this.enterFolder(cur.rel, cx);
    } else if (c === "rename") {
      if (this.cursor) this.startEdit("rename", this.cursor, cx);
    }
    // Ignored while typing in the filter box (Delete there edits the text).
    else if (c === "trash") {
      if (!this.typing) this.trashRequest(this.sel.size > 1 ? this.paths() : [this.cursor].filter(Boolean), cx);
    } else if (c === "undo") undoLast(this, cx);
    else return;
    cx.notify();
  },

  key(e, cx) {
    // While a drag is on, Esc cancels it and the other keys wait (docs/REQUIREMENTS.md §4.4).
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
    // The Search view has its own keys; one it does not take goes on (to its input when that has focus).
    if (this.view === "search" && !this.file) {
      if (this.searchKey(e, cx)) {
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }
    const k = e.key,
      rows = this.rows(),
      cur = rows.find((r) => r.rel === this.cursor);
    if (this.typing) {
      if (k === "escape") {
        if (this.query) this.clearSearch(cx);
        else this.handle.focus();
      } else if (k === "down" || k === "up") this.move(rows, k === "down" ? 1 : -1);
      else return;
      cx.stop_propagation();
      cx.notify();
      return;
    }
    if (this.file) {
      if (k === "escape" || k === "left" || k === "h") this.closePreview();
      else if (k === "o" && !this.on) openExternal(join(this.root, this.file)).catch(() => {});
      else return;
      cx.stop_propagation();
      cx.notify();
      return;
    }
    // Up a folder and into a folder come as commands from keys.json (see command()), so they can be rebound.
    const shift = e.modifiers?.shift,
      add = window()?.platform === "macos" ? e.modifiers?.platform : e.modifiers?.control;
    // Moving the cursor: plain selects that row; with Shift the range from the anchor follows it.
    const nav = (delta) => {
      const from = this.anchor || this.cursor;
      this.move(rows, delta);
      if (shift) {
        this.anchor = from;
        this.extendSelection(this.cursor, rows);
      } else this.anchor = this.cursor;
    };
    const many = this.sel.size > 1;
    if (k === "up" || k === "k") nav(-1);
    else if (k === "down" || k === "j") nav(1);
    else if (k === "pageup") nav(-10);
    else if (k === "pagedown") nav(10);
    else if (k === "home") nav(-rows.length);
    else if (k === "end") nav(rows.length);
    else if (k === "space" && add && cur) this.toggleSelect(cur.rel);
    else if (k === "/") {
      this.input.focus();
    } else if (k === ".") {
      this.showHidden = !this.showHidden;
      this.savePrefs();
    } else if (k === "escape") {
      this.cancelWait();
      if (this.query) this.clearSearch(cx);
      else if (this.sel.size) this.clearSelection();
      else this.hideSlot();
    } else if (many && k === "y")
      copy(
        cx,
        shift
          ? this.paths()
              .map((p) => join(this.root, p))
              .join("\n")
          : this.paths().join("\n"),
      );
    else if (many && k === "a")
      askSend(
        cx,
        this.paths().map((p) => join(this.root, p)),
      );
    else if (many && (k === "enter" || k === "space" || k === "p" || k === "right" || k === "l" || k === "left" || k === "h")) return;
    else if (/^[1-9]$/.test(k) && VIEWS[Number(k) - 1]) this.setView(VIEWS[Number(k) - 1][0], cx);
    else if (!cur) return;
    else if ((k === "right" || k === "l") && cur.e.dir && !cur.open) this.toggle(cur.rel, cx);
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
    else return;
    cx.stop_propagation();
    cx.notify();
  },
};
