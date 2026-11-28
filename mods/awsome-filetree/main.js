// filetree: an IDE-style file tree for any Herdr layout. A port of claude-code-filetree
// (MIT, Kurt Buhler): git status with line and file counts, a branch row, search across
// unopened folders, date or size column, keyboard navigation and previews. The Claude-hook
// layer (reads, writes and git actions shimmering in the tree) is gone: it worked for one agent
// only (docs/REQUIREMENTS.md §4.5b A5).
// Layout-neutral: colors come from theme(), corners and header height from the shown
// layout's pane frame, fonts from settings().
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, InputState, Input, Scrollbar, v_virtual_list, VirtualListScrollHandle, TextView } from "gpui-base";
import { fileIcon as packIcon, followFileIcons, loadFileIcons } from "./file-icons.js";
import { menuView, menuHeight, menuWidth, menuKey, keyFor, tidy } from "./menu.js"; // shared awsome-* menu (identical copies in each mod) // identical copy of awsome-icons' loader (mods cannot import across folders)
import { confirmView, confirmHeight, confirmKey, CONFIRM } from "./confirm.js"; // shared awsome-* confirmation (identical copies in each mod)
import { gitColor, GIT_WORD } from "./git-status.js";
import { emptyGit } from "./gitread.js";
import { collator, dirOf, baseOf, join, ancestors, relTo, formatSize, fullStamp, stamp, words, gitDecorOn, matchIds, hitPaths } from "./util.js";
import { entryMethods } from "./entries.js";
import { dataMethods } from "./data.js";
import { PER_FOLDER, windows, buildIndex } from "./listing.js";
import { trashPlan, MESSAGES, validateName, psQuote } from "./fileops.js";
import { editRow } from "./editrow.js";
import { commitEdit } from "./editcommit.js";
import { undoLast } from "./editundo.js";
import { dragMethods } from "./drag-move.js";
import { searchMethods, SEARCH_DEFAULTS } from "./search-view.js";
import { platformOf } from "./platform.js";
import { loadSettings } from "./settings.js"; // identical copy of awsome-viewer's settings reader
import {
  spaces,
  panes,
  agents,
  focused,
  exec,
  readTextFile,
  writeTextFile,
  theme,
  settings,
  window,
  layout,
  appHome,
  props,
  run,
  notify,
  openOverlay,
  closeOverlay,
  shared,
  setShared,
  nextCommand,
  checking,
} from "herdr";

const NAME = "awsome-filetree";
// A request to the viewer mod, which owns the tabs and the preview column (docs/REQUIREMENTS.md 4.0).
// This mod writes only its own entry of the request table.
const askViewer = (kind, args) => setShared("awsome-viewer.requests", { ...shared("awsome-viewer.requests"), [NAME]: { kind, ...args, n: Date.now() } });
// Names, paths and branches are set in the terminal font so O/0 and I/l/1 stay apart (docs/REQUIREMENTS.md §2.2).
const codeFont = () => settings().font_family ?? "JetBrains Mono";

// Why Move to Trash can't run here, or null (docs/REQUIREMENTS.md §4.3c 5): another machine.
const trashBlock = (local) => (local ? null : MESSAGES.remoteDisabled);

// The file tree's context menu (docs/REQUIREMENTS.md §4.3c 1, §2.6): a folder's new items first, then
// open, organise, copy, and Rename and Move to Trash last. `self` is null when only sizing it.
// New, rename and trash run in the tree itself, which is asked through shared state (`ask`).
function menuEntries(m, _self) {
  const platform = window()?.platform,
    mac = platform === "macos";
  const reveal = mac ? "Reveal in Finder" : platform === "windows" ? "Reveal in File Explorer" : "Open in file manager";
  const say = (title) => (e) => notify({ title, body: String(e?.message ?? e), level: "error" });
  const ask = (kind, extra) => setShared(`${NAME}.op`, { kind, root: m.root, n: Date.now(), ...extra });
  const trash = trashBlock(m.local),
    trashName = platform === "windows" ? "Recycle Bin" : "Trash";
  // A dangerous action carries the ellipsis (docs/REQUIREMENTS.md §2.6).
  const dots = "…";
  // Several rows selected (docs/REQUIREMENTS.md section 4.3b): only what holds for all of them.
  // `copyOnly` is the selection bar's "Copy path" menu.
  if (m.paths) {
    const abs = m.paths.map((p) => join(m.root, p));
    return tidy([
      !m.copyOnly && { id: "send", label: "Send to agent", icon: UI("paper-plane-right"), keys: "A", run: (cx) => askSend(cx, abs) },
      !m.copyOnly && "-",
      { id: "rel", label: "Copy relative path", icon: UI("copy"), keys: "Y", run: (cx) => copy(cx, m.paths.join("\n")) },
      { id: "abs", label: "Copy absolute path", icon: UI("copy"), keys: mac ? "⇧Y" : "Shift+Y", run: (cx) => copy(cx, abs.join("\n")) },
      !m.copyOnly && "-",
      !m.copyOnly && {
        id: "trash",
        label: `Move ${m.paths.length} items to ${trashName}${dots}`,
        icon: UI("trash"),
        danger: true,
        keys: keyFor(`${NAME}.trash`, mac),
        disabled: Boolean(trash),
        reason: trash,
        run: () => ask("trash", { paths: m.paths }),
      },
    ]);
  }
  // Blank space in the tree (right-click below the last row): new items in the root, nothing else.
  if (m.blank) {
    return tidy([
      { id: "newFile", label: "New file…", icon: UI("file-plus"), run: () => ask("newFile", { rel: "" }) },
      { id: "newFolder", label: "New folder…", icon: UI("folder-plus"), run: () => ask("newFolder", { rel: "" }) },
    ]);
  }
  return tidy([
    m.dir && { id: "newFile", label: "New file…", icon: UI("file-plus"), run: () => ask("newFile", { rel: m.rel }) },
    m.dir && { id: "newFolder", label: "New folder…", icon: UI("folder-plus"), run: () => ask("newFolder", { rel: m.rel }) },
    m.dir && "-",
    // Space and Enter as in VS Code's explorer: Space previews, Enter opens a tab (§4.4a).
    !m.dir && {
      id: "preview",
      label: "Preview",
      icon: UI("eye"),
      keys: "Space",
      run: () => setShared(`${NAME}.preview`, { root: m.root, rel: m.rel, n: Date.now() }),
    },
    !m.dir &&
      m.tab && {
        id: "tab",
        label: "Open in tab",
        icon: UI("tabs"),
        keys: "Enter",
        run: () => setShared(`${NAME}.open`, { root: m.root, rel: m.rel, n: Date.now() }),
      },
    !m.dir && {
      id: "open",
      label: "Open in default app",
      icon: UI("arrow-square-out"),
      disabled: !m.local,
      reason: "The file is on another machine",
      run: () => openExternal(m.abs).catch(say("Could not open the file")),
    },
    m.dir && {
      id: "root",
      label: "Open as root",
      icon: UI("tree-structure"),
      keys: keyFor(`${NAME}.into`, mac),
      run: () => setShared(`${NAME}.goto`, { root: m.root, rel: m.rel, n: Date.now() }),
    },
    {
      id: "reveal",
      label: reveal,
      icon: UI("folder-open"),
      disabled: !m.local,
      reason: "The folder is on another machine",
      run: () => revealExternal(m.abs).catch(say("Could not open the folder")),
    },
    "-",
    { id: "send", label: "Send to agent", icon: UI("paper-plane-right"), keys: "A", run: (cx) => sendToAgent(cx, m.abs) },
    "-",
    { id: "rel", label: "Copy relative path", icon: UI("copy"), keys: "Y", run: (cx) => copy(cx, m.rel) },
    { id: "abs", label: "Copy absolute path", icon: UI("copy"), keys: mac ? "⇧Y" : "Shift+Y", run: (cx) => copy(cx, m.abs) },
    "-",
    { id: "rename", label: "Rename…", icon: UI("pencil-simple"), keys: keyFor(`${NAME}.rename`, mac), run: () => ask("rename", { rel: m.rel }) },
    {
      id: "trash",
      label: `Move to ${trashName}${dots}`,
      icon: UI("trash"),
      danger: true,
      keys: keyFor(`${NAME}.trash`, mac),
      disabled: Boolean(trash),
      reason: trash,
      run: () => ask("trash", { paths: [m.rel] }),
    },
  ]);
}
const ICON = (name) => `mods/${NAME}/${name}.svg`;
const UI = (name) => `mods/awsome-icons/ui/${name}.svg`; // Phosphor, shared by every awsome-* mod
const ic = (name) => svg(UI(name)).size(14);
const ROW = 22; // VS Code's explorer row height
const MSG = 22;
// docs/REQUIREMENTS.md §2.9: the frame Files and Changes share (design/tokens.json `panel`; C9).
export const PANEL = {
  header: 30,
  px: 10,
  gap: 8,
  text: 12,
  icon: 14,
  pad: 3,
  radius: 4,
  groupGap: 2,
  separator: 12,
  inset: 4,
  rowPx: 6,
  tree: 22,
  indent: 12,
  chevron: 12,
  fileIcon: 16,
  treeGap: 4,
  list: 28,
  title: 28,
  titleText: 11,
  body: 13,
  secondary: 11,
  delta: 64,
  half: 32,
  box: 84,
  boxPx: 10,
  boxPy: 7,
  button: 32,
  buttonRadius: 8,
  trigger: 30,
  end: 12,
  section: 12,
  line: 20,
};
const P = PANEL;
// "1,015": the runtime's toLocaleString adds no separators.
const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
// A character of 11px interface text, estimated: measured about 5.4 (2026-11-27), 5.6 to be safe.
const CHAR = 5.6;
// §2.9: the summary stays on one line, units 10 apart: the words, then git letters, then
// letters without the +N −N totals.
function summaryFit(parts, totalTexts, avail) {
  const counts = (letters) =>
    parts.reduce((a, [n, , word]) => a + (grouped(n).length + 1 + (letters ? 1 : word.length)) * CHAR, 0) + 10 * Math.max(0, parts.length - 1);
  const sums = totalTexts.length ? 10 + totalTexts.reduce((a, s) => a + s.length * CHAR, 0) + 10 * (totalTexts.length - 1) : 0;
  if (counts(false) + sums <= avail) return { letters: false, totals: true };
  if (counts(true) + sums <= avail) return { letters: true, totals: true };
  return { letters: true, totals: false };
}
const FIND_LIMIT = 200;
const DEFAULTS = { follow: true, column: "date", open: "preview" };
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

// ── the active setup's look ────────────────────────────────────────────────────────────
// Corners and header height follow the shown layout's pane frame, so the tree sits in
// whatever layout it is put in: square in a flush layout, rounded in a card layout.
function frameLook() {
  let pane = null;
  const walk = (n) => {
    if (!n || pane) return;
    if (n.content?.tab && n.content.pane) pane = n.content.pane;
    for (const c of n.children ?? []) walk(c);
  };
  try {
    walk(layout());
  } catch {}
  const radius = Number(pane?.radius ?? 6);
  return { radius: Math.max(0, Math.min(6, Number.isFinite(radius) ? radius : 6)), header: Math.max(26, Math.min(40, Number(pane?.header?.height) || 30)) };
}
// The title row's view buttons (§2.9): the id, the tooltip (with its key, 1 and 2) and the icon. The
// group shows from two views on. Recent is gone (it showed only what Claude Code's hook reported).
const VIEWS = [
  ["tree", "Tree (1)", "tree-structure"],
  ["search", "Search (2)", "magnifying-glass"],
];
// File and folder icons: Material Icon Theme, read from the awsome-icons mod by file-icons.js
// (the same matching VS Code uses). Without that mod, the plain file and folder pictures here.
const iconOf = (table, path, dir, open, dark) => packIcon(table, path, { dir, open, light: !dark }) ?? ICON(dir ? "folder" : "file");
// What the Search view draws with (search-view.js takes it as H, as editrow.js does).
const SEARCH_KIT = { P, ROW, UI, ic, iconOf, codeFont };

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

// ── opening files ──────────────────────────────────────────────────────────────────────
async function openExternal(abs) {
  const platform = window()?.platform;
  const r =
    platform === "macos"
      ? await exec("open", ["--", abs], { timeout: 10000 })
      : platform === "windows"
        ? await exec("powershell", ["-NoProfile", "-Command", `Invoke-Item -LiteralPath ${psQuote(abs)}`], { timeout: 10000 })
        : await exec("xdg-open", [abs], { timeout: 10000 });
  if (r.code !== 0) throw new Error(r.stderr.trim() || "No app opens this file");
}
async function revealExternal(abs) {
  const platform = window()?.platform;
  if (platform === "macos") await exec("open", ["-R", "--", abs], { timeout: 10000 });
  else if (platform === "windows") await exec("explorer.exe", [`/select,${abs.replace(/\//g, "\\")}`], { timeout: 10000 });
  else await exec("xdg-open", [abs.replace(/\/[^/]*$/, "") || "/"], { timeout: 10000 });
}
function copy(cx, text) {
  cx.write_to_clipboard(text);
  notify({ title: "Copied", body: text, level: "info", timeout: 2000 });
}
// Types "@path " into the agent of the shown tab, through the clipboard, then puts the
// clipboard back. The agent's pane takes the keyboard so the question can follow.
// `abs` is one path or a list; the paths go in one message, separated by spaces.
function sendToAgent(cx, abs) {
  const list = [].concat(abs);
  const f = focused(),
    fp = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const inTab = agents().filter((a) => a.tab === f?.tab);
  const address = (fp?.status && fp.terminal) || (inTab.find((a) => a.focused) ?? inTab[0])?.address || agents().find((a) => a.focused)?.address;
  if (!address) {
    notify({ title: "No agent in this tab", body: "Start one, then send the path again", level: "warning", timeout: 3000 });
    return;
  }
  const cwd = panes().find((p) => p.terminal === address)?.cwd;
  const text =
    list
      .map((a) => {
        const path = relTo(cwd, a) || a;
        return `@${/\s/.test(path) ? `"${path}"` : path}`;
      })
      .join(" ") + " ";
  const before = cx.read_from_clipboard();
  cx.write_to_clipboard(text);
  run("pane.focus", { terminal: address });
  run("terminal.paste");
  cx.timer.after(600, (cx) => {
    if (before !== undefined) cx.write_to_clipboard(before);
  });
}

// The Move to Trash confirmation (docs/REQUIREMENTS.md §2.6, §4.3c 5), in confirm.js's terms.
const trashAsk = (rels) => {
  const names = rels.map(baseOf);
  return {
    title: names.length === 1 ? `Move “${names[0]}” to the Trash?` : `Move ${names.length} items to the Trash?`,
    names,
    note: "Restore it from the Trash.",
    action: "Move to Trash",
    danger: true,
    dontAsk: false,
  };
};

// More than this many paths in one message asks first (docs/REQUIREMENTS.md section 4.4a).
const SEND_LIMIT = 100;
const sendAsk = (abs) => ({ title: `Send ${abs.length} paths to the agent?`, names: abs.map(baseOf), action: "Send paths", danger: false });
function askSend(cx, abs) {
  if (abs.length <= SEND_LIMIT) {
    sendToAgent(cx, abs);
    return;
  }
  const text = sendAsk(abs);
  openOverlay({ mod: NAME, kind: "dialog", frame: "none", width: CONFIRM.width, height: confirmHeight(text), props: { ask: { abs } } });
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
    this.config = { ...DEFAULTS };
    let prefs = {};
    try {
      prefs = JSON.parse(localStorage.getItem("prefs") ?? "{}");
    } catch {}
    this.showHidden = prefs.showHidden ?? true;
    this.showSize = prefs.showSize ?? null;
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
    // herdr-app check renders the view once. The view still draws with the settings and the icon
    // table, so those are read; no watch, timer, command loop or Git read is started.
    if (checking()) {
      this.fileIcons ??= null;
      cx.spawn(async (cx) => {
        this.fileIcons = await loadFileIcons(this);
        await this.readSettings(cx);
      });
      return;
    }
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

  // The settings the view draws with, read at start. A broken config.json or mod.json keeps the defaults.
  async readSettings(cx) {
    try {
      const text = await readTextFile(`${appHome()}/mods/${NAME}/config.json`);
      if (text) this.config = { ...DEFAULTS, ...JSON.parse(text) };
    } catch (e) {
      notify({ title: "awsome-filetree: config.json is invalid", body: String(e), level: "warning", timeout: 4000 });
    }
    let modSettings = {};
    try {
      modSettings = JSON.parse(await readTextFile(`${appHome()}/mods/${NAME}/mod.json`))?.settings ?? {};
    } catch {}
    // The schema limits these (mod.schema.json), so they are taken as given.
    const { preview = "slot", previewDelay = 250 } = modSettings.open ?? {};
    this.openPreview = preview;
    this.previewDelay = previewDelay;
    this.statusLetter = Boolean(modSettings.row?.statusLetter);
    // Local patch: "open": "awsome-viewer" needs Awsome Viewer' viewer; without it, preview here.
    this.hasAwsomeViewer = Boolean(await readTextFile(`${appHome()}/mods/awsome-viewer/mod.json`).catch(() => null));
    const changesInstalled = Boolean(await readTextFile(`${appHome()}/mods/awsome-changes/mod.json`).catch(() => null));
    this.gitDecor = gitDecorOn(modSettings.row?.git, changesInstalled);
    this.showSize ??= this.config.column === "size";
    const loaded = await loadSettings(NAME, { confirm: { delete: true }, limits: SEARCH_DEFAULTS });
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
      localStorage.setItem("prefs", JSON.stringify({ showHidden: this.showHidden, showSize: this.showSize, view: this.view, ...this.searchPrefs() }));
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

  // Several rows selected: the way back. Esc, a click on empty space, the bar's x and any plain
  // click all end up here or in the cursor setter. `keep` leaves the cursor row selected.
  clearSelection(keep = false) {
    this.sel = keep && this.cursor ? new Set([this.cursor]) : new Set();
    this.anchor = keep ? this.cursor : "";
    if (!keep) this._cursor = "";
  }

  // Ctrl (Cmd on macOS) adds a row to the selection or takes it out, without opening it.
  toggleSelect(rel) {
    const next = new Set(this.sel);
    if (!this.sel.size && this.cursor) next.add(this.cursor);
    if (next.has(rel)) next.delete(rel);
    else next.add(rel);
    this.sel = next;
    this.anchor = rel;
    this._cursor = rel;
  }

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
  }

  // Two or more rows: the selection bar shows, the menu is the several-rows one.
  paths() {
    return [...this.sel];
  }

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

  tick(cx) {
    if (this.showSize && this.view === "tree") this.pumpSizes(cx);
  }

  // The 1 s size tick runs only while the size column is shown: started and cancelled with that setting.
  syncSizeTimer(cx) {
    if (this.showSize && !this.sizeTimer) this.sizeTimer = cx.timer.every(1000, (cx) => this.tick(cx));
    else if (!this.showSize && this.sizeTimer) {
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

  // ── preview and opening ──────────────────────────────────────────────────────────────
  closePreview() {
    this.code?.release();
    this.code = null;
    this.md = null;
    this.file = null;
    this.fileError = null;
  }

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
  }

  // ── the preview column of the layout (docs/REQUIREMENTS.md section 4.4a) ─────────────────
  // The layout's `preview` node, or null in a layout that has none (Herdr's own layouts).
  slotNode() {
    const find = (n) => (n?.id === "preview" ? n : (n?.children ?? []).map(find).find(Boolean));
    return find(layout()) ?? null;
  }
  slotShown() {
    const n = this.slotNode();
    return Boolean(n) && !n.hidden;
  }
  showSlot() {
    run("layout.show", { id: "preview" });
  }
  hideSlot() {
    if (this.slotShown()) run("layout.hide", { id: "preview" });
  }
  cancelWait() {
    this.waiting = null;
  }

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
  }

  // Double-click and Enter: config.json's "open". "preview" shows it here; "" the default
  // app; anything else is a command with {path} and {dir}, run without a shell.
  openFile(rel, cx) {
    const how = String(this.config.open ?? "preview").trim(),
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
  }

  // Local patch ("open": "awsome-viewer"): shows a file in a Awsome Viewer viewer tab instead of in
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
  }

  openMenu(rel, dir) {
    const m = { root: this.root, rel, abs: join(this.root, rel), dir, local: !this.on, tab: this.config.open === "awsome-viewer" };
    const entries = menuEntries(m, null);
    openOverlay({ mod: NAME, kind: "popup", frame: "none", width: menuWidth(entries), height: menuHeight(entries), props: { menu: m } });
  }

  // The menu for blank space below the rows: New file and New folder in the root.
  openBlankMenu() {
    const m = { root: this.root, blank: true, local: !this.on };
    const entries = menuEntries(m, null);
    openOverlay({ mod: NAME, kind: "popup", frame: "none", width: menuWidth(entries), height: menuHeight(entries), props: { menu: m } });
  }

  // The menu for the selected rows. `copyOnly` is the selection bar's Copy path menu.
  openManyMenu(copyOnly = false) {
    const m = { root: this.root, paths: this.paths(), copyOnly, local: !this.on };
    const entries = menuEntries(m, null);
    openOverlay({ mod: NAME, kind: "popup", frame: "none", width: menuWidth(entries), height: menuHeight(entries), props: { menu: m } });
  }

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
    } else if (this.config.open === "awsome-viewer") {
      if (double) this.openViewer(rel, true, cx);
      else this.previewSlot(rel, cx);
    } else if (double) this.openFile(rel, cx);
    cx.notify();
  }

  // ── keyboard ─────────────────────────────────────────────────────────────────────────
  move(rows, delta) {
    if (!rows.length) return;
    const at = rows.findIndex((r) => r.rel === this.cursor);
    const next = Math.max(0, Math.min(rows.length - 1, at < 0 ? (delta > 0 ? 0 : rows.length - 1) : at + delta));
    this.cursor = rows[next].rel;
    this.scroll.scroll_to_item(next);
  }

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
  }
  enterFolder(rel, cx) {
    if (!this.root || !rel) return;
    if (this.query) this.clearSearch(cx);
    this.follow = false;
    this.pinned = join(this.root, rel);
    this.pinnedOn = this.on;
    this.cursor = "";
  }

  // Back to following the focused pane: the way back from goUp / enterFolder / Open as root.
  followPane() {
    this.follow = true;
    this.pinned = null;
  }

  // ── Move to Trash, and the requests from the menu and the keys (docs/REQUIREMENTS.md §4.3c) ──
  // The menu (a popup) and the keys ask this tree for work through shared state; render hands it here.
  handOff(op, cx) {
    if (op.kind === "trash") this.trashRequest(op.paths, cx);
    else if (op.kind === "trashNow") this.trashRun(op.paths, cx, op.forget);
    else this.startEdit(op.kind, op.rel, cx);
  }

  // Errors here would otherwise vanish (a rejected promise nobody awaits), so they are shown.
  async startEdit(kind, rel, cx) {
    try {
      await this.startEditNow(kind, rel, cx);
    } catch (e) {
      notify({ title: "Could not start the edit", body: String(e?.message ?? e), level: "error" });
    }
  }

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
  }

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
  }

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
  }

  cancelEdit(cx) {
    this.edit = null;
    this.handle.focus();
    cx.notify();
  }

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
  }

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
  }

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
  }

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
  }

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
  }

  // ── drawing ──────────────────────────────────────────────────────────────────────────
  button(id, label, tip, on, onClick, t, _R) {
    return div()
      .id(id)
      .p(P.pad)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(P.radius)
      .cursor_pointer()
      .text_size(P.text)
      .text_color(on ? t.foreground : t.dim)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .accessibility_label(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        onClick(cx);
        cx.notify();
      })
      .child(label);
  }

  // The keyboard cursor: a 1px accent ring inside the row, only while this list has the keyboard
  // (docs/REQUIREMENTS.md section 2.3).
  ringed(rel) {
    return rel === this.cursor && !this.file && !this.typing && this.handle.is_focused();
  }
  ring(t, R) {
    return div().absolute().inset_0().rounded(R).border_1().border_color(t.accent);
  }

  // Two or more rows selected: how many, and what can be done to all of them. docs/REQUIREMENTS.md
  // section 4.4a: 32 high (the title row's grid), 24px ghost buttons, 8px sides, 4px between.
  selectionBar(t) {
    const pill = (id, label, caret, fn) =>
      h_flex()
        .id(id)
        .h(24)
        .px(8)
        .gap(4)
        .items_center()
        .flex_none()
        .rounded(6)
        .cursor_pointer()
        .text_size(12)
        .text_color(t.foreground)
        .hover((s) => s.bg(t.hover))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          fn(cx);
          cx.notify();
        })
        .child(label)
        .when(caret, (el) => el.child(svg(UI("caret-down")).size(12).text_color(t.muted)));
    return h_flex()
      .id("ft-selbar")
      .h(32)
      .flex_none()
      .px(8)
      .gap(4)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(`${this.sel.size} selected`))
      .child(
        pill("ft-sel-send", "Send to agent", false, (cx) =>
          askSend(
            cx,
            this.paths().map((p) => join(this.root, p)),
          ),
        ),
      )
      .child(pill("ft-sel-copy", "Copy path", true, () => this.openManyMenu(true)))
      .child(
        div()
          .id("ft-sel-clear")
          .size(24)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(6)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .tooltip("Clear selection (Esc)")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            this.clearSelection(true);
            cx.notify();
          })
          .child(svg(UI("x")).size(16).text_color(t.muted)),
      );
  }

  row(r, t, R, _now) {
    if (r.edit) return editRow(this, r, t, R, { P, ROW, MSG, UI, iconOf, codeFont });
    const { rel, e, depth, open } = r,
      g = this.git;
    const status = g.status.get(rel) ?? (this.underUntracked(rel) ? "A" : null);
    const ignored = !status && this.isIgnored(rel);
    const gc = gitColor(t, status),
      hidden = e.name.startsWith(".");
    const nameColor = ignored ? t.dim : (gc ?? (hidden ? t.muted : t.foreground));
    const loc = !e.dir ? g.diff.get(rel) : null,
      counts = e.dir ? g.counts.get(rel) : null;
    const meta = this.showSize
      ? e.dir
        ? this.sizes.has(rel)
          ? formatSize(this.sizes.get(rel))
          : "…"
        : formatSize(e.size)
      : !e.dir && !loc && this.width > 250
        ? stamp(e.mtime)
        : "";
    const selected = this.sel.has(rel);
    // The tooltip says only what the row doesn't (docs/REQUIREMENTS.md §2.5, UI-LESSONS L20): the
    // status in words (the row shows it by color), a folder's contents and totals (a folder row
    // shows neither), the time when the row isn't showing it, and the path only if the name is cut off.
    const held = counts
      ? [
          [counts[0], "new"],
          [counts[1], "modified"],
          [counts[2], "deleted"],
        ]
          .filter(([n]) => n)
          .map(([n, w]) => `${grouped(n)} ${w}`)
      : [];
    const sum = e.dir ? g.diff.get(rel) : null;
    const side =
      (meta ? meta.length * CHAR + P.treeGap : 0) + (loc?.[0] ? String(loc[0]).length * CHAR + 10 : 0) + (loc?.[1] ? String(loc[1]).length * CHAR + 10 : 0);
    const room = this.width - 2 * (P.inset + P.rowPx) - depth * P.indent - P.chevron - P.fileIcon - 2 * P.treeGap - side;
    const tip = [
      e.name.length * 7.8 > room ? rel : "",
      ...(e.dir
        ? [...held, sum?.[0] || sum?.[1] ? `+${grouped(sum[0] ?? 0)} −${grouped(sum[1] ?? 0)}` : ""]
        : [
            (status ? GIT_WORD[status][0].toUpperCase() + GIT_WORD[status].slice(1) : undefined) ?? (ignored ? "Ignored by Git" : ""),
            meta && !this.showSize ? "" : e.mtime ? `Changed ${fullStamp(e.mtime)}` : "",
          ]),
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      h_flex()
        .id(`ft-${rel}`)
        .h(P.tree)
        .flex_none()
        .relative()
        .pl(P.rowPx + depth * P.indent)
        .pr(P.rowPx)
        .gap(P.treeGap)
        .items_center()
        .rounded(P.radius)
        .when(!this.drag?.active, (el) => el.cursor_pointer())
        .when(Boolean(tip), (el) => el.tooltip(tip))
        .when(selected, (el) => el.bg(t.selected))
        .when(!selected, (el) => el.hover((s) => s.bg(t.hover)))
        .when(this.ringed(rel), (el) => el.child(this.ring(t, Math.min(R, 4))))
        // The drop target folder: a 1px accent outline on the selection's rectangle (drag-move.js).
        .when(this.isDragTarget(rel), (el) => el.child(div().absolute().inset_0().rounded(P.radius).border_1().border_color(t.accent)))
        .children(
          Array.from({ length: depth }, (_, d) =>
            div()
              .absolute()
              .left(P.rowPx + d * P.indent + P.chevron / 2)
              .top(0)
              .bottom(0)
              .w(1)
              .bg(t.border),
          ),
        )
        .child(
          e.dir
            ? svg(UI(`caret-${open ? "down" : "right"}`))
                .size(12)
                .flex_none()
                .text_color(t.dim)
            : div().w(12).flex_none(),
        )
        .child(
          image(iconOf(this.fileIcons, rel, e.dir, open, settings().dark !== false))
            .size(16)
            .flex_none(),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .font_family(codeFont())
            .text_color(nameColor)
            .when(status === "D" && !e.dir, (el) => el.line_through())
            .child(e.name + (e.link ? " ↪" : "")),
        )
        .when(Boolean(meta), (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(meta)))
        .when(Boolean(loc?.[0]), (el) => el.child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${loc[0]}`)))
        .when(Boolean(loc?.[1]), (el) => el.child(div().flex_none().text_size(11).text_color(t.ansi1).child(`−${loc[1]}`)))
        .when(this.statusLetter && !e.dir && Boolean(status), (el) =>
          el.child(div().flex_none().w(10).text_size(P.secondary).font_semibold().text_color(gc).child(status)),
        )
        .when(!counts && !status && ignored, (el) => el.child(div().flex_none().w(10).text_size(11).text_color(t.dim).child("⊘")))
    );
  }

  // Branch, totals, a bar of modified / new / deleted, and its legend (§2.9, §4.3a).
  summary(t) {
    const g = this.git;
    if (!g.top)
      return h_flex()
        .h(P.list)
        .flex_none()
        .px(P.px)
        .gap(6)
        .items_center()
        .text_size(P.secondary)
        .text_color(t.dim)
        .border_b(1)
        .border_color(t.border)
        .child(
          div()
            .truncate()
            .child(this.root ? "± no git repo · git status starts after git init" : ""),
        );
    const totals = g.diff.get("") ?? [0, 0];
    const c = g.counts.get("") ?? [0, 0, 0],
      total = c[0] + c[1] + c[2];
    const parts = [
      [c[0], gitColor(t, "A"), "new", "A"],
      [c[1], gitColor(t, "M"), "modified", "M"],
      [c[2], gitColor(t, "D"), "deleted", "D"],
    ].filter(([n]) => n > 0);
    const totalTexts = [totals[0] ? `+${grouped(totals[0])}` : "", totals[1] ? `−${grouped(totals[1])}` : ""].filter(Boolean);
    const fit = summaryFit(parts, totalTexts, this.width - 2 * P.px);
    const short = fit.letters || !fit.totals;
    const countsText = parts.map(([n, , word]) => `${grouped(n)} ${word}`).join(" · ");
    const full = [countsText, totalTexts.join(" ")].filter(Boolean).join(" · ");
    const room = Math.max(40, this.width - 2 * P.px - 2 * (parts.length - 1));
    // §2.9: no branch here (the sidebar row and the status bar show it); the counts, the totals, the bar.
    // Clicking the summary opens Git's Changes view (§2.9 "摘要可以点"): the same switch as the Git button.
    return v_flex()
      .id("ft-summary")
      .flex_none()
      .pb(6)
      .border_b(1)
      .border_color(t.border)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip([short ? full : "", "Open Changes"].filter(Boolean).join(" · "))
      .on_click((_e, _cx) => {
        run("layout.select", { stack: "panel-body", child: "changes" });
        run("awsome-changes.changes");
      })
      .child(
        h_flex()
          .h(P.list)
          .px(P.px)
          .gap(10)
          .items_center()
          .text_size(P.secondary)
          .text_color(t.muted)
          .when(!total, (el) => el.child(div().child("clean")))
          .children(
            parts.map(([n, color, word, letter]) =>
              h_flex()
                .flex_none()
                .gap(3)
                .items_center()
                .child(div().text_color(color).child(grouped(n)))
                .child(fit.letters ? letter : word),
            ),
          )
          .child(div().flex_1())
          .when(fit.totals && Boolean(totals[0]), (el) =>
            el.child(
              div()
                .flex_none()
                .text_color(t.ansi2)
                .child(`+${grouped(totals[0])}`),
            ),
          )
          .when(fit.totals && Boolean(totals[1]), (el) =>
            el.child(
              div()
                .flex_none()
                .text_color(t.ansi1)
                .child(`−${grouped(totals[1])}`),
            ),
          ),
      )
      .child(
        total
          ? h_flex()
              .mx(P.px)
              .h(2)
              .gap(1)
              .children(
                parts.map(([n, color]) =>
                  div()
                    .h_full()
                    .w(Math.max(3, (room * n) / total))
                    .bg(color),
                ),
              )
          : div().mx(P.px).h(2).bg(t.raised),
      );
  }

  footer(t) {
    if (!this.cursor) return null;
    return h_flex()
      .h(24)
      .flex_none()
      .px(10)
      .gap(8)
      .items_center()
      .text_size(11)
      .border_t(1)
      .border_color(t.border)
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(this.cursor));
  }

  renderAsk() {
    const close = () => closeOverlay(props().overlay);
    const text = sendAsk(this.ask.abs);
    const yes = (cx) => {
      close();
      sendToAgent(cx, this.ask.abs);
    };
    return div()
      .size_full()
      .track_focus(this.handle)
      .on_key_down((ev, cx) => {
        if (confirmKey(ev.key, () => yes(cx), close)) cx.stop_propagation();
      })
      .child(confirmView({ id: `${NAME}-send`, ...text, onConfirm: yes, onCancel: close, mono: codeFont() }));
  }

  renderMenu(_cx) {
    const entries = menuEntries(this.menu, this);
    const close = () => closeOverlay(props().overlay);
    const run = (e, cx) => {
      close();
      e.run(cx);
    };
    return div()
      .size_full()
      .track_focus(this.handle)
      .on_key_down((ev, cx) => {
        const next = menuKey(entries, this.at, ev.key, (e) => run(e, cx), close);
        if (next === null) return;
        this.at = next;
        cx.stop_propagation();
        cx.notify();
      })
      .child(menuView({ id: "ft-menu", entries, at: this.at, run }));
  }

  // The confirmation for Move to Trash. Confirm hands the work back to the tree (handOff).
  renderTrash() {
    const close = () => closeOverlay(props().overlay);
    const { root, rels } = this.trash;
    const yes = (_cx) => {
      close();
      setShared(`${NAME}.op`, { kind: "trashNow", root, paths: rels, forget: Boolean(this.forget), n: Date.now() });
    };
    return div()
      .size_full()
      .track_focus(this.handle)
      .on_key_down((ev, cx) => {
        if (confirmKey(ev.key, () => yes(cx), close)) cx.stop_propagation();
      })
      .child(
        confirmView({
          id: `${NAME}-trash`,
          ...trashAsk(rels),
          dontAsk: Boolean(this.forget),
          onToggle: (cx) => {
            this.forget = !this.forget;
            cx.notify();
          },
          onConfirm: yes,
          onCancel: close,
          mono: codeFont(),
        }),
      );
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
            btn("ft-size", ic("ruler"), this.showSize ? "Show dates" : "Show sizes", Boolean(this.showSize), (cx) => {
              this.showSize = !this.showSize;
              this.savePrefs();
              this.syncSizeTimer(cx);
            }),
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
        if (Math.abs(size.width - this.width) > 4) {
          this.width = size.width;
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
          .mx(6)
          .my(4)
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

Object.assign(FileTree.prototype, entryMethods, dataMethods, searchMethods, dragMethods);

export default FileTree;
