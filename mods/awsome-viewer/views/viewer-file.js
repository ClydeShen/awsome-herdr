import { exec, readTextFile, shared, window } from "herdr";
import { isImage, parseHunks, splitText, viewable } from "../files/model.js";
import { readDraft } from "../files/drafts.js";
import { fileCacheKey } from "../files/cache.js";
import { ACTIVE } from "./viewer-shared.js";

export const viewerFileMethods = {
  readHunks(cx) {
    const file = this.file;
    if (!file || !this.gutterOn || this.diffing || isImage(file.path)) return;
    this.diffing = file;
    cx.spawn(async (cx) => {
      try {
        const git = (args) => exec("git", ["--no-optional-locks", ...args], { cwd: file.root, on: file.on }).catch(() => null);
        let marks = [];
        const status = await git(["status", "--porcelain=v1", "--", file.path]);
        if (status?.code === 0 && status.stdout.startsWith("??")) {
          marks = [{ line: 0, count: Infinity, kind: "added", oldStart: 0, old: [] }];
        } else if (status?.code === 0 && status.stdout.trim()) {
          const diff = await git(["diff", "--no-color", "--no-ext-diff", "--no-textconv", "-U0", "HEAD", "--", file.path]);
          if (diff?.code === 0) marks = parseHunks(diff.stdout);
        }
        if (this.file !== file) return;
        if (JSON.stringify(marks) !== JSON.stringify(this.hunks)) {
          this.hunks = marks;
          cx.notify();
        }
      } finally {
        if (this.diffing === file) this.diffing = null;
        if (this.fileDirty && !this.closed && window()?.active !== false) this.reloadFile(cx);
      }
    });
  },

  readFile(cx) {
    if (this.closed) return;
    const file = this.file;
    if (file && isImage(file.path)) return this.readImage(cx);
    if (!file || this.reading) return;
    this.reading = file;
    const needDraft = this.raw === undefined && !this.code && !this.gutterOn && !file.on;
    cx.spawn(async (cx) => {
      try {
        let changed = false;
        let raw;
        let shown;
        let draft = null;
        try {
          const [diskRaw, maybeDraft] = await Promise.all([readTextFile(file.path, { on: file.on }), needDraft ? readDraft(file) : null]);
          raw = diskRaw;
          draft = maybeDraft;
          shown = viewable(raw);
        } catch {
          shown = { problem: "This file can't be shown: it's too large, or can't be read." };
        }
        if (this.file !== file) return;

        if (needDraft && !shown.truncated && draft) {
          this.restoreDraft(file, draft, raw);
          this.readMarkdownImages(cx);
          cx.notify();
          return;
        }

        if (raw === null && this.code && this.editable()) {
          if (!this.deleted) {
            this.deleted = true;
            cx.notify();
          }
          return;
        }
        if (this.deleted) changed = true;
        this.deleted = false;
        if (shown.problem) {
          this.fileCache?.delete(fileCacheKey(file));
          if (this.problem !== shown.problem || this.text !== undefined || this.code) changed = true;
          this.problem = shown.problem;
          this.text = undefined;
          this.code?.release();
          this.code = null;
        } else if (this.gutterOn) {
          if (shown.text !== this.text) {
            changed = true;
            this.problem = null;
            this.text = shown.text;
          }
        } else if (raw !== this.raw && !this.dirty()) {
          changed = true;
          this.problem = null;
          const truncated = Boolean(shown.truncated);
          const { text, eol, bom } = truncated ? { text: shown.text, eol: "\n", bom: false } : splitText(raw);

          if (this.code && truncated !== this.truncated) {
            this.code.release();
            this.code = null;
          }
          Object.assign(this, { raw, base: text, eol, bom, baseEol: eol, truncated, text });
          this.fileCache?.set(fileCacheKey(file), { raw, base: text, eol, bom, truncated, text });
          if (this.code) {
            const { start, end } = this.code.selected_range();
            this.code.set_value(text);
            this.code.set_selected_range({ start: Math.min(start, text.length), end: Math.min(end, text.length) });
          } else this.code = this.newCode(file, text);
          if ((this.aiWaiting || this.aiSession) && !this.aiWriting) this.onDiskTextForAi(text, cx);
        }
        if (changed) {
          this.readMarkdownImages(cx);
          cx.notify();
        }
      } finally {
        if (this.reading === file) this.reading = null;
        if (this.fileDirty && !this.closed && window()?.active !== false) this.reloadFile(cx);
      }
    });
  },

  editable() {
    return Boolean(this.file) && !this.file.on && !this.truncated && !this.gutterOn;
  },

  readOnlyReason() {
    if (!this.code || this.editable()) return null;
    if (this.file?.on) return "Read-only on another machine";
    if (this.truncated) return "Too large to edit";
    return null;
  },

  dirty() {
    return Boolean(this.code) && this.editable() && (this.code.value() !== this.base || this.eol !== this.baseEol);
  },

  editorShown() {
    return (
      Boolean(this.code) &&
      !(this.file && isImage(this.file.path)) &&
      !this.problem &&
      this.text !== undefined &&
      !this.showsPreview() &&
      !this.gutterOn &&
      (!this.slot || this.slotShown())
    );
  },

  isActive() {
    return shared(ACTIVE) === this.viewerId;
  },
};
