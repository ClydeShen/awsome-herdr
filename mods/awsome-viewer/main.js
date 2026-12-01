// Awsome Viewer: a file in a centre tab, or the preview column beside the chat, and the dialog an
// editor asks a question in. One class plays each role, one copy per use; shared("awsome-viewer.*")
// connects them. The class is built from:
//   files/file-icons.js   Awsome Icons' pictures, when it's installed
//   files/drafts.js       unsaved edits, kept when a tab closes
//   files/paths.js        the folder a file's watch is on
//   actions/open.js       the registry of viewer tabs, and opening a file in one
//   actions/outside.js    code editors, and running them on a file
//   actions/zoom.js       the preview column's zoom
//   actions/menus.js      the "Open in" popup
//   views/viewer.js       the file view and editor
//   views/ask.js          the dialog
// files/model.js says what the data means; views/ui.js holds every look but the token
// colours: syntax.js colours the file view's code, and Awsome Changes has the same file.
import { View } from "gpui-kit";
import { ScrollHandle } from "gpui-base";
import { appHome, checking, exec, nextCommand, props, setShared, shared, watchFolder, window } from "herdr";
import { zoomOut } from "./actions/zoom.js";
import { loadSettings, duration } from "./settings.js";
import { followFileIcons } from "./files/file-icons.js";
import { pickCleanupListing } from "./files/shell.js";
import { openMethods, viewerEntries } from "./actions/open.js";
import { outsideMethods } from "./actions/outside.js";
import { menuMethods } from "./actions/menus.js";
import { viewerMethods } from "./views/viewer.js";
import { viewerFileMethods } from "./views/viewer-file.js";
import { viewerStatusMethods } from "./views/viewer-status.js";
import { viewerEditorMethods } from "./views/viewer-editor.js";
import { viewerSaveMethods } from "./views/viewer-save.js";
import { viewerChromeMethods } from "./views/viewer-chrome.js";
import { viewerCodeMethods } from "./views/viewer-code.js";
import { viewerPreviewMethods } from "./views/viewer-preview.js";
import { viewerGotoMethods } from "./views/viewer-goto.js";
import { viewerAiEditMethods } from "./views/viewer-ai-edit.js";
import { askMethods, ANSWER } from "./views/ask.js";
import { pruneDrafts, writeDraft } from "./files/drafts.js";
import { createLru } from "./files/cache.js";
import { folderOf, samePath } from "./files/paths.js";

const DEFAULT_SETTINGS = {
  refresh: { file: "2s" },
  editors: [],
  gutter: false,
  markdown: "code",
  wrap: "markdown",
  trimTrailingWhitespace: false,
  insertFinalNewline: false,
};
const CLEANUP_KEY = "awsome-viewer.cleanup";
const CLEANUP_OVERFLOW = "awsome-viewer.cleanupOverflow";
const CLEANUP_GENERATION = "awsome-viewer.cleanupGeneration";
const CLEANUP_LIMIT = 256;
const CLEANUP_DELAY_MS = 10000;
const CLEANUP_BATCH = 32;
const CACHE_COPY = /^mods\/awsome-viewer\/\.cache\/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/;
const SWEEP_COPY = /^v[a-z0-9]+(?:-m\d+)?-(?:\d+|[0-9a-f]{16})-\d+\.(?:png|jpe?g|gif|webp|bmp|svg)(?:\.part)?$/i;
// Shared by every copy on purpose (RULES.md R1.2 allows module data, not per-copy state): the
// image cache is one folder for all viewer copies, so one cleanup worker runs at a time and the
// copies that still show a cached image are known to all of them. Like the official Files mod's
// module-level `scans` cache (herdr-app defaults/mods/files/main.js).
let cleanupWorker = null;
const cacheOwners = new Set();
const cleanupProtectedOwners = new Set();

class AwsomeViewer extends View {
  init(given, cx) {
    const p = props() ?? given ?? {};
    this.mode = p.mode ?? "viewer";
    // The layout's preview column: a viewer with no tab of its own (views/viewer.js SLOT).
    if (this.mode === "slot") {
      this.mode = "viewer";
      this.slot = true;
      p.viewer = "slot";
    }
    // Under `herdr-app check` nothing starts: no helper and no process (RULES.md R1.13).
    if (checking()) return;
    // A question from an editor (views/ask.js), drawn as a dialog.
    if (this.mode === "ask") {
      this.askFor = p.ask;
      this.askFocus = cx.focus_handle();
      this.askFocus.focus();
      return;
    }
    // Any other copy, or one opened with no props, is a viewer; with no file it says so.
    this.mode = "viewer";
    this.menuFocus = cx.focus_handle();
    // Awsome Tabs draws this on a file's tab.
    setShared("mod-icons", {
      ...shared("mod-icons"),
      "awsome-viewer": "mods/awsome-viewer/icons/file.svg",
    });
    followFileIcons(this, cx, { watch: Boolean(this.slot) });
    return this.initViewer(p, cx);
  }

  initViewer(p, cx) {
    // Set first: pruneViewers (actions/open.js) waits a while after it, so a restart keeps its tabs.
    this.startedAt = Date.now();
    this.viewerId = p.viewer;
    if (this.viewerId) cacheOwners.add(this.viewerId);
    // A tab registers itself with what it was opened with (the requester's tab.new props). A restart
    // finds its entry already there and keeps it.
    if (this.viewerId && !this.slot && p.file && !viewerEntries()[this.viewerId])
      this.setViewer(this.viewerId, { space: p.space, file: p.file, preview: p.preview, tab: null, others: p.others, at: p.at, goto: p.goto ?? null });
    this.viewerSpace = p.space;
    this.viewerFile = p.file;
    this.lastStatusClickAt = shared("awsome-statusline.click")?.at ?? 0;
    this.gutterOn = DEFAULT_SETTINGS.gutter;
    this.markdownDefault = DEFAULT_SETTINGS.markdown;
    this.wrapSetting = DEFAULT_SETTINGS.wrap;
    this.trimOnSave = DEFAULT_SETTINGS.trimTrailingWhitespace;
    this.finalNewlineOnSave = DEFAULT_SETTINGS.insertFinalNewline;
    this.hunks = [];
    this.openHunks = new Set();
    // The preview's position, so an `#anchor` link can scroll it. A handle must be made here.
    this.previewScroll = ScrollHandle.new();
    this.fileCache = createLru(12);
    this.initAiEdit(cx);
    // The preview column's own focus, for when it shows no editor (docs/REQUIREMENTS.md 4.4b).
    if (this.slot) this.slotFocus = cx.focus_handle();
    // A zoom doesn't outlive the column: after a restart, a layout switch or a reload the blocks
    // it hid come back.
    if (this.slot) zoomOut();
    // The file is re-read when its folder changes (watchFiles), on refocus, and as a safety net
    // (refreshFileIfDue). filePollMs is the refresh setting, set once the settings are read.
    this.filePollMs = 2000;
    this.watchFiles(cx);
    cx.timer.every(500, (cx) => this.refreshFileIfDue(cx));
    // Keys from keys.json's "mod:awsome-viewer" section (docs/REQUIREMENTS.md section 4.8). Every
    // shown viewer hears them; the one whose editor has the keyboard acts.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (this.closed) continue;
        // pane.go onto the preview column (mod.json "focusable"); a tab's viewer is a pane.
        if (command === "focus") {
          if (this.slot) this.takeFocus(cx);
          continue;
        }
        if (!this.editorFocused) continue;
        this.runCommand(command, cx);
      }
    });
    // Drafts untouched for 30 days go, once per Herdr start: the shared flag starts over with Herdr.
    if (!shared("awsome-viewer.pruned")) {
      setShared("awsome-viewer.pruned", true);
      cx.spawn(() => pruneDrafts());
    }
    cx.spawn(async (cx) => {
      const { settings, problems } = await loadSettings("awsome-viewer", DEFAULT_SETTINGS);
      for (const problem of problems) console.warn(`awsome-viewer mod.json settings: ${problem}`);
      this.markdownDefault = settings.markdown === "preview" ? "preview" : "code";
      this.wrapSetting = settings.wrap;
      this.trimOnSave = Boolean(settings.trimTrailingWhitespace);
      this.finalNewlineOnSave = Boolean(settings.insertFinalNewline);
      // The setting only decides the first state, so an open editor is brought to it once here.
      if (this.code && this.wraps(this.file) !== this.wrapped) this.toggleWrap();
      cx.notify();
      // A view is made for one way of drawing (folding can't change once it's made), so a
      // setting other than the default starts the file over the other way.
      if (Boolean(settings.gutter) !== this.gutterOn) {
        this.gutterOn = Boolean(settings.gutter);
        this.hunks = [];
        this.code?.release();
        this.code = null;
        this.text = undefined;
        this.readFile(cx);
      }
      this.filePollMs = Math.max(500, duration(settings.refresh.file, 2000));
      // Once per Herdr start, as the settings allow: the editors found stay in shared state, which
      // "Open in" reads. The list is marked as taken before the search, so copies starting together search once.
      if (shared("awsome-viewer.editors") == null) {
        setShared("awsome-viewer.editors", []);
        // String entries are macOS app IDs (dev.zed.Zed); objects with a bundle or exe are kept as they are.
        const extra = (Array.isArray(settings.editors) ? settings.editors : [])
          .map((e) => (typeof e === "string" ? { name: e.split(".").pop(), bundle: e } : e))
          .filter((e) => e && typeof e === "object" && (e.bundle || e.exe));
        this.findEditors(cx, extra);
      }
    });
  }

  // Local files are watched by folder, as Files does (docs/RULES.md R4.1-R4.4): one loop
  // waits on the folder of the shown file, and re-checks which folder that is after each result.
  // With no local file, or a folder that can't be watched, the loop waits for fileWakeUp().
  watchFiles(cx) {
    cx.spawn(async () => {
      for (;;) {
        if (this.closed) return;
        const folder = this.fileWatchFolder();
        if (!folder || this.fileWatchFailed) {
          await new Promise((resolve) => {
            this.fileWakeUp = resolve;
          });
          continue;
        }
        this.watchedFolder = folder;
        const pending = (this.fileWatch = watchFolder(folder));
        let paths;
        try {
          paths = await pending;
        } catch {
          this.fileWatchFailed = true;
          continue;
        }
        if (this.file && paths.some((p) => samePath(p, this.file.path))) this.fileDirty = true;
      }
    });
  }

  fileWatchFolder() {
    return this.file && !this.file.on ? folderOf(this.file.path) : "";
  }

  // The shown file moved to another folder, or stopped being local: the pending watch lets go
  // (cancel resolves it with []), and the loop starts on the new folder.
  syncFileWatch() {
    const folder = this.fileWatchFolder();
    if (folder === this.watchedFolder) return;
    this.watchedFolder = folder;
    this.fileWatch?.cancel?.();
    this.fileWakeUp?.();
  }

  // Every 500 ms. An inactive window is left alone (R3.5, R3.8). Coming back to it, a change in the
  // watched folder, or a poll that is due, reads the file again. A local file that is watched is
  // polled only as a safety net (10 s); a remote one, or one that can't be watched, every filePollMs.
  refreshFileIfDue(cx) {
    const active = window()?.active !== false;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    this.syncFileWatch();
    if (refocused) this.fileDirty = true;
    if (!active) return;
    if (this.slot) this.syncSlotSpace(cx);
    if (this.slot && !this.slotShown()) return;
    // A read still in flight keeps the mark, so the change is picked up on the next tick.
    if (this.reading || this.diffing) return;
    const now = Date.now();
    const poll = this.file?.on || this.fileWatchFailed ? this.filePollMs : 10000;
    if (!this.fileDirty && now < (this.filePollAt ?? 0)) return;
    this.fileDirty = false;
    this.filePollAt = now + poll;
    this.readFile(cx);
    this.readHunks(cx);
  }

  // A closing tab takes its copies of images with it, and any copy still being made when it
  // closes goes as soon as it's done. Pictures from the web stay: every tab shares them, and
  // they're downloaded again after a day.
  async close() {
    // Esc and Herdr's own closing don't pass through the dialog's buttons: closing is "Cancel".
    if (this.mode === "ask") {
      if (!this.answered) setShared(ANSWER, { viewer: this.askFor.viewer, at: this.askFor.at, choice: "cancel" });
      return;
    }
    // Everything that doesn't wait comes first: cleanup has 250 ms, and an unfinished await is
    // cancelled. Unsaved edits are read now and written after any draft write already running.
    const draft =
      this.mode === "viewer" && this.dirty() ? { file: this.file, raw: this.deleted ? null : this.raw, text: this.code.value(), eol: this.eol } : null;
    // Its items leave the status bar with it.
    if (this.mode === "viewer" && this.isActive()) this.writeStatus(null, []);
    this.closed = true;
    this.resetAiEdit();
    this.stopCursorWatch();
    this.draftTimer?.cancel();
    this.draftTimer = null;
    this.stopWakes();
    if (cleanupWorker?.owner === this) cleanupWorker = null;
    this.watchRequest?.cancel?.();
    this.watchRequest = null;
    this.fileWatch?.cancel?.();
    this.fileWatch = null;
    this.fileWakeUp?.();
    if (this.imageReading || this.markdownLocalPending?.size) this.markCleanupPending(true);
    cacheOwners.delete(this.viewerId);
    if (cleanupProtectedOwners.delete(this.viewerId)) this.markCleanupPending(false);
    const copies = [...new Set([this.imageCopy, ...(this.imageCopies ?? []), ...(this.markdownCopies?.values() ?? [])])].filter(
      (c) => c && !c.startsWith("mods/awsome-viewer/.cache/web-"),
    );
    this.queueCleanup(copies);
    const drafted = draft && this.draftWork(() => writeDraft(draft.file, { raw: draft.raw, text: draft.text, eol: draft.eol }));
    const [dropped] = await Promise.all([this.dropCopies(copies), drafted]);
    if (dropped) {
      this.imageCopies?.clear();
      this.imageCopy = null;
      const queue = shared(CLEANUP_KEY);
      if (Array.isArray(queue))
        setShared(
          CLEANUP_KEY,
          queue.filter((path) => !copies.includes(path)),
        );
    }
  }

  queueCleanup(copies) {
    const queue = shared(CLEANUP_KEY);
    const previous = Array.isArray(queue) ? queue.filter((path) => typeof path === "string" && CACHE_COPY.test(path)) : [];
    const all = [...new Set([...previous, ...copies.filter((path) => CACHE_COPY.test(path))])];
    if (all.length > CLEANUP_LIMIT) this.markCleanupPending(false);
    setShared(CLEANUP_KEY, all.slice(0, CLEANUP_LIMIT));
  }

  markCleanupPending(wait) {
    setShared(CLEANUP_GENERATION, (Number(shared(CLEANUP_GENERATION)) || 0) + 1);
    setShared(CLEANUP_OVERFLOW, true);
    if (wait) setShared("awsome-viewer.cleanupNotBefore", Math.max(Number(shared("awsome-viewer.cleanupNotBefore")) || 0, Date.now() + 15000));
  }

  releaseCacheOwner() {
    cacheOwners.delete(this.viewerId);
  }

  // The owners that keep their copies, and the copies of the queue that may go now.
  cleanupWork(queue) {
    const viewers = shared("awsome-viewer.viewers") ?? {};
    const active = [...Object.keys(viewers), ...cacheOwners];
    if (this.mode === "viewer" && this.viewerId) active.push(this.viewerId);
    const batch = (Array.isArray(queue) ? queue : [])
      .filter((path) => typeof path === "string" && CACHE_COPY.test(path) && !active.some((id) => path.startsWith(`mods/awsome-viewer/.cache/${id}-`)))
      .slice(0, CLEANUP_BATCH);
    return { active, batch };
  }

  // What retryCleanup would do now, without doing it: null when nothing (a finishing worker
  // notifies, so this is asked again), "now", or the ms to wait out its cooldowns (a one-shot timer).
  cleanupDue() {
    if (this.closed || cleanupWorker) return null;
    const queue = shared(CLEANUP_KEY);
    if (Array.isArray(queue) && queue.length > CLEANUP_LIMIT) return "now";
    const overflow = shared(CLEANUP_OVERFLOW) === true;
    if (!Array.isArray(queue) && !overflow) return null;
    if (!overflow && !this.cleanupWork(queue).batch.length) return null;
    const gate = Math.max(this.cleanupNext ?? 0, Number(shared("awsome-viewer.cleanupNotBefore")) || 0);
    return Date.now() < gate ? gate - Date.now() : "now";
  }

  retryCleanup(cx) {
    if (this.closed) return;
    let queue = shared(CLEANUP_KEY);
    if (Array.isArray(queue) && queue.length > CLEANUP_LIMIT) {
      this.queueCleanup([]);
      queue = shared(CLEANUP_KEY);
    }
    if (this.cleanupDue() !== "now") return;
    const overflow = shared(CLEANUP_OVERFLOW) === true;
    const { active, batch } = this.cleanupWork(queue);
    if (!batch.length && !overflow) return;
    this.cleanupNext = Date.now() + CLEANUP_DELAY_MS;
    const worker = { owner: this };
    cleanupWorker = worker;
    cx.spawn(async (cx) => {
      try {
        if (batch.length) {
          const failed = [];
          for (const path of batch) {
            const owners = [...cacheOwners, ...Object.keys(shared("awsome-viewer.viewers") ?? {})];
            if (cleanupWorker !== worker) return;
            if (owners.some((id) => path.startsWith(`mods/awsome-viewer/.cache/${id}-`)) || !(await this.dropCopies([path]))) failed.push(path);
            if (cleanupWorker !== worker) return;
          }
          const latest = shared(CLEANUP_KEY);
          if (Array.isArray(latest)) {
            setShared(
              CLEANUP_KEY,
              latest.filter((path) => !batch.includes(path)),
            );
            this.queueCleanup(failed);
          }
        }
        if (overflow && Date.now() >= (Number(shared("awsome-viewer.cleanupNotBefore")) || 0)) await this.sweepCleanup(active, worker);
      } finally {
        if (cleanupWorker === worker) cleanupWorker = null;
        // A queue left over (a cooldown, or more than one batch) is asked for again on this redraw.
        cx.notify();
      }
    });
  }

  async sweepCleanup(active, worker) {
    const generation = Number(shared(CLEANUP_GENERATION)) || 0;
    if (this.cleanupGeneration !== generation) {
      this.cleanupGeneration = generation;
      this.cleanupOffset = 0;
      this.cleanupSawCopies = false;
      this.cleanupSawProtected = false;
      this.cleanupConfirmEmpty = false;
    }
    const offset = this.cleanupOffset ?? 0;
    const { program, args } = pickCleanupListing(`${appHome()}/mods/awsome-viewer/.cache`, offset, window()?.platform);
    const result = await exec(program, args, {}).catch(() => null);
    if (
      cleanupWorker !== worker ||
      result?.code !== 0 ||
      generation !== (Number(shared(CLEANUP_GENERATION)) || 0) ||
      Date.now() < (Number(shared("awsome-viewer.cleanupNotBefore")) || 0)
    )
      return;
    const viewers = shared("awsome-viewer.viewers") ?? {};
    active = [...new Set([...active, ...Object.keys(viewers), ...cacheOwners])];
    for (const id of cleanupProtectedOwners) if (!active.includes(id)) cleanupProtectedOwners.delete(id);
    const fields = result.stdout.split("\0");
    const count = (fields.length - 1) / 2;
    const consumed = Math.min(count, CLEANUP_BATCH);
    const names = [];
    for (let i = 0; i < consumed * 2; i += 2) {
      const name = fields[i + 1];
      if (fields[i] !== "f" || !SWEEP_COPY.test(name)) continue;
      const owners = active.filter((id) => name.startsWith(`${id}-`));
      if (owners.length) {
        this.cleanupSawProtected = true;
        for (const id of owners) cleanupProtectedOwners.add(id);
      } else names.push(`mods/awsome-viewer/.cache/${name}`);
    }
    let removed = 0;
    if (names.length) {
      this.cleanupSawCopies = true;
      this.cleanupConfirmEmpty = false;
      for (const path of names) {
        if (cleanupWorker !== worker || generation !== (Number(shared(CLEANUP_GENERATION)) || 0)) return;
        const owners = [...cacheOwners, ...Object.keys(shared("awsome-viewer.viewers") ?? {})];
        const protectedBy = owners.filter((id) => path.startsWith(`mods/awsome-viewer/.cache/${id}-`));
        if (protectedBy.length) {
          this.cleanupSawProtected = true;
          for (const id of protectedBy) cleanupProtectedOwners.add(id);
        } else {
          if (await this.dropCopies([path])) removed++;
          if (cleanupWorker !== worker || generation !== (Number(shared(CLEANUP_GENERATION)) || 0)) return;
        }
      }
    }
    if (count > consumed) this.cleanupOffset = offset + consumed - removed;
    else {
      this.cleanupOffset = 0;
      if (!this.cleanupSawCopies && !this.cleanupSawProtected && !shared(CLEANUP_KEY)?.length) {
        if (
          this.cleanupConfirmEmpty &&
          generation === (Number(shared(CLEANUP_GENERATION)) || 0) &&
          Date.now() >= (Number(shared("awsome-viewer.cleanupNotBefore")) || 0)
        )
          setShared(CLEANUP_OVERFLOW, false);
        else this.cleanupConfirmEmpty = true;
      } else this.cleanupConfirmEmpty = false;
      this.cleanupSawCopies = false;
      this.cleanupSawProtected = false;
    }
  }

  render(cx) {
    if (this.mode === "ask") return this.askView();
    this.follow(cx);
    return this.viewerView(cx);
  }
}

Object.assign(
  AwsomeViewer.prototype,
  openMethods,
  outsideMethods,
  menuMethods,
  viewerMethods,
  viewerFileMethods,
  viewerStatusMethods,
  viewerEditorMethods,
  viewerSaveMethods,
  viewerChromeMethods,
  viewerCodeMethods,
  viewerPreviewMethods,
  viewerGotoMethods,
  viewerAiEditMethods,
  askMethods,
);

export default AwsomeViewer;
