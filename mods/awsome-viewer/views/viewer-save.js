import { notify, readTextFile, writeTextFile } from "herdr";
import { baseName, isMarkdown, joinText, splitText } from "../files/model.js";
import { buildResolvedText, computeHunks } from "../files/ai-edit.js";
import { deleteDraft, writeDraft } from "../files/drafts.js";
import { fileCacheKey } from "../files/cache.js";
import { trimTrailing, withFinalNewline } from "../files/edits.js";
import { DRAFT_MS } from "./viewer-shared.js";

export const viewerSaveMethods = {
  // Ctrl+S. The file goes back with its own line endings and byte order mark, and only if it
  // is still what was read: writeTextFile refuses a file that changed since.
  // `after(cx)` runs once the file is written.
  save(cx, after) {
    if (!this.code || !this.editable() || (!this.dirty() && !this.deleted)) return;
    this.cleanOnSave();
    this.write(cx, this.deleted ? null : this.raw, after);
  },

  // The save-time cleanups (Trim trailing whitespace, Insert final newline). They go into the
  // editor as one undo step, with the cursor kept, so the file on disk is what the editor shows.
  cleanOnSave() {
    const value = this.code.value();
    let next = value;
    if (this.trimOnSave && !isMarkdown(this.file.path)) next = trimTrailing(next);
    if (this.finalNewlineOnSave) next = withFinalNewline(next);
    if (next === value) return;
    const sel = this.code.selected_range();
    this.code.set_selected_range({ start: 0, end: value.length });
    this.code.replace(next);
    this.code.set_selected_range({ start: Math.min(sel.start, next.length), end: Math.min(sel.end, next.length) });
  },

  write(cx, expected, after) {
    const file = this.file;
    const value = this.code.value();
    const { eol, bom } = this;
    const out = joinText(value, eol, bom);
    cx.spawn(async (cx) => {
      try {
        await writeTextFile(file.path, out, expected);
      } catch (e) {
        if (this.file === file) await this.saveRefused(cx, file, expected, after, e);
        return;
      }
      if (this.file !== file) return;
      Object.assign(this, { raw: out, base: value, baseEol: eol, deleted: false });
      this.fileCache?.set(fileCacheKey(file), { raw: out, base: value, eol, bom, truncated: false, text: value });
      this.dropDraft();
      after?.(cx);
      cx.notify();
    });
  },

  // A refused write: if the file on disk is no longer what was read, ask before replacing it;
  // anything else (no permission, a full disk) says why.
  async saveRefused(cx, file, expected, after, error) {
    let now;
    try {
      now = await readTextFile(file.path);
    } catch {
      now = expected;
    }
    if (now === expected) {
      notify({ title: `Couldn't save ${baseName(file.path)}`, body: String(error?.message ?? error), level: "error" });
      return;
    }
    this.ask("conflict", baseName(file.path), (choice, cx) => {
      if (this.file !== file) return;
      if (choice === "yes") this.write(cx, now, after);
      else if (choice === "other") this.startConflictCompare(cx, now, after);
    });
  },

  // Unsaved edits are about to go: Save, Don't save (back to the file as read) or Cancel.
  askToLetGo(cx, done, cancel) {
    this.ask("unsaved", baseName(this.file.path), (choice, cx) => {
      if (choice === "yes") this.save(cx, done);
      else if (choice === "other") {
        this.dropDraft();
        this.code.set_value(this.base);
        this.text = this.base;
        this.eol = this.baseEol;
        done(cx);
      } else cancel?.(cx);
      cx.notify();
    });
  },

  // Draft file operations run one after another, so a write and a later delete can't land out
  // of order: a delete that overtook a write would leave a draft of edits already saved.
  draftWork(job) {
    this.draftJob = (this.draftJob ?? Promise.resolve()).then(job, job);
    return this.draftJob;
  },

  // Unsaved edits are copied to a draft as you type, not only when the viewer closes: at quit,
  // Herdr gives close() too little time to be sure a write finishes.
  // A change (or a line-ending change) arms one write, DRAFT_MS later, and a write that is already
  // armed takes the change too, since it reads the text when it runs.
  armDraft(cx) {
    if (this.draftTimer) return;
    this.draftTimer = cx.timer.after(DRAFT_MS, () => {
      this.draftTimer = null;
      if (!this.closed) this.keepDraft();
    });
  },

  keepDraft() {
    if (!this.code || !this.editable()) return;
    const file = this.file;
    if (this.dirty()) {
      const text = this.code.value();
      if (text === this.draftText || Date.now() - (this.draftAt ?? 0) < DRAFT_MS) return;
      this.draftText = text;
      this.draftAt = Date.now();
      const { raw, eol } = this;
      this.draftWork(() => writeDraft(file, { raw: this.deleted ? null : raw, text, eol }));
    } else this.dropDraft();
  },

  dropDraft() {
    if (this.draftText === undefined) return;
    this.draftText = undefined;
    const file = this.file;
    this.draftWork(() => deleteDraft(file));
  },

  // Puts a draft back into the editor. `raw` stays the text the draft was made from, so if the
  // file changed since, saving finds it and asks before overwriting.
  restoreDraft(file, draft, disk) {
    const saved = splitText(draft.raw ?? "");
    Object.assign(this, {
      raw: draft.raw,
      base: saved.text,
      baseEol: saved.eol,
      eol: draft.eol,
      bom: saved.bom,
      truncated: false,
      deleted: disk === null,
      text: draft.text,
      problem: null,
    });
    this.code = this.newCode(file, draft.text);
    this.draftText = draft.text;
    this.draftAt = Date.now();
    // A tab the preview column handed its edits to says nothing; anything else tells you.
    const entry = this.viewerEntry();
    if (entry?.carry) this.setViewer(this.viewerId, { carry: false });
    else if (entry?.silentDraft) this.setViewer(this.viewerId, { silentDraft: false });
    else notify({ title: `Restored unsaved changes to ${baseName(file.path)}`, level: "info" });
  },

  // Silently save unsaved edits in the preview column when switching spaces, so returning
  // restores them without prompting.
  stashSlotDraft() {
    if (!this.code || !this.editable() || !this.dirty()) return;
    const file = this.file;
    const { raw, eol } = this;
    const text = this.code.value();
    this.draftWork(() => writeDraft(file, { raw: this.deleted ? null : raw, text, eol }));
    this.fileCache?.delete(fileCacheKey(file));
    this.draftText = undefined;
    this.code.set_value(this.base);
    this.text = this.base;
    this.eol = this.baseEol;
  },

  // The preview column's edits go to the new tab through a draft; the column goes back to the
  // file as it is on disk, so it never asks about edits it no longer holds.
  async handOverEdits() {
    const file = this.file;
    const { raw, eol } = this;
    const text = this.code.value();
    await this.draftWork(() => writeDraft(file, { raw: this.deleted ? null : raw, text, eol }));
    this.draftText = undefined;
    this.code.set_value(this.base);
    this.text = this.base;
    this.eol = this.baseEol;
  },

  startConflictCompare(cx, diskRaw, after) {
    if (!this.code) return;
    const disk = splitText(diskRaw);
    const editorText = this.code.value();
    const hunks = computeHunks(disk.text, editorText);
    if (hunks.length === 0) {
      this.write(cx, diskRaw, after);
      return;
    }
    if (this.lineInput) {
      this.lineInput.release();
      this.lineInput = null;
      this.lineFocused = false;
    }
    this.aiInput?.release();
    this.aiInput = null;
    this.aiFocused = false;
    this.aiSession = {
      mode: "conflict",
      beforeText: disk.text,
      afterText: editorText,
      diskRaw,
      diskEol: disk.eol,
      diskBom: disk.bom,
      after,
      hunks,
      decisions: {},
      undoStack: [],
    };
    this.aiWaiting = false;
    this.aiBarOpen = false;
    this.aiActiveHunk = 0;
    this.aiHoverBtn = null;
    cx.notify();
  },

  saveConflictMerged(cx) {
    const session = this.aiSession;
    const file = this.file;
    if (!session || session.mode !== "conflict" || !file || this.aiWriting) return;
    const nextText = buildResolvedText(session.beforeText, session.hunks, session.decisions);
    const out = joinText(nextText, this.eol, this.bom);
    const after = session.after;
    this.aiWriting = true;
    cx.spawn(async (cx) => {
      try {
        await writeTextFile(file.path, out, session.diskRaw);
      } catch (e) {
        this.aiWriting = false;
        notify({ title: `Couldn't save ${baseName(file.path)}`, body: String(e?.message ?? e), level: "error" });
        cx.notify();
        return;
      }
      this.aiWriting = false;
      if (this.file !== file) return;
      Object.assign(this, { raw: out, base: nextText, baseEol: this.eol, text: nextText, deleted: false });
      this.fileCache?.set(fileCacheKey(file), { raw: out, base: nextText, eol: this.eol, bom: this.bom, truncated: false, text: nextText });
      this.code?.set_value(nextText);
      this.dropDraft();
      this.finishAiReview(cx);
      after?.(cx);
      cx.notify();
    });
  },

  useDiskAll(cx) {
    const session = this.aiSession;
    if (!session || session.mode !== "conflict") return;
    Object.assign(this, {
      raw: session.diskRaw,
      base: session.beforeText,
      baseEol: session.diskEol,
      eol: session.diskEol,
      bom: session.diskBom,
      text: session.beforeText,
      deleted: false,
    });
    this.fileCache?.set(fileCacheKey(this.file), {
      raw: session.diskRaw,
      base: session.beforeText,
      eol: session.diskEol,
      bom: session.diskBom,
      truncated: false,
      text: session.beforeText,
    });
    this.code?.set_value(session.beforeText);
    this.dropDraft();
    this.finishAiReview(cx);
  },
};
