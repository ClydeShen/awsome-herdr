// The Files tree's preview and opening: the preview column of the layout, the preview inside the panel, the viewer tabs, the menus and the press on a row.
// Mixed into FileTree.prototype (see main.js); `this` is the tree.
import { EditorState } from "gpui-base";
import { spaces, panes, layout, run, readTextFile, exec, shared, setShared, theme, settings, window, notify, openOverlay } from "herdr";
import { menuWidth, menuHeight } from "./menu.js"; // shared awsome-* menu (identical copies in each mod)
import { join, relTo, words } from "./util.js";
import { menuEntries, openExternal } from "./menu-entries.js";
import { NAME } from "./look.js";

// A request to the viewer mod, which owns the tabs and the preview column (docs/REQUIREMENTS.md 4.0).
// This mod writes only its own entry of the request table.
const askViewer = (kind, args) => setShared("awsome-viewer.requests", { ...shared("awsome-viewer.requests"), [NAME]: { kind, ...args, n: Date.now() } });

const LANG = {
  ts: "js",
  tsx: "js",
  mts: "js",
  cts: "js",
  jsx: "js",
  mjs: "js",
  cjs: "js",
  toml: "yaml",
  yml: "yaml",
  jsonc: "json",
  svelte: "html",
  vue: "html",
  htm: "html",
  sh: "bash",
  zsh: "bash",
};

export const previewMethods = {
  // ── preview and opening ──────────────────────────────────────────────────────────────
  closePreview() {
    this.code?.release();
    this.code = null;
    this.md = null;
    this.file = null;
    this.fileError = null;
  },

  // inRender: called while drawing (a request from another mod), where notify is refused.
  show(rel, cx, inRender = false) {
    this.closePreview();
    this.file = rel;
    const ctx = this.ctx;
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(join(ctx.root, rel), { on: ctx.on });
        if (this.file !== rel || !this.current(ctx)) return;
        if (text === null) {
          this.fileError = "This file is no longer available";
          return;
        }
        if (text.includes("\0")) {
          this.fileError = "Binary file · no text preview";
          return;
        }
        const value = text.length > 400000 ? text.slice(0, 400000) + "\n… (file truncated)" : text;
        const ext = rel.includes(".") ? rel.split(".").pop().toLowerCase() : "txt";
        if (ext === "md" || ext === "markdown" || ext === "mdx") {
          this.md = value;
          return;
        }
        const t = theme();
        this.code = EditorState.new({
          language: LANG[ext] ?? ext,
          readonly: true,
          value,
          font_family: settings().font_family,
          font_size: 12,
          syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 },
        });
      } catch {
        if (this.file === rel && this.current(ctx)) this.fileError = "Cannot preview this file (binary, too large, or unreadable)";
      } finally {
        cx.notify();
      }
    });
    if (!inRender) cx.notify();
  },

  // ── the preview column of the layout (docs/REQUIREMENTS.md section 4.4a) ─────────────────
  // The layout's `preview` node, or null in a layout that has none (Herdr's own layouts).
  slotNode() {
    const find = (n) => (n?.id === "preview" ? n : (n?.children ?? []).map(find).find(Boolean));
    return find(layout()) ?? null;
  },
  slotShown() {
    const n = this.slotNode();
    return Boolean(n) && !n.hidden;
  },
  showSlot() {
    run("layout.show", { id: "preview" });
  },
  hideSlot() {
    if (this.slotShown()) run("layout.hide", { id: "preview" });
  },
  cancelWait() {
    this.waiting = null;
  },

  // Single click, or Space (`explicit`): the file in the preview column. Showing a hidden column
  // moves the layout, so a click waits previewDelay for a second click first (a double-click then
  // opens a tab and the layout changes once); with the column already shown it swaps at once.
  // A layout without the column, or no viewer mod, previews inside this panel instead.
  // `aim` ({ line, range }, from the Search view) asks the viewer to put the caret there; none for the tree.
  previewSlot(rel, cx, explicit = false, aim = {}) {
    this.cancelWait();
    if (this.openPreview === "off" && !explicit) return;
    if (!this.slotNode()) {
      this.show(rel, cx);
      return;
    }
    const space = spaces().find((x) => x.active).id;
    const file = { path: join(this.root, rel), root: this.root, on: this.on ?? null };
    const put = () => {
      askViewer("preview", { space, file, ...aim });
      this.showSlot();
    };
    if (explicit || !this.previewDelay || this.slotShown()) {
      put();
      return;
    }
    this.waiting = rel;
    cx.timer.after(this.previewDelay, (cx) => {
      if (this.waiting !== rel) return;
      this.waiting = null;
      put();
      cx.notify();
    });
  },

  // Double-click and Enter: open.double in mod.json. "preview" shows it here; "" the default
  // app; anything else is a command with {path} and {dir}, run without a shell.
  openFile(rel, cx) {
    const how = String(this.openWith).trim(),
      abs = join(this.root, rel);
    if (how === "awsome-viewer") {
      this.openViewer(rel, true, cx);
      return;
    }
    if (how === "preview" || this.on) {
      this.show(rel, cx);
      return;
    }
    cx.spawn(async (cx) => {
      try {
        if (!how) await openExternal(abs);
        else {
          const argv = words(how),
            dir = abs.replace(/[\\/][^\\/]*$/, "");
          const filled = argv.map((w) => w.replace(/\{(path|dir)\}/g, (_, k) => (k === "path" ? abs : dir)));
          const r = await exec(filled[0], [...filled.slice(1), ...(argv.some((w) => w.includes("{path}")) ? [] : [abs])], { cwd: dir, timeout: 30000 });
          if (r.code !== 0) throw new Error(r.stderr.trim() || `${filled[0]} exited ${r.code}`);
        }
      } catch (e) {
        notify({ title: "Could not open the file", body: String(e?.message ?? e), level: "error", timeout: 4000 });
        this.show(rel, cx);
      }
      cx.notify();
    });
  },

  // open.double "awsome-viewer": shows a file in a Awsome Viewer viewer tab instead of in
  // this panel. It follows Awsome Viewer' own click rules (actions/open.js): a file already open
  // goes to its tab; otherwise the space's one shared preview tab is reused, or made; keep=true
  // (a double-click) turns that tab into one you keep, so the next click starts a new shared tab.
  // `aim` ({ line, range }) jumps the viewer's caret to a line: one request per mod, so a line goes as "show"
  // (keep is then not sent; a double-click on an open preview tab keeps it only when no line is given).
  openViewer(rel, keep, cx, aim = {}) {
    if (!this.hasAwsomeViewer) {
      this.show(rel, cx);
      return;
    }
    const space = spaces().find((s) => s.active)?.id;
    if (!space) return;
    const VIEWERS = "awsome-viewer.viewers";
    const file = { path: join(this.root, rel), root: this.root, on: this.on ?? null };
    const name = file.path.split(/[\\/]/).pop();
    const entries = () => shared(VIEWERS) ?? {};
    const where = new Map(spaces().flatMap((s) => (s.tabs ?? []).map((t) => [t.id, s.id])));
    const tabLive = (tab) => panes().some((p) => p.tab === tab && p.mod === "awsome-viewer");
    // A tab asked for a moment ago registers itself only once its copy starts: until then this
    // tree's own note of it counts as an entry, so a second click does not open a second tab.
    this.askedTabs = (this.askedTabs ?? []).filter((a) => Date.now() - a.at < 1500 && !entries()[a.id]);
    const asked = this.askedTabs.map((a) => [a.id, { space: a.space, file: a.file, preview: a.preview, tab: null, at: a.at }]);
    const live = [...Object.entries(entries()), ...asked].filter(
      ([, e]) => e.space === space && (e.tab ? tabLive(e.tab) : Date.now() - (e.at ?? 0) < 1500) && !(e.tab && (where.get(e.tab) ?? e.space) !== e.space),
    );
    const open = live.find(([, e]) => e.file?.path === file.path);
    if (open) {
      if (aim.line) askViewer("show", { viewer: open[0], file, ...aim });
      else if (keep) askViewer("keep", { viewer: open[0] });
      if (open[1].tab) run("tab.select", { id: open[1].tab });
    } else {
      const reuse = keep ? null : live.find(([, e]) => e.preview);
      if (reuse) {
        askViewer("show", { viewer: reuse[0], file, ...aim });
        if (reuse[1].tab) {
          run("tab.rename", { id: reuse[1].tab, name });
          run("tab.select", { id: reuse[1].tab });
        }
      } else {
        // The new tab registers its own entry from these props (views/viewer.js, main.js initViewer).
        const id = `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
        const others = panes()
          .filter((p) => p.mod === "awsome-viewer")
          .map((p) => p.tab);
        const at = Date.now();
        this.askedTabs.push({ id, space, file, preview: !keep, at });
        const goto = aim.line ? { goto: { n: Date.now(), path: file.path, line: aim.line, range: aim.range ?? null } } : {};
        run("tab.new", { space, name, mod: "awsome-viewer", props: { mode: "viewer", viewer: id, space, file, preview: !keep, others, at, ...goto } });
      }
    }
    // The tab takes the file over: the preview column showing it closes, so it isn't on screen twice.
    if (keep && shared("awsome-viewer.slot")?.file?.path === file.path) this.hideSlot();
    cx.notify();
  },

  openMenu(rel, dir) {
    const abs = join(this.root, rel);
    let status = null;
    if (!dir && this.git?.top) status = this.git.status.get(rel) ?? (this.underUntracked(rel) ? "A" : null);
    const gitPath = status && this.git?.top ? relTo(this.git.top, abs) : null;
    const m = {
      root: this.root,
      rel,
      abs,
      dir,
      local: !this.on,
      tab: this.openWith === "awsome-viewer",
      diff: Boolean(this.hasAwsomeChanges && gitPath),
      gitTop: this.git?.top ?? null,
      gitPath,
      on: this.on ?? null,
    };
    const entries = menuEntries(m, null);
    openOverlay({ mod: NAME, kind: "popup", frame: "none", width: menuWidth(entries), height: menuHeight(entries), props: { menu: m } });
  },

  // The menu for blank space below the rows: New file and New folder in the root.
  openBlankMenu() {
    const m = { root: this.root, blank: true, local: !this.on };
    const entries = menuEntries(m, null);
    openOverlay({ mod: NAME, kind: "popup", frame: "none", width: menuWidth(entries), height: menuHeight(entries), props: { menu: m } });
  },

  // The menu for the selected rows. `copyOnly` is the selection bar's Copy path menu.
  openManyMenu(copyOnly = false) {
    const m = { root: this.root, paths: this.paths(), copyOnly, local: !this.on };
    const entries = menuEntries(m, null);
    openOverlay({ mod: NAME, kind: "popup", frame: "none", width: menuWidth(entries), height: menuHeight(entries), props: { menu: m } });
  },

  // A virtual list's rows can't hold handlers, so the list reports the row and
  // a second press on the same row within 450 ms is the double-click.
  press(rel, cx) {
    // The click that ends a drag (drag-move.js) is not a click.
    if (Date.now() < this.quietUntil) {
      this.lastDown = null;
      return;
    }
    const rows = this.rows(),
      r = rows.find((x) => x.rel === rel);
    if (!r || r.edit) return; // the name row being typed in is not an item
    // The list reports no modifiers, so the mouse-down above it noted them (see render).
    const { mods: m, count } = this.lastDown;
    this.lastDown = null;
    this.cancelWait();
    this.handle.focus();
    // Ctrl (Cmd on macOS) and Shift only change the selection: nothing opens, nothing expands.
    if (m.shift) {
      this.extendSelection(rel, rows);
      cx.notify();
      return;
    }
    if (window()?.platform === "macos" ? m.platform : m.control) {
      this.toggleSelect(rel);
      cx.notify();
      return;
    }
    const now = Date.now(),
      double = count >= 2 || (this.lastPress?.rel === rel && now - this.lastPress.at < 450);
    this.lastPress = double ? null : { rel, at: now };
    this.cursor = rel;
    this.anchor = rel;
    if (r.e.dir) {
      if (this.hits) this.jump(cx);
      else if (!double) this.toggle(rel, cx);
    } else if (this.openWith === "awsome-viewer") {
      if (double) this.openViewer(rel, true, cx);
      else this.previewSlot(rel, cx);
    } else if (double) this.openFile(rel, cx);
    cx.notify();
  },
};
