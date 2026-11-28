// Drag to move in the Files tree (docs/REQUIREMENTS.md §4.4, "拖拽移动的完整规格"). Mixed into FileTree.prototype
// (main.js); `this` is the tree. The rows of a virtual list take no handlers, so every drag handler sits on the
// list container and works out the row under the pointer from the position (rowAt). Rules: drag-rules.js.
import { exec, notify, settings } from "herdr";
import { div, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { movePlan } from "./fileops.js";
import { baseOf, dirOf, join } from "./util.js";
import { platformOf } from "./platform.js";
import { START_PX, EXPAND_MS, CHIP_OFFSET, CLICK_QUIET_MS, rowAt, dropTarget, hoverFolder, topItems, canDrop, destOf, chipLabel } from "./drag-rules.js";

const zoom = () => settings().zoom ?? 1;
const inside = (box, p) => Boolean(box) && p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height;
const firstLine = (r) =>
  (r.stderr || r.stdout || "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean)
    ?.slice(0, 60);

// Runs the steps of a plan in order; stops at the first one that fails.
async function runPlan(tree, plans) {
  let r = { code: 0, stdout: "", stderr: "" };
  for (const plan of plans) {
    try {
      r = await exec(plan.program, plan.args, { on: tree.on, timeout: 20000 });
    } catch (e) {
      r = { code: 1, stdout: "", stderr: String(e?.message ?? e) };
    }
    if (r.code !== 0) break;
  }
  return r;
}

export const dragMethods = {
  // Press on a row: remember what a drag would take. Nothing is read from disk until the drop.
  dragDown(e, row) {
    this.dropDragState();
    if (!this.root || this.on || this.edit || this.view === "search" || this.file || !e.local_position) return;
    const z = zoom();
    const at = rowAt(e.local_position.y / z, this.scroll.offset().y, row, this.lastRows.length);
    const hit = at >= 0 ? this.lastRows[at] : null;
    if (!hit || hit.edit) return;
    const items = topItems(this.sel.has(hit.rel) ? [...this.sel] : [hit.rel]);
    this.drag = { items, start: { x: e.position.x / z, y: e.position.y / z }, active: false, local: null, target: null, ok: false, hover: null, timer: null };
  },

  // Moves while the left button is down. Under START_PX it is still a press; past it, the drag is on.
  dragMove(e, cx, row) {
    const d = this.drag;
    if (!d || !e.local_position) return;
    if (e.pressed_button !== "left") {
      if (d.active) this.cancelDrag(cx);
      else this.dropDragState();
      return;
    }
    this.listBox = e.bounds ?? this.listBox;
    const z = zoom();
    const at = { x: e.position.x / z, y: e.position.y / z };
    d.local = { x: e.local_position.x / z, y: e.local_position.y / z };
    if (!d.active) {
      if (Math.hypot(at.x - d.start.x, at.y - d.start.y) < START_PX) return;
      d.active = true;
      this.handle.focus();
    }
    const idx = rowAt(d.local.y, this.scroll.offset().y, row, this.lastRows.length);
    const under = idx >= 0 ? this.lastRows[idx] : null;
    d.target = dropTarget(under);
    d.ok = canDrop(d.items, d.target);
    // A collapsed folder under the pointer opens after EXPAND_MS; moving to another row restarts the wait.
    const hover = hoverFolder(under);
    if (hover !== d.hover) {
      d.timer?.cancel();
      d.timer = null;
      d.hover = hover;
      if (hover) d.timer = cx.timer.after(EXPAND_MS, (cx) => this.dragExpand(d, hover, cx));
    }
    cx.notify();
  },

  // The timer's callback: still the same drag, still on that folder, so open it.
  dragExpand(d, rel, cx) {
    if (this.drag !== d || !d.active || d.hover !== rel) return;
    d.timer = null;
    if (!this.folders.has(rel)) this.open([rel], cx);
    cx.notify();
  },

  // The pointer left the list. The drag goes on while the button is held, but nothing is targeted.
  dragLeave(cx) {
    const d = this.drag;
    if (!d?.active) return;
    d.target = null;
    d.ok = false;
    d.local = null;
    d.hover = null;
    d.timer?.cancel();
    d.timer = null;
    cx.notify();
  },

  // Released over the list: drop when it is a drag that may land, else end it.
  dragUp(cx) {
    const d = this.drag;
    if (!d) return;
    if (d.active && d.ok) this.dragDrop(cx, d.items, d.target);
    if (d.active) this.quietUntil = Date.now() + CLICK_QUIET_MS;
    this.dropDragState();
    cx.notify();
  },

  // Released anywhere in the window: a release outside the list cancels (the list handles its own).
  dragWindowUp(e, cx) {
    const d = this.drag;
    if (!d || e.button !== "left" || inside(this.listBox, e.position)) return;
    this.cancelDrag(cx);
  },

  // Esc, or a release outside the list.
  cancelDrag(cx) {
    if (this.drag?.active) this.quietUntil = Date.now() + CLICK_QUIET_MS;
    this.dropDragState();
    cx.notify();
  },

  // Forgets the drag without a notify: this also runs from reset(), which render calls.
  dropDragState() {
    const d = this.drag;
    this.drag = null;
    d?.timer?.cancel();
  },

  // The list's pointer cursor and the not-allowed cursor are both the container's, so the rows follow it.
  dragBlocked() {
    const d = this.drag;
    return Boolean(d?.active && d.local && !d.ok);
  },

  // The folder row that is the drop target gets the outline (the root is the whole list, see dragOverlays).
  isDragTarget(rel) {
    const d = this.drag;
    return Boolean(d?.active && d.ok && d.local && d.target === rel && rel !== "");
  },

  // The root outline and the chip that follows the pointer (both absolute in the list container).
  dragOverlays(t, R, icon) {
    const d = this.drag;
    if (!d?.active || !d.local) return [];
    const out = [];
    if (d.ok && d.target === "") out.push(div().absolute().top(4).left(4).right(4).bottom(4).rounded(R).border_1().border_color(t.accent));
    const first = d.items[0],
      dir = Boolean(this.lastRows.find((r) => r.rel === first)?.e?.dir);
    out.push(
      h_flex()
        .id("ft-drag-chip")
        .absolute()
        .left(d.local.x + CHIP_OFFSET)
        .top(d.local.y + CHIP_OFFSET)
        .h(22)
        .px(8)
        .gap(6)
        .items_center()
        .rounded(R)
        .border_1()
        .border_color(t.accent)
        .bg(t.raised)
        .text_color(t.foreground)
        .text_size(12)
        .opacity(0.95)
        .whitespace_nowrap()
        .when(d.items.length === 1, (el) => el.child(image(icon(first, dir)).size(16).flex_none()))
        .child(div().child(chipLabel(d.items))),
    );
    return out;
  },

  // The drop: each item moves in turn. An item whose name is already in the target is skipped with a
  // message (never replaced); a failure stops the rest. One undo entry covers the whole drag.
  dragDrop(cx, items, target) {
    cx.spawn(async (cx) => {
      try {
        await this.moveNow(cx, items, target);
      } catch (e) {
        notify({ title: "Could not move the items", body: String(e?.message ?? e), level: "error" });
      }
      cx.notify();
    });
  },

  async moveNow(cx, items, target) {
    const ctx = this.ctx,
      platform = platformOf(this),
      moved = [];
    const targetName = target ? baseOf(target) : baseOf(this.root);
    if (target && !this.entries.has(target)) await this.loadFolder(target, ctx);
    if (!this.current(ctx)) return;
    const names = new Set((this.entries.get(target) ?? []).map((e) => e.name));
    for (const rel of items) {
      const name = baseOf(rel),
        dest = destOf(rel, target);
      if (names.has(name)) {
        notify({ title: `“${name}” is already in “${targetName}”`, level: "warning", timeout: 3000 });
        continue;
      }
      const r = await runPlan(this, movePlan(platform, join(this.root, rel), join(this.root, dest)));
      if (r.code !== 0) {
        notify({ title: `Could not move “${name}”`, body: firstLine(r) || "", level: "error" });
        break;
      }
      moved.push({ from: rel, to: dest });
    }
    if (!moved.length) return;
    if (this.current(ctx)) {
      this.undo.push({ kind: "move", items: moved.map((m) => ({ from: join(this.root, m.from), to: join(this.root, m.to) })) });
      if (this.undo.length > 20) this.undo.shift();
      for (const m of moved) this.remapFolders(m.from, m.to);
      this.index = null;
      this.refresh(cx, [...new Set([...moved.map((m) => dirOf(m.from)), target])]);
      const first = moved[0].to;
      this.cursor = first;
      this.anchor = first;
      this.sel = new Set(moved.map((m) => m.to));
      this.scrollTo = first;
    }
    cx.notify();
  },

  // Undo of a move: each item goes back. An item whose old place is taken again is skipped with a message.
  async moveBack(cx, items) {
    const ctx = this.ctx,
      platform = platformOf(this),
      back = [];
    const rel = (abs) => abs.slice(this.root.length).replace(/^[\\/]+/, "");
    for (const it of items) {
      const from = rel(it.from),
        name = baseOf(from),
        home = dirOf(from);
      const r = await runPlan(this, movePlan(platform, it.to, it.from));
      if (r.code !== 0) {
        const taken = (this.entries.get(home) ?? []).some((e) => e.name === name);
        const folder = home ? baseOf(home) : baseOf(this.root);
        notify(
          taken
            ? { title: `“${name}” is already in “${folder}”`, level: "warning", timeout: 3000 }
            : { title: `Could not move “${name}” back`, body: firstLine(r) || "", level: "error" },
        );
        continue;
      }
      back.push({ from: rel(it.to), to: from });
    }
    if (!back.length || !this.current(ctx)) return;
    for (const m of back) this.remapFolders(m.from, m.to);
    this.index = null;
    this.refresh(cx, [...new Set(back.flatMap((m) => [dirOf(m.from), dirOf(m.to)]))]);
    const first = back[0].to;
    this.cursor = first;
    this.anchor = first;
    this.sel = new Set(back.map((m) => m.to));
    this.scrollTo = first;
  },

  // A moved folder keeps its open state: its own key and the keys under it move to the new name.
  remapFolders(from, to) {
    // oxlint-disable-next-line unicorn/no-useless-spread -- the loop adds the new keys to this.folders; a live iterator would visit them
    for (const f of [...this.folders]) {
      if (f !== from && !f.startsWith(from + "/")) continue;
      const g = to + f.slice(from.length);
      this.folders.delete(f);
      this.folders.add(g);
      if (this.entries.has(f)) {
        this.entries.set(g, this.entries.get(f));
        this.entries.delete(f);
      }
    }
  },
};
