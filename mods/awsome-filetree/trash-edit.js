// Move to Trash, the inline name editor, and the requests the menu and the keys make for them (docs/REQUIREMENTS.md §4.3c).
// Mixed into FileTree.prototype (see main.js); `this` is the tree.
import { InputState } from "gpui-base";
import { readTextFile, writeTextFile, appHome, shared, notify, exec, window, openOverlay } from "herdr";
import { CONFIRM, confirmHeight } from "./confirm.js"; // shared awsome-* confirmation (identical copies in each mod)
import { commitEdit } from "./editcommit.js";
import { trashPlan, MESSAGES, validateName } from "./fileops.js";
import { platformOf } from "./platform.js";
import { dirOf, baseOf, join } from "./util.js";
import { trashAsk, trashBlock } from "./menu-entries.js";
import { NAME } from "./look.js";

export const trashEditMethods = {
  // ── Move to Trash, and the requests from the menu and the keys (docs/REQUIREMENTS.md §4.3c) ──
  // The menu (a popup) and the keys ask this tree for work through shared state; render hands it here.
  handOff(op, cx) {
    if (op.kind === "trash") this.trashRequest(op.paths, cx);
    else if (op.kind === "trashNow") this.trashRun(op.paths, cx, op.forget);
    else this.startEdit(op.kind, op.rel, cx);
  },

  // Errors here would otherwise vanish (a rejected promise nobody awaits), so they are shown.
  async startEdit(kind, rel, cx) {
    try {
      await this.startEditNow(kind, rel, cx);
    } catch (e) {
      notify({ title: "Could not start the edit", body: String(e?.message ?? e), level: "error" });
    }
  },

  async startEditNow(kind, rel, cx) {
    if (!this.root || this.hits) return;
    // A menu request is picked up inside render, where InputState.new() is refused: wait for it to return.
    await null;
    if (this.edit) {
      if (this.edit.busy) return;
      this.cancelEdit(cx);
    }
    if (kind === "rename" && rel === "") return;
    const folder = kind === "rename" ? dirOf(rel) : rel;
    const value = kind === "rename" ? baseOf(rel) : "";
    if (kind !== "rename" && folder !== "" && !this.folders.has(folder)) {
      await new Promise((done) => this.open([folder], cx, done));
    }
    const input = InputState.new({ value });
    this.edit = { kind, folder, orig: kind === "rename" ? rel : "", input, error: null, warning: null, touched: false, busy: false, focused: false };
    input.on("change", (_e, cx2) => this.onEditChange(cx2));
    input.on("submit", (_e, cx2) => {
      commitEdit(this, cx2);
    });
    input.on("blur", (_e, cx2) => this.onEditBlur(input, cx2));
    cx.notify();
    // Focus and selection are an event's work, not render's. The short wait lets the row be drawn first.
    cx.timer.after(60, (cx2) => {
      const e = this.edit;
      if (!e || e.input !== input) return;
      e.focused = true;
      input.focus();
      if (e.kind === "rename") {
        const value = input.value(),
          isDir = Boolean(this.entries.get(e.folder)?.find((x) => x.name === baseOf(e.orig))?.dir);
        const dot = value.lastIndexOf(".");
        input.set_selected_range({ start: 0, end: dot > 0 && !isDir ? dot : value.length });
      }
      cx2.notify();
    });
  },

  onEditChange(cx) {
    const e = this.edit;
    if (!e) return;
    e.touched = true;
    const own = e.kind === "rename" ? baseOf(e.orig) : null;
    const taken = (this.entries.get(e.folder) ?? []).map((x) => x.name).filter((n) => n !== own);
    const v = validateName(e.input.value(), { platform: platformOf(this), taken });
    e.error = v.error;
    e.warning = v.warning;
    cx.notify();
  },

  onEditBlur(input, cx) {
    const e = this.edit;
    if (!e || e.input !== input || e.busy || !e.focused) return;
    const name = input.value();
    if (!name.trim() || (e.kind === "rename" && name === baseOf(e.orig))) {
      this.cancelEdit(cx);
      return;
    }
    commitEdit(this, cx).then(() => {
      if (this.edit?.input === input && this.edit.error) this.cancelEdit(cx);
    });
  },

  cancelEdit(cx) {
    this.edit = null;
    this.handle.focus();
    cx.notify();
  },

  // Move to Trash for these rows (paths relative to the root). Asks first while confirm.delete is on.
  trashRequest(rels, cx) {
    if (!rels.length || !this.root) return;
    const why = trashBlock(!this.on);
    if (why) {
      notify({ title: why, level: "warning", timeout: 3000 });
      return;
    }
    if (!this.confirmDelete) {
      cx.spawn((cx) => this.trashRun(rels, cx));
      return;
    }
    openOverlay({
      mod: NAME,
      kind: "dialog",
      frame: "none",
      width: CONFIRM.width,
      height: confirmHeight(trashAsk(rels)),
      props: { trash: { root: this.root, rels } },
    });
  },

  // Runs the trash command for each row in turn. The first failure stops the rest, and nothing falls
  // back to rm (fileops.js). Then the tree follows: the cursor moves to the next row, a closed preview.
  async trashRun(rels, cx, forget = false) {
    const ctx = this.ctx,
      platform = window()?.platform,
      done = [];
    // The rows leave the tree now and the Trash catches up behind them; what does not go is put back.
    const gone = (rel) => rels.some((d) => rel === d || rel.startsWith(d + "/"));
    const rows = this.rows(),
      at = rows.findIndex((x) => gone(x.rel));
    const next = at < 0 ? "" : ((rows.slice(at).find((x) => !gone(x.rel)) ?? rows[at - 1])?.rel ?? "");
    const taken = rels.map((rel) => {
      const folder = dirOf(rel),
        name = baseOf(rel);
      return { rel, h: this.hold({ kind: "del", folder, name }), entry: this.dropEntry(folder, name), folder, name };
    });
    const closed = [...this.folders].filter(gone);
    for (const f of closed) {
      this.folders.delete(f);
      this.entries.delete(f);
    }
    this.pruneSelection();
    if (this.query) this.search(this.query, cx);
    else if (at >= 0) {
      this.cursor = next;
      this.anchor = next;
    }
    cx.notify();
    for (const rel of rels) {
      const plan = trashPlan(platform, join(ctx.root, rel));
      let r;
      try {
        r = await exec(plan.program, plan.args, { on: ctx.on, timeout: 20000 });
      } catch (e) {
        r = { code: 1, stdout: "", stderr: String(e?.message ?? e) };
      }
      if (r.code !== 0) {
        notify({ title: MESSAGES.trashFailed(baseOf(rel)), body: r.stderr || r.stdout, level: "error" });
        break;
      }
      done.push(rel);
    }
    // Put back what did not go (the first failure stops the rest), and let the disk have the last word.
    for (const t of taken) {
      this.release(t.h);
      if (!done.includes(t.rel) && t.entry && this.current(ctx)) this.putEntry(t.folder, t.entry);
    }
    if (done.length)
      notify({ title: done.length === 1 ? MESSAGES.trashDone(baseOf(done[0])) : `Moved ${done.length} items to the Trash`, level: "info", timeout: 2000 });
    if (done.length && this.current(ctx)) {
      const wentGone = (rel) => done.some((d) => rel === d || rel.startsWith(d + "/"));
      if (this.file && wentGone(this.file)) this.closePreview();
      const slot = shared("awsome-viewer.slot")?.file?.path;
      if (
        slot &&
        done.some((d) => {
          const p = join(ctx.root, d);
          return slot === p || slot.startsWith(p + "/");
        })
      )
        this.hideSlot();
    }
    if (this.current(ctx)) {
      this.index = null;
      this.refresh(cx, rels.map(dirOf));
    }
    if (forget) await this.forgetTrash();
    cx.notify();
  },

  // "Don't ask again": confirm.delete becomes false in this mod's mod.json, written the way awsome-config
  // writes it. The snapshot `raw` makes the write refuse a file that changed since it was read.
  async forgetTrash() {
    this.confirmDelete = false;
    const path = `${appHome()}/mods/${NAME}/mod.json`;
    try {
      const raw = await readTextFile(path),
        json = JSON.parse(raw ?? "{}");
      json.settings = { ...json.settings, confirm: { ...json.settings?.confirm, delete: false } };
      await writeTextFile(path, `${JSON.stringify(json, null, 2)}\n`, raw);
    } catch (e) {
      notify({ title: "Could not save the setting", body: String(e?.message ?? e), level: "error" });
    }
  },
};
