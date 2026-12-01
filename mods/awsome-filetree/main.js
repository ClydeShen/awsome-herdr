// filetree: an IDE-style file tree for any Herdr layout. A port of claude-code-filetree
// (MIT, Kurt Buhler): git status with line and file counts, a branch row, search across
// unopened folders, date or size column, keyboard navigation and previews. The Claude-hook
// layer (reads, writes and git actions shimmering in the tree) is gone: it worked for one agent
// only (docs/REQUIREMENTS.md §4.5b A5).
// Layout-neutral: colors come from theme(), corners and header height from the shown
// layout's pane frame, fonts from settings().
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, Editor, InputState, Input, Scrollbar, v_virtual_list, VirtualListScrollHandle, TextView } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, theme, settings, window, appHome, props, shared, nextCommand, checking } from "herdr";
import { followFileIcons } from "./file-icons.js";
import { keyFor } from "./menu.js"; // shared awsome-* menu (identical copies in each mod)
import { emptyGit } from "./gitread.js";
import { collator, dirOf, baseOf, join, ancestors, gitDecorOn, matchIds, hitPaths, rowDisplay } from "./util.js";
import { entryMethods } from "./entries.js";
import { dataMethods } from "./data.js";
import { PER_FOLDER, windows, buildIndex } from "./listing.js";
import { dragMethods } from "./drag-move.js";
import { searchMethods, SEARCH_DEFAULTS } from "./search-view.js";
import { loadSettings } from "./settings.js"; // identical copy of awsome-viewer's settings reader
import { NAME, UI, ic, ROW, MSG, PANEL as P, frameLook, VIEWS, iconOf, codeFont, SEARCH_KIT } from "./look.js";
import { copy, sendToAgent, openExternal } from "./menu-entries.js";
import { selectionMethods } from "./selection.js";
import { previewMethods } from "./preview.js";
import { trashEditMethods } from "./trash-edit.js";
import { keyMethods } from "./keys.js";
import { drawMethods } from "./draw.js";

const FIND_LIMIT = 200;

// ── where to look ──────────────────────────────────────────────────────────────────────
// The focused pane's folder; when the focused pane is a mod (this tree opened as a pane,
// say), the first terminal beside it.
function location() {
  const space = spaces().find((s) => s.active),
    f = focused();
  let pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  if (pane && !pane.terminal) pane = panes().find((p) => p.tab === pane.tab && p.terminal && p.cwd) ?? null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : (space?.machine ?? null);
  // Local patch: a tab with no terminal (a Awsome Viewer viewer tab, a diff tab) has no folder of
  // its own; focusing one must leave the tree where it was, not fall back to the home folder.
  const stay = !f || (f.pane !== null && !panes().some((p) => p.tab === f.tab && p.terminal));
  return { cwd: pane?.cwd || f?.cwd || space?.folder || null, on, stay };
}

class FileTree extends View {
  // The keyboard cursor. Setting it selects just that row, so every place that moves the cursor
  // (arrows, going up a folder, jumping to a hit) also leaves a one-row selection; the selection
  // code below (Ctrl / Shift / the bar) sets `sel` itself afterwards. docs/REQUIREMENTS.md 4.4a.
  get cursor() {
    return this._cursor ?? "";
  }
  set cursor(rel) {
    this._cursor = rel;
    this.sel = rel ? new Set([rel]) : new Set();
  }

  init(_props, cx) {
    this.menu = props()?.menu ?? null;
    this.ask = props()?.ask ?? null;
    this.trash = props()?.trash ?? null;
    this.gitDecor = false;
    if (this.menu || this.ask || this.trash) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      this.at = -1;
      return;
    }
    this.sel = new Set();
    this.anchor = "";
    this.lastDown = null;
    this.drag = null;
    this.lastRows = [];
    this.listBox = null;
    this.quietUntil = 0; // drag-move.js
    this.edit = null;
    this.undo = [];
    this.openPreview = "slot";
    this.previewDelay = 250;
    this.waiting = null;
    this.confirmDelete = true; // confirm.delete in mod.json; read below
    this.handle = cx.focus_handle();
    this.scroll = VirtualListScrollHandle.new();
    this.openWith = "awsome-viewer"; // open.double in mod.json; read below
    let prefs = {};
    try {
      prefs = JSON.parse(localStorage.getItem("prefs") ?? "{}");
    } catch {}
    this.showHidden = prefs.showHidden ?? true;
    this.detail = typeof prefs.detail === "boolean" ? prefs.detail : null;
    this.rowColumn = "time";
    this.lineDelta = true;
    this.recentMinutes = 10;
    this.detailMinWidth = 300;
    this.follow = true;
    this.pinned = null;
    this.view = VIEWS.some(([v]) => v === prefs.view) ? prefs.view : "tree";
    this.saved = new Map();
    this.sizes = new Map();
    this.sizing = new Set();
    this.visible = [];
    this.width = 320;
    this.query = "";
    this.hits = null;
    this.searchSeq = 0;
    this.seenPreview = shared(`${NAME}.preview`)?.n ?? 0;
    this.seenView = shared(`${NAME}.view`)?.n ?? 0;
    this.seenGoto = shared(`${NAME}.goto`)?.n ?? 0;
    this.seenOpen = shared(`${NAME}.open`)?.n ?? 0;
    this.seenOp = shared(`${NAME}.op`)?.n ?? 0;
    this.input = InputState.new({ placeholder: "Filter files" });
    this.input.on("change", (_e, cx) => this.search(this.input.value(), cx));
    this.input.on("submit", (_e, cx) => this.jump(cx));
    this.input.on("focus", (_e, cx) => {
      this.typing = true;
      cx.notify();
    });
    this.input.on("blur", (_e, cx) => {
      this.typing = false;
      cx.notify();
    });
    this.searchInit(prefs);
    this.reset(null, null, cx);
    // herdr-app check renders the view once, with the defaults: nothing is started (AGENTS.md
    // "init() runs for real during a check"), since a read still running then is left stranded.
    if (checking()) return;
    followFileIcons(this, cx);
    cx.spawn(async (cx) => {
      for (;;) this.command(await nextCommand(), cx);
    });
    cx.spawn(async (cx) => {
      await this.readSettings(cx);
      this.refreshGit(cx);
      this.syncSizeTimer(cx);
    });
    cx.timer.every(500, (cx) => this.pollIfDue(cx));
  }

  // The settings the view draws with, read at start. A broken mod.json keeps the defaults.
  async readSettings(cx) {
    const [ownRaw, viewerManifest, changesManifest, loaded] = await Promise.all([
      readTextFile(`${appHome()}/mods/${NAME}/mod.json`).catch(() => null),
      readTextFile(`${appHome()}/mods/awsome-viewer/mod.json`).catch(() => null),
      readTextFile(`${appHome()}/mods/awsome-changes/mod.json`).catch(() => null),
      loadSettings(NAME, { confirm: { delete: true }, limits: SEARCH_DEFAULTS }),
    ]);
    let modSettings = {};
    try {
      modSettings = JSON.parse(ownRaw)?.settings ?? {};
    } catch {}
    // The schema limits these (mod.schema.json), so they are taken as given.
    const { preview = "slot", previewDelay = 250, double = "awsome-viewer" } = modSettings.open ?? {};
    this.openWith = double;
    this.openPreview = preview;
    this.previewDelay = previewDelay;
    const rowCfg = modSettings.row ?? {};
    this.statusLetter = Boolean(rowCfg.statusLetter);
    // open.double "awsome-viewer" needs Awsome Viewer; without it, the preview here.
    this.hasAwsomeViewer = Boolean(viewerManifest);
    const changesInstalled = Boolean(changesManifest);
    this.hasAwsomeChanges = changesInstalled;
    this.gitDecor = gitDecorOn(rowCfg.git, changesInstalled);
    this.detail ??= Boolean(rowCfg.detail);
    this.rowColumn = ["time", "size", "none"].includes(rowCfg.column) ? rowCfg.column : "time";
    this.lineDelta = rowCfg.lineDelta !== false;
    this.recentMinutes = typeof rowCfg.recentMinutes === "number" && rowCfg.recentMinutes >= 0 ? rowCfg.recentMinutes : 10;
    this.detailMinWidth = typeof rowCfg.detailMinWidth === "number" && rowCfg.detailMinWidth >= 100 ? rowCfg.detailMinWidth : 300;
    this.confirmDelete = loaded.settings.confirm.delete;
    this.limits = loaded.settings.limits;
    cx.notify();
  }

  // Herdr calls this when the copy closes. The root watch ends now, and its loop starts no other.
  close(_cx) {
    this.closed = true;
    this.watchPending?.cancel();
    this.watchPending = null;
  }

  savePrefs() {
    try {
      localStorage.setItem("prefs", JSON.stringify({ showHidden: this.showHidden, detail: this.detail, view: this.view, ...this.searchPrefs() }));
    } catch {}
  }

  // Render may not write storage: the save runs in a turn of its own, queued once.
  savePrefsLater(cx) {
    if (this.prefsSaving) return;
    this.prefsSaving = true;
    cx.spawn(async () => {
      await null;
      this.prefsSaving = false;
      this.savePrefs();
    });
  }

  // Herdr refuses input changes and notify while drawing, and a reset can come from render: the
  // filter box is cleared in a turn of its own, queued once.
  clearInputLater(cx) {
    if (this.inputClearing) return;
    this.inputClearing = true;
    cx.spawn(async (cx) => {
      await null;
      this.inputClearing = false;
      this.input?.set_value("");
      cx.notify();
    });
  }

  setView(view, cx) {
    if (view === this.view) return;
    if (this.edit) this.cancelEdit(cx);
    this.view = view;
    this.cancelWait();
    this.clearSelection(true);
    this.savePrefs();
    this.hits = null;
    this.searchSeq++;
    if (view === "tree" && this.query.trim()) this.search(this.query, cx);
    if (view === "search") this.searchShown(cx);
    this.scrollTo = this.cursor || null;
    cx.notify();
  }

  // ── the folder shown ─────────────────────────────────────────────────────────────────
  wanted() {
    const loc = location();
    if (!this.follow && this.pinned) return { root: this.pinned, on: this.pinnedOn };
    if (loc.stay && this.root) return { root: this.root, on: this.on };
    return { root: loc.cwd, on: loc.on };
  }

  reset(root, on, cx) {
    this.edit = null;
    this.undo = [];
    this.dropDragState();
    if (this.ctx?.root) this.saved.set(this.ctx.key, { folders: this.folders, cursor: this.cursor });
    const key = JSON.stringify([root, on]),
      s = this.saved.get(key);
    this.cancelWait();
    // The old root's watch ends with it: cancelled, its loop sees the copy is no longer current.
    this.watchPending?.cancel();
    this.watchPending = null;
    this.watchFailed = false;
    this.ctx = { key, root, on };
    this.root = root;
    this.on = on;
    this.entries = new Map();
    this.folders = new Set(s?.folders);
    this.pending = new Set();
    this.cursor = s?.cursor ?? "";
    this.git = emptyGit();
    this.index = null;
    this.matchCache = null;
    this.hits = null;
    this.sizes = new Map();
    this.sizing = new Set();
    this.error = null;
    this.limited = false;
    this.loading = false;
    this.again = false;
    this.gitBusy = false;
    this.gitAgain = false;
    this.holds = new Map();
    this.watched = null;
    this.scrollTo = this.cursor || null;
    this.pollAt = 0;
    this.pollEvery = this.listEvery = this.gitEvery = 10000;
    this.awayDirs = null;
    if (this.query) {
      this.query = "";
      this.clearInputLater(cx);
    }
    this.closePreview();
    this.searchRootChanged(cx);
  }

  current(ctx) {
    return this.ctx === ctx;
  }

  sync(cx) {
    const { root, on } = this.wanted();
    if (root === this.root && on === this.on) return;
    this.reset(root, on, cx);
    this.refresh(cx);
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const folder of this.folders)
        if (folder === path || folder.startsWith(path + "/")) {
          this.folders.delete(folder);
          this.entries.delete(folder);
        }
    } else this.open([path], cx);
    cx.notify();
  }

  // Opens folders (and their parents) and loads what they hold.
  open(paths, cx, then) {
    const ctx = this.ctx,
      todo = [];
    for (const p of paths)
      for (const d of [...ancestors(p).reverse(), p])
        if (d && !this.folders.has(d)) {
          this.folders.add(d);
          todo.push(d);
        }
    cx.spawn(async (cx) => {
      for (const d of todo) {
        if (!this.current(ctx)) return;
        if (this.entries.has(d) || this.pending.has(d)) continue;
        this.pending.add(d);
        try {
          await this.loadFolder(d, ctx);
        } catch {
          this.folders.delete(d);
        } finally {
          this.pending.delete(d);
        }
      }
      if (this.current(ctx)) then?.();
      cx.notify();
    });
  }

  collapseAll(cx) {
    this.folders = new Set();
    for (const k of this.entries.keys()) if (k) this.entries.delete(k);
    cx.notify();
  }

  // ── search ───────────────────────────────────────────────────────────────────────────
  search(query, cx) {
    this.query = query;
    if (this.edit && query) this.cancelEdit(cx);
    const q = query.trim().toLowerCase();
    if (!q || this.view !== "tree") {
      this.hits = null;
      cx.notify();
      return;
    }
    const seq = ++this.searchSeq,
      ctx = this.ctx;
    this.searching = true;
    cx.spawn(async (cx) => {
      try {
        if (!this.index) {
          const index = await buildIndex(ctx.root, ctx.on);
          if (!this.current(ctx)) return;
          this.index = index;
        }
        if (seq !== this.searchSeq) return;
        const index = this.index,
          prev = this.matchCache;
        // A query that extends the previous one narrows its matches (same index, same dotfile setting).
        const from = prev && prev.index === index && prev.showHidden === this.showHidden && q.startsWith(prev.q) ? prev.ids : null;
        const ids = matchIds(index, q, this.showHidden, from);
        this.matchCache = { index, q, showHidden: this.showHidden, ids };
        this.hits = hitPaths(index, ids, FIND_LIMIT);
        this.cursor = this.hits[0] ?? "";
        this.scrollTo = this.cursor;
      } catch (e) {
        if (seq === this.searchSeq) this.hits = [];
        this.error = String(e?.message ?? e);
      } finally {
        if (seq === this.searchSeq) this.searching = false;
        cx.notify();
      }
    });
  }

  clearSearch(cx) {
    this.query = "";
    this.hits = null;
    this.searchSeq++;
    this.input.set_value("");
    cx.notify();
  }

  jump(cx) {
    if (this.view !== "tree") {
      const first = this.rows().find((r) => r.rel === this.cursor) ?? this.rows()[0];
      if (first) {
        this.cursor = first.rel;
        this.handle.focus();
        this.openFile(first.rel, cx);
      }
      return;
    }
    const target = this.hits?.includes(this.cursor) ? this.cursor : this.hits?.[0];
    this.clearSearch(cx);
    if (!target) return;
    this.cursor = target;
    this.handle.focus();
    this.open(ancestors(target), cx, () => {
      this.scrollTo = target;
    });
  }

  // ── rows ─────────────────────────────────────────────────────────────────────────────
  rows() {
    const out = [];
    if (this.hits) {
      const keep = new Set(),
        kids = new Map(),
        dirs = this.index?.dirs ?? new Set();
      for (const h of this.hits) {
        keep.add(h);
        for (const a of ancestors(h)) keep.add(a);
      }
      for (const rel of keep) {
        const p = dirOf(rel);
        if (!kids.has(p)) kids.set(p, []);
        kids.get(p).push(rel);
      }
      const entryOf = (rel) =>
        this.entries.get(dirOf(rel))?.find((e) => e.name === baseOf(rel)) ?? { name: baseOf(rel), dir: dirs.has(rel), size: null, mtime: 0 };
      const walk = (p, depth) => {
        const list = (kids.get(p) ?? []).sort((a, b) => Number(dirs.has(b)) - Number(dirs.has(a)) || collator.compare(baseOf(a), baseOf(b)));
        for (const rel of list) {
          const e = entryOf(rel);
          out.push({ rel, e, depth, open: kids.has(rel) });
          if (kids.has(rel)) walk(rel, depth + 1);
        }
      };
      walk("", 0);
      return out;
    }
    const walk = (prefix, depth) => {
      if (this.edit && this.edit.kind !== "rename" && this.edit.folder === prefix) {
        out.push({ rel: "\0edit", e: { name: "", dir: this.edit.kind === "newFolder" }, depth, open: false, edit: this.edit });
      }
      for (const e of this.entries.get(prefix) ?? []) {
        if (!this.showHidden && e.name.startsWith(".")) continue;
        const rel = prefix ? `${prefix}/${e.name}` : e.name,
          open = e.dir && this.folders.has(rel);
        const row = { rel, e, depth, open };
        if (this.edit && this.edit.kind === "rename" && rel === this.edit.orig) row.edit = this.edit;
        out.push(row);
        if (open && depth < 40) walk(rel, depth + 1);
      }
    };
    walk("", 0);
    return out;
  }

  isIgnored(rel) {
    if (!this.git.ignored.size) return false;
    for (let r = rel; r; r = dirOf(r)) if (this.git.ignored.has(r)) return true;
    return false;
  }
  underUntracked(rel) {
    if (!this.git.untracked.size) return false;
    for (let r = rel; r; r = dirOf(r)) if (this.git.untracked.has(r)) return true;
    return false;
  }

  rowDisplayState() {
    return rowDisplay({
      detail: this.detail,
      width: this.width,
      detailMinWidth: this.detailMinWidth,
      column: this.rowColumn,
      lineDelta: this.lineDelta,
      recentMinutes: this.recentMinutes,
    });
  }

  tick(cx) {
    if (window()?.active === false) return;
    if (this.rowDisplayState().column === "size" && this.view === "tree") this.pumpSizes(cx);
  }

  // The 1 s size tick runs only while the size column is shown: started and cancelled with that setting.
  syncSizeTimer(cx) {
    const need = !windows(this.on) && this.rowDisplayState().column === "size";
    if (need && !this.sizeTimer) this.sizeTimer = cx.timer.every(1000, (cx) => this.tick(cx));
    else if (!need && this.sizeTimer) {
      this.sizeTimer.cancel();
      this.sizeTimer = null;
    }
  }

  // ── sizes ────────────────────────────────────────────────────────────────────────────
  pumpSizes(cx) {
    if (windows(this.on)) return;
    const ctx = this.ctx;
    for (const rel of this.visible) {
      if (this.sizing.size >= 2) break;
      if (this.sizes.has(rel) || this.sizing.has(rel)) continue;
      this.sizing.add(rel);
      cx.spawn(async (cx) => {
        try {
          const r = await exec("du", ["-sk", "--", join(ctx.root, rel)], { on: ctx.on, timeout: 30000 });
          const kb = Number(r.stdout.split(/\s/)[0]);
          if (this.current(ctx)) this.sizes.set(rel, Number.isFinite(kb) ? kb * 1024 : -1);
        } catch {
          if (this.current(ctx)) this.sizes.set(rel, -1);
        } finally {
          this.sizing.delete(rel);
          cx.notify();
        }
      });
    }
  }

  render(cx) {
    if (this.ask) return this.renderAsk();
    if (this.trash) return this.renderTrash();
    if (this.menu) return this.renderMenu(cx);
    this.sync(cx);
    // The menu and the keys ask this tree for new items, renames and moves to the Trash (§4.3c).
    const op = shared(`${NAME}.op`);
    if (op && op.n !== this.seenOp) {
      this.seenOp = op.n;
      if (op.root === this.root)
        // oxlint-disable-next-line require-await -- spawn reports a rejection; without async, a synchronous throw from handOff would escape into the event handler
        cx.spawn(async (cx) => {
          this.handOff(op, cx);
          cx.notify();
        });
    }
    const req = shared(`${NAME}.preview`);
    if (req && req.n !== this.seenPreview) {
      this.seenPreview = req.n;
      if (req.root === this.root) {
        if (this.slotNode())
          // oxlint-disable-next-line require-await -- spawn reports a rejection; without async, a synchronous throw from previewSlot would escape into the event handler
          cx.spawn(async (cx) => {
            this.previewSlot(req.rel, cx, true);
            cx.notify();
          });
        else this.show(req.rel, cx, true);
      }
    }
    const tab = shared(`${NAME}.open`);
    if (tab && tab.n !== this.seenOpen) {
      this.seenOpen = tab.n;
      if (tab.root === this.root)
        // oxlint-disable-next-line require-await -- spawn reports a rejection; without async, a synchronous throw from openFile would escape into the event handler
        cx.spawn(async (cx) => {
          this.openFile(tab.rel, cx);
          cx.notify();
        });
    }
    // Another mod (session-bar's changed chip) asks for a view.
    const go = shared(`${NAME}.goto`);
    // Drawing here: enterFolder may clear the filter box, which waits for a turn of its own.
    if (go && go.n !== this.seenGoto) {
      this.seenGoto = go.n;
      if (go.root === this.root)
        cx.spawn(async (cx) => {
          await null;
          this.enterFolder(go.rel, cx);
          cx.notify();
        });
    }
    const want = shared(`${NAME}.view`);
    if (want && want.n !== this.seenView) {
      this.seenView = want.n;
      if (VIEWS.some(([v]) => v === want.view) && want.view !== this.view) {
        this.view = want.view;
        this.hits = null;
        this.clearSelection(true);
        this.closePreview();
        this.savePrefsLater(cx);
        if (this.view === "search" && this.sStale)
          cx.spawn(async (cx) => {
            await null;
            this.searchShown(cx);
          });
      }
    }
    const t = theme(),
      look = frameLook(),
      R = look.radius,
      now = Date.now();
    const rows = this.file || this.view === "search" ? [] : this.rows();
    this.lastRows = rows; // the drag handlers find the row under the pointer in this list (drag-move.js)
    if (this.scrollTo !== null && this.scrollTo !== undefined) {
      const at = rows.findIndex((r) => r.rel === this.scrollTo);
      if (at >= 0) {
        this.scroll.scroll_to_item(at, "center");
        this.scrollTo = null;
      } else if (!this.pending.size && !this.loading) this.scrollTo = null;
    }
    const title = this.file ?? (this.root ? baseOf(this.root) : "Files");
    const btn = (id, label, tip, on, fn) => this.button(id, label, tip, on, fn, t, R);
    // Tools sit in the title row and change with the view.
    const tools =
      this.view === "search"
        ? this.searchTools(btn, ic)
        : [
            btn(
              "ft-up",
              ic("arrow-up"),
              `Up a folder${keyFor(`${NAME}.up`, window()?.platform === "macos") ? ` (${keyFor(`${NAME}.up`, window()?.platform === "macos")})` : ""}`,
              false,
              () => this.goUp(),
            ),
            btn(
              "ft-home",
              ic("house-simple"),
              this.follow
                ? "Following the focused pane"
                : `Back to the focused pane's folder${keyFor(`${NAME}.follow`, window()?.platform === "macos") ? ` (${keyFor(`${NAME}.follow`, window()?.platform === "macos")})` : ""}`,
              this.follow,
              () => this.followPane(),
            ),
            btn("ft-hidden", ic(this.showHidden ? "eye" : "eye-slash"), this.showHidden ? "Hide dotfiles (.)" : "Show dotfiles (.)", this.showHidden, () => {
              this.showHidden = !this.showHidden;
              this.savePrefs();
            }),
            btn(
              "ft-detail",
              ic("ruler"),
              this.rowDisplayState().narrow ? "Panel too narrow for details" : this.detail ? "Hide details" : "Show details",
              this.rowDisplayState().active,
              (cx) => {
                if (this.rowDisplayState().narrow) return;
                this.detail = !this.detail;
                this.savePrefs();
                this.syncSizeTimer(cx);
              },
            ),
            btn("ft-collapse", ic("arrows-in-line-vertical"), "Collapse all", false, (cx) => this.collapseAll(cx)),
          ];
    const header = h_flex()
      .h(look.header)
      .flex_none()
      .px(P.px)
      .gap(P.gap)
      .items_center()
      .bg(t.background)
      .border_b(1)
      .border_color(t.border)
      .text_size(P.text)
      .when(Boolean(this.file), (el) => el.child(btn("ft-back", ic("caret-left"), "Back to the tree (Esc)", false, () => this.closePreview())))
      .when(Boolean(this.file), (el) =>
        el.child(
          image(iconOf(this.fileIcons, this.file, false, false, settings().dark !== false))
            .size(14)
            .flex_none(),
        ),
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .font_family(codeFont())
          .text_color(this.file ? t.foreground : t.muted)
          .child(title),
      )
      .when(Boolean(this.file), (el) =>
        el
          .when(!this.on, (el) =>
            el.child(btn("ft-ext", ic("arrow-square-out"), "Open in default app (o)", false, () => openExternal(join(this.root, this.file)).catch(() => {}))),
          )
          .child(btn("ft-copy", ic("copy"), "Copy path", false, (cx) => copy(cx, this.file)))
          .child(btn("ft-send", ic("paper-plane-right"), "Send to agent", false, (cx) => sendToAgent(cx, join(this.root, this.file)))),
      )
      .when(!this.file, (el) =>
        el
          .when(VIEWS.length > 1, (el) =>
            el
              .child(
                h_flex()
                  .flex_none()
                  .gap(P.groupGap)
                  .items_center()
                  .children(VIEWS.map(([id, label, icon]) => btn(`ft-tab-${id}`, ic(icon), label, this.view === id, (cx) => this.setView(id, cx)))),
              )
              .child(div().w(1).h(P.separator).flex_none().bg(t.border)),
          )
          .child(h_flex().flex_none().gap(P.groupGap).items_center().children(tools)),
      );

    const root = v_flex()
      .id(NAME)
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(13)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .on_window_mouse_up("left", (e, cx) => this.dragWindowUp(e, cx))
      .on_size_change((size, cx) => {
        const logicalWidth = size.width / (settings().zoom ?? 1);
        if (Math.abs(logicalWidth - this.width) > 4) {
          this.width = logicalWidth;
          this.syncSizeTimer(cx);
          cx.notify();
        }
      })
      .child(header);

    if (this.file) {
      return root.child(
        this.code
          ? Editor.new(this.code).flex_1().min_h(0)
          : this.md !== null
            ? div().id("ft-md").flex_1().min_h(0).overflow_y_scrollbar().px(14).py(10).child(TextView.markdown("ft-md-text", this.md).selectable(true))
            : div()
                .p(12)
                .text_color(t.dim)
                .child(this.fileError || "Loading file…"),
      );
    }

    if (this.view === "search") return root.child(this.searchPane(t, R, SEARCH_KIT));
    const note =
      this.error ||
      (!this.root
        ? "No folder"
        : this.searching && !rows.length
          ? "Searching…"
          : this.hits
            ? rows.length
              ? null
              : "No matches"
            : this.loading && !rows.length
              ? "Loading files…"
              : !rows.length
                ? "Empty folder"
                : null);
    return root
      .when(this.sel.size > 1, (el) => el.child(this.selectionBar(t)))
      .when(this.gitDecor, (el) => el.child(this.summary(t)))
      .child(
        h_flex()
          .flex_none()
          .mx(P.px)
          .my(P.px)
          .gap(2)
          .items_center()
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .h(24)
              .px(8)
              .gap(6)
              .items_center()
              .rounded(R)
              .bg(t.canvas ?? t.background)
              .border_1()
              .border_color(this.typing ? t.accent : (t.input ?? t.border))
              .cursor_text()
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .child(svg(UI("magnifying-glass")).size(12).flex_none().text_color(t.dim))
              .child(Input.new(this.input).flex_1().h_full().text_size(12).text_color(t.foreground))
              .when(Boolean(this.query), (el) =>
                el.child(
                  div()
                    .id("ft-clear")
                    .flex_none()
                    .text_size(12)
                    .text_color(t.dim)
                    .cursor_pointer()
                    .hover((s) => s.text_color(t.foreground))
                    .on_click((_e, cx) => this.clearSearch(cx))
                    .child("×"),
                ),
              ),
          ),
      )
      .child(
        div()
          .flex_1()
          .min_h(0)
          .relative()
          .px(4)
          .on_mouse_down("left", (e, cx) => {
            this.lastDown = { mods: e.modifiers, count: e.click_count };
            this.dragDown(e, ROW);
            // Below the last row only: with the list scrolled it is taller than the view, so this never fires.
            if (this.sel.size && e.local_position && e.local_position.y / (settings().zoom ?? 1) > this.rows().length * ROW + 4) {
              this.clearSelection();
              cx.notify();
            }
          })
          // Right-click on the blank space: New file / New folder in the root. A right-click on a row is
          // the list's own (below), and the same "below the last row" test keeps the two apart.
          .on_mouse_down("right", (e, cx) => {
            if (this.root && !this.hits && !this.edit && e.local_position && e.local_position.y / (settings().zoom ?? 1) > this.rows().length * ROW + 4) {
              this.openBlankMenu();
              cx.notify();
            }
          })
          // Drag to move (drag-move.js): the list container, since a virtual list's rows take no handlers.
          .on_mouse_move((e, cx) => this.dragMove(e, cx, ROW))
          .on_mouse_up("left", (_e, cx) => this.dragUp(cx))
          .on_hover((hovered, cx) => {
            if (!hovered) this.dragLeave(cx);
          })
          .when(this.dragBlocked(), (el) => el.cursor_not_allowed())
          // One more item at the end: panel.end of space, so the last row isn't flush with the
          // panel's edge and the end reads as the end (§4.5b B4).
          .child(
            v_virtual_list(
              "ft-rows",
              rows.length + 1,
              [...rows.map((r) => (r.edit && (r.edit.error || r.edit.warning) ? ROW + MSG : ROW)), P.end],
              (i) => rows[i]?.rel ?? "ft-end",
              (range) => {
                const shown = rows.slice(range.start, Math.min(range.end, rows.length));
                this.visible = shown.filter((r) => r.e?.dir && !r.edit).map((r) => r.rel);
                const out = shown.map((r) => this.row(r, t, R, now));
                if (range.end > rows.length) out.push(div().id("ft-end").w_full().h(P.end));
                return out;
              },
            )
              .track_scroll(this.scroll)
              .size_full()
              .on_item_click((rel, cx) => this.press(rel, cx))
              .on_item_secondary_click((rel, _e, cx) => {
                const r = this.rows().find((x) => x.rel === rel);
                if (!r || r.edit) return;
                if (this.sel.size > 1 && this.sel.has(rel)) this.openManyMenu();
                else {
                  this.cursor = rel;
                  this.anchor = rel;
                  this.openMenu(rel, r.e.dir);
                }
                cx.notify();
              }),
          )
          .children(this.dragOverlays(t, R, (rel, dir) => iconOf(this.fileIcons, rel, dir, false, settings().dark !== false)))
          .child(Scrollbar.vertical("ft-rows").viewport_from_layout().absolute().inset_0())
          .when(Boolean(note), (el) => el.child(div().absolute().top(4).left(0).right(0).px(10).text_size(12).text_color(t.dim).child(note))),
      )
      .when(this.limited, (el) => el.child(div().px(10).py(3).text_size(11).text_color(t.dim).child(`Folders show their first ${PER_FOLDER} entries`)))
      .when(Boolean(this.hits?.length >= FIND_LIMIT), (el) =>
        el.child(div().px(10).py(3).text_size(11).text_color(t.dim).child(`First ${FIND_LIMIT} matches · Enter jumps to the selected one`)),
      )
      .when(Boolean(this.cursor), (el) => el.child(this.footer(t)));
  }
}

Object.assign(
  FileTree.prototype,
  entryMethods,
  dataMethods,
  searchMethods,
  dragMethods,
  selectionMethods,
  previewMethods,
  trashEditMethods,
  keyMethods,
  drawMethods,
);

export default FileTree;
