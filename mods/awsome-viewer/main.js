import { View } from "gpui-kit";
import { ScrollHandle } from "gpui-base";
import { appHome, checking, exec, nextCommand, props, setShared, shared, watchFolder, window } from "herdr";
import { zoomOut } from "./actions/zoom.js";
import { loadSettings, duration } from "./settings.js";
import { followFileIcons, stopFileIcons } from "./files/file-icons.js";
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
const SWEEP_COPY = /^v[a-z0-9]+(?:-m\d+)?-(?:\d+|[0-9a-f]{16})-\d+\.(?:png|jpe?g|gif|webp|bmp|svg)(?:\.part)?$/i;

let cleanupRunning = false;
let cleanupDirty = true;
const cacheOwners = new Set();

class AwsomeViewer extends View {
  init(given, cx) {
    const p = props() ?? given ?? {};
    this.mode = p.mode ?? "viewer";

    if (this.mode === "slot") {
      this.mode = "viewer";
      this.slot = true;
      p.viewer = "slot";
    }

    if (checking()) return;

    if (this.mode === "ask") {
      this.askFor = p.ask;
      this.askFocus = cx.focus_handle();
      this.askFocus.focus();
      return;
    }

    this.mode = "viewer";
    this.menuFocus = cx.focus_handle();

    const modIcons = shared("mod-icons");
    if (modIcons?.["awsome-viewer"] !== "mods/awsome-viewer/icons/file.svg") {
      setShared("mod-icons", {
        ...modIcons,
        "awsome-viewer": "mods/awsome-viewer/icons/file.svg",
      });
    }
    followFileIcons(this, cx, { watch: Boolean(this.slot) });
    return this.initViewer(p, cx);
  }

  initViewer(p, cx) {
    this.startedAt = Date.now();
    this.viewerId = p.viewer;
    if (this.viewerId) cacheOwners.add(this.viewerId);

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
    this.viewerViewportWidth = 600;
    this.editorScrollX = 0;
    this.linesScrollX = 0;
    this.aiScrollX = 0;
    this.hScrollDrag = null;
    this.hScrollHover = false;

    this.previewScroll = ScrollHandle.new();
    this.fileCache = createLru(12);
    this.initAiEdit(cx);

    if (this.slot) this.slotFocus = cx.focus_handle();

    if (this.slot) zoomOut();

    this.filePollMs = 2000;
    this.watchFiles(cx);
    this.scheduleFilePoll(cx);

    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (this.closed) continue;

        if (command === "focus") {
          if (this.slot) this.takeFocus(cx);
          continue;
        }
        if (!this.editorFocused) continue;
        this.runCommand(command, cx);
      }
    });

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

      if (this.code && this.wraps(this.file) !== this.wrapped) this.toggleWrap();
      cx.notify();

      if (Boolean(settings.gutter) !== this.gutterOn) {
        this.gutterOn = Boolean(settings.gutter);
        this.hunks = [];
        this.code?.release();
        this.code = null;
        this.text = undefined;
        this.readFile(cx);
      }
      this.filePollMs = Math.max(500, duration(settings.refresh.file, 2000));

      if (shared("awsome-viewer.editors") == null) {
        setShared("awsome-viewer.editors", []);

        const extra = (Array.isArray(settings.editors) ? settings.editors : [])
          .map((e) => (typeof e === "string" ? { name: e.split(".").pop(), bundle: e } : e))
          .filter((e) => e && typeof e === "object" && (e.bundle || e.exe));
        this.findEditors(cx, extra);
      }
    });
  }

  watchFiles(cx) {
    cx.spawn(async (cx) => {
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
        if (this.file && paths.some((p) => samePath(p, this.file.path))) {
          if (window()?.active === false) this.fileDirty = true;
          else this.reloadFile(cx);
        }
      }
    });
  }

  fileWatchFolder() {
    return this.file && !this.file.on ? folderOf(this.file.path) : "";
  }

  syncFileWatch() {
    const folder = this.fileWatchFolder();
    if (folder === this.watchedFolder) return;
    this.watchedFolder = folder;
    this.fileWatch?.cancel();
    this.fileWakeUp?.();
  }

  reloadFile(cx) {
    if (this.closed || window()?.active === false) return;
    if (this.slot && !this.slotShown()) return;
    if (this.reading || this.diffing || this.imageReading) {
      this.fileDirty = true;
      return;
    }
    this.fileDirty = false;
    this.readFile(cx);
    this.readHunks(cx);
  }

  scheduleFilePoll(cx) {
    this.filePollTimer?.cancel();
    const delay = this.file?.on || this.fileWatchFailed ? this.filePollMs : 10000;
    this.filePollTimer = cx.timer.after(delay, (cx) => {
      this.filePollTimer = null;
      if (this.closed) return;
      this.reloadFile(cx);
      this.scheduleFilePoll(cx);
    });
  }

  async close() {
    if (this.mode === "ask") {
      if (!this.answered) setShared(ANSWER, { viewer: this.askFor.viewer, at: this.askFor.at, choice: "cancel" });
      return;
    }

    const draft =
      this.mode === "viewer" && this.dirty() ? { file: this.file, raw: this.deleted ? null : this.raw, text: this.code.value(), eol: this.eol } : null;

    if (this.mode === "viewer" && this.isActive()) this.writeStatus(null, []);
    this.closed = true;
    this.resetAiEdit();
    this.stopCursorWatch();
    this.draftTimer?.cancel();
    this.draftTimer = null;
    this.filePollTimer?.cancel();
    this.filePollTimer = null;
    this.stopWakes();
    stopFileIcons(this);
    this.fileWatch?.cancel();
    this.fileWatch = null;
    this.fileWakeUp?.();
    if (this.imageReading || this.markdownLocalPending?.size) cleanupDirty = true;
    cacheOwners.delete(this.viewerId);
    const copies = [...new Set([this.imageCopy, ...(this.imageCopies ?? []), ...(this.markdownCopies?.values() ?? [])])].filter(
      (c) => c && !c.startsWith("mods/awsome-viewer/.cache/web-"),
    );
    const drafted = draft && this.draftWork(() => writeDraft(draft.file, { raw: draft.raw, text: draft.text, eol: draft.eol }));
    const [dropped] = await Promise.all([this.dropCopies(copies), drafted]);
    if (dropped) {
      this.imageCopies?.clear();
      this.imageCopy = null;
    } else if (copies.length) {
      cleanupDirty = true;
    }
  }

  queueCleanup(copies) {
    if (copies?.length) cleanupDirty = true;
  }

  releaseCacheOwner() {
    cacheOwners.delete(this.viewerId);
  }

  cacheSweepNeeded() {
    return !this.closed && !cleanupRunning && cleanupDirty;
  }

  sweepCache(cx) {
    if (!this.cacheSweepNeeded()) return;
    cleanupRunning = true;
    cleanupDirty = false;
    cx.spawn(async (cx) => {
      try {
        const { program, args } = pickCleanupListing(`${appHome()}/mods/awsome-viewer/.cache`, 0, window()?.platform);
        const result = await exec(program, args, {}).catch(() => null);
        if (result?.code !== 0) return;
        const viewers = shared("awsome-viewer.viewers") ?? {};
        const active = [...new Set([...cacheOwners, ...Object.keys(viewers)])];
        const fields = result.stdout.split("\0");
        const stale = [];
        for (let i = 0; i + 1 < fields.length; i += 2) {
          const name = fields[i + 1];
          if (fields[i] !== "f" || !SWEEP_COPY.test(name)) continue;
          if (!active.some((id) => name.startsWith(`${id}-`))) stale.push(`mods/awsome-viewer/.cache/${name}`);
        }
        if (stale.length) await this.dropCopies(stale);
      } finally {
        cleanupRunning = false;
        cx.notify();
      }
    });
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
