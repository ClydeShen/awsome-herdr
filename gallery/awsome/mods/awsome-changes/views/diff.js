import { div } from "gpui-kit";
import { h_flex, v_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { spaces, panes, readTextFile, theme, shared, setShared, run, layout } from "herdr";
import { diffRows, splitDiffRows, conflictRows, diffCacheKey, diffFingerprint } from "../git/model.js";
import { CONFLICT_HEADER_HEIGHT, resultPreviewRows } from "../git/conflict.js";
import { commentedLines, inDraft, layoutRows, sideLine } from "../review-layout.js";
import { commentsForFile } from "../review-store.js";
import { WHOLE_FILE_LINES, languageOf, syntaxColors, tokenizeLine } from "../syntax.js";
import { TEXT, SIZE, codeFont, codeSize, FileIcon, Panel, PaneBar, DiffStat, Message, PaneButton, PANEL, UiIcon, isLightTheme, zoomScale } from "./ui.js";
import { HScrollbar, TextButton } from "./ui-controls.js";
import { applyWheelHorizontal, clampScrollOffset, contentWidth, maxScrollOffset, maxVisualLength, wheelHorizontalDelta } from "../hscroll.js";
import { applyWheelZoom } from "../wheel-zoom.js";
import { fileIcon } from "../file-icons.js";
import { paneHeaderMod } from "../layout.js";

const TAB_OPEN_TIMEOUT_MS = 1500;
const DIFF_MAX_LINES = 1500;
const DIFF_MAX_LINE_LENGTH = 4000;
const NO_PATCH = "No text diff: GitHub leaves out binary and very large files.";
const HEAD_KEYS = ["title", "detail", "icon", "add", "del", "root", "on", "space"];

function sameHead(a, b) {
  return Boolean(a) === Boolean(b) && (!a || (Boolean(a.color) === Boolean(b.color) && HEAD_KEYS.every((k) => a[k] === b[k])));
}

const CHAR_WIDTH = 0.62;
const GUTTER_PLUS = 20;
const rowHeight = () => Math.round(codeSize() * 1.5);

function itemKey(item) {
  if (item.type === "row") return `row-${item.index}`;
  if (item.type === "note") return `note-${item.comment.id}`;
  return `form-${item.draft.editing ?? "new"}`;
}

function plusGutter(anchor, hoverAnchor, markedLines, t) {
  const hovered = Boolean(anchor && hoverAnchor && hoverAnchor.side === anchor.side && hoverAnchor.line === anchor.line);
  const marked = Boolean(anchor && markedLines.has(`${anchor.side}:${anchor.line}`));
  return h_flex()
    .w(GUTTER_PLUS)
    .h_full()
    .flex_none()
    .items_center()
    .justify_center()
    .when(hovered, (el) =>
      el.child(div().size(16).rounded(4).bg(t.accent).flex().items_center().justify_center().child(UiIcon("plus", 12).text_color(t.accent_foreground))),
    )
    .when(!hovered && marked, (el) => el.child(div().w(2).h_full().bg(t.accent)));
}

function normRepoPath(p) {
  let s = String(p ?? "").replace(/\\/g, "/");
  while (s.endsWith("/")) s = s.slice(0, -1);
  return /^[a-z]:(\/|$)/i.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}

export const diffMethods = {
  restoreDiffSelection(p) {
    if (this.mode !== "diff" || !this.diffSpace) return;
    const entries = shared("awsome-changes.diff-tabs") ?? {};
    if (entries[this.diffSpace]) return;
    let selection = p.selection;
    let source = p.source;
    try {
      const saved = JSON.parse(localStorage.getItem("diff.selection"));
      if (typeof saved?.path === "string" && typeof JSON.parse(saved.context)?.cwd === "string") {
        selection = saved;
        source = JSON.parse(saved.context);
      }
    } catch {}
    setShared("awsome-changes.diff-tabs", { ...entries, [this.diffSpace]: { source, selection } });
  },

  diffTab(space = this.diffSpace) {
    const target = spaces().find((s) => s.id === space);
    const ids = new Set((target ? target.tabs : []).map((t) => t.id));
    return panes().find((p) => p.mod === "awsome-changes" && ids.has(p.tab))?.tab;
  },

  activeSelection() {
    const space = spaces().find((s) => s.active);
    return space ? ((shared("awsome-changes.diff-tabs") ?? {})[space.id]?.selection ?? null) : null;
  },

  openDiffSelection(space, source, context, root, on, file, scope, cx) {
    const selected = {
      context,
      root,
      on,
      path: file.path,
      scope,
      file,
      at: Date.now(),
    };
    if (scope === "commit") {
      const { hash, short, subject, stashRef } = this.selectedCommit;
      selected.commit = { hash, short, subject, stashRef: stashRef ?? null };
    }
    if (scope === "committed") {
      selected.commit = { base: this.committed.base, name: this.committed.name };
    }
    const entries = shared("awsome-changes.diff-tabs") ?? {};
    const old = entries[space.id];
    const tab = this.diffTab(space.id);
    const baseName = file.path.split("/").pop();
    const name = scope === "head" ? `${baseName} (HEAD)` : baseName;

    setShared("awsome-changes.diff-tabs", {
      ...entries,
      [space.id]: {
        source,
        selection: selected,
        pending: tab ? null : (old?.pending ?? Date.now()),
      },
    });
    if (tab) {
      run("tab.rename", { id: tab, name });
      run("tab.select", { id: tab });
    } else if (!old?.pending || Date.now() - old.pending > TAB_OPEN_TIMEOUT_MS) {
      run("tab.new", {
        space: space.id,
        name,
        mod: "awsome-changes",
        props: { mode: "diff", space: space.id, source, selection: selected },
      });
    }
    cx.notify();
  },

  pick(file, scope, cx) {
    const space = spaces().find((s) => s.active);
    if (!space) return;
    this.openDiffSelection(space, JSON.parse(this.context), this.context, this.root, this.on, file, scope, cx);
  },

  handleOpenDiffRequest(req, cx) {
    if (!req?.root || !req?.path) return;
    const space = spaces().find((s) => s.active);
    if (!space) return;
    const sameRepo = this.root && normRepoPath(this.root) === normRepoPath(req.root) && (this.on ?? null) === (req.on ?? null);
    if (sameRepo) {
      const file = this.files.find((f) => f.path === req.path);
      if (file) {
        this.pick(file, file.conflict ? "conflict" : file.unstaged ? "unstaged" : "staged", cx);
        return;
      }
    }
    const source = { cwd: req.root, on: req.on ?? null };
    this.openDiffSelection(space, source, JSON.stringify(source), req.root, req.on ?? null, { path: req.path }, "unstaged", cx);
  },

  syncSelection(cx) {
    const entry = (shared("awsome-changes.diff-tabs") ?? {})[this.diffSpace];
    const selected = entry?.selection;
    if (!selected || selected.context !== this.context) return;
    this.lastSelected = selected;
    const id = JSON.stringify(selected);
    if (id === this.selection) return;
    const tab = this.diffTab();
    if (tab && entry.pending)
      setShared("awsome-changes.diff-tabs", {
        ...shared("awsome-changes.diff-tabs"),
        [this.diffSpace]: { ...entry, pending: null },
      });
    localStorage.setItem("diff.selection", JSON.stringify(selected));
    this.resetDiffReview();
    this.selection = id;
    this.freshLines = null;
    this.conflictCount = 0;
    this.path = selected.path;
    this.scope = selected.scope;
    this.commitRef = selected.commit ?? null;
    this.commitFile = selected.file ?? null;
    this.diffScrollX = 0;
    this.resultScrollX = 0;
    this.diffHScrollDrag = null;
    this.resultHScrollDrag = null;
    this.note = null;
    this.diffToken++;
    this.diffLoading = false;
    const key = diffCacheKey({
      root: this.root ?? selected.root,
      on: this.on ?? selected.on,
      path: this.path,
      scope: this.scope,
      commit: this.commitRef,
      full: this.fullFile(),
    });
    const cached = this.diffCache?.get(key);
    if (cached) {
      this.applyDiffContent(cached.content);
      this.diffFingerprint = cached.fingerprint;
      if (this.root) this.loadDiff(cx, { background: true });
    } else {
      this.rows = [];
      this.diffFingerprint = null;
      if (this.root) this.loadDiff(cx);
    }
    cx.notify();
  },

  diffFile() {
    if (this.scope === "head") return this.commitFile ? { ...this.commitFile, add: 0, del: 0 } : null;
    if (["commit", "committed", "patch"].includes(this.scope)) return this.commitFile;
    const file = this.files.find((f) => f.path === this.path) ?? (this.commitFile?.path === this.path ? this.commitFile : null);
    if (!file) return null;

    if (file.conflict) return { ...file, add: 0, del: 0 };
    const stats = this.scope === "staged" ? file.stagedStats : file.unstagedStats;

    return {
      ...file,
      ...stats,
      ...(file.fresh && this.freshLines ? { add: this.freshLines } : {}),
    };
  },

  fullFile() {
    return shared("awsome-changes.full-file") ?? localStorage.getItem("full-file") === "1";
  },

  toggleFullFile() {
    const full = !this.fullFile();
    localStorage.setItem("full-file", full ? "1" : "0");
    setShared("awsome-changes.full-file", full);
  },

  diffViewButtons() {
    const full = this.fullFile();
    const split = (shared("awsome-changes.diff-layout") ?? this.diffLayout) === "split";
    const theLayout = (layout) => (cx) => {
      if ((layout === "split") !== split) this.setDiffLayout(layout, cx);
    };
    return h_flex()
      .flex_none()
      .gap(PANEL.gap)
      .items_center()
      .child(
        PaneButton({
          id: "diff-full-file",
          icon: "arrows-out-line-vertical",
          label: full ? "Show changes only" : "Show full file",
          active: full,
          onClick: (cx) => {
            this.toggleFullFile();
            cx.notify();
          },
        }),
      )
      .child(div().w(1).h(PANEL.separator).flex_none().bg(theme().border))
      .child(
        h_flex()
          .id("diff-layout")
          .flex_none()
          .gap(PANEL.groupGap)
          .items_center()
          .child(PaneButton({ id: "diff-inline", icon: "rows", label: "Inline", active: !split, onClick: theLayout("inline") }))
          .child(PaneButton({ id: "diff-split", icon: "columns", label: "Side by side", active: split, onClick: theLayout("split") })),
      );
  },

  diffArgs() {
    if (this.scope === "commit") return ["show", "--diff-merges=first-parent", "--format=", this.commitRef.hash];
    if (this.scope === "committed") return ["diff", this.commitRef.base, "HEAD"];
    return ["diff", ...(this.scope === "staged" ? ["--cached"] : [])];
  },

  async readConflict(path, root, on) {
    const stages = await this.git(["ls-files", "-u", "-z", "--", path], root, on);
    if (stages.code !== 0) throw Error(stages.stderr || "Cannot read the conflict");
    const present = new Set(
      stages.stdout
        .split("\0")
        .filter(Boolean)
        .map((entry) => entry.split(/\s+/)[2]),
    );
    if (!present.has("2")) return { message: "Conflict: deleted on your side, changed on the incoming side." };
    if (!present.has("3")) return { message: "Conflict: changed on your side, deleted on the incoming side." };
    const text = await readTextFile(`${root}/${path}`, { on });
    if (text === null) return { message: "Conflict: cannot read this file. It may be binary or too large." };
    if (text.includes("\0")) return { message: "Conflict: binary file, no text diff." };
    const rows = conflictRows(text);
    const resultRows = resultPreviewRows(text);
    return rows ? { rows, resultRows } : { message: "No conflict markers left. Stage the file to mark it resolved.", resultRows };
  },

  showRows(rows, paired) {
    this.truncated = false;
    this.rows = rows;
    this.pairedRows = paired;
    this.maxInlineCols = maxVisualLength(rows.map((row) => row.text ?? ""));
    this.maxSplitCols = maxVisualLength((paired ?? []).flatMap((row) => (row.kind === "pair" ? [row.left?.text ?? "", row.right?.text ?? ""] : [])));
  },

  applyDiffContent(content) {
    this.freshLines = content.freshLines ?? null;
    this.conflictCount = content.conflict?.count ?? 0;
    this.resultRows = content.resultRows ?? [];
    this.maxResultCols = maxVisualLength(this.resultRows.map((row) => row.text ?? ""));
    if (content.conflict) this.showRows(content.conflict.inline, content.conflict.split);
    else this.showLines(content.lines);
  },

  loadDiff(cx, { background = false } = {}) {
    this.shownFull = this.fullFile();
    const { path, context, root, on, scope, commitRef } = this;
    const file = this.diffFile();
    const token = ++this.diffToken;
    this.note = null;
    if (!file || (scope === "staged" && !file.staged) || (scope === "unstaged" && !file.unstaged)) {
      this.rows = [];
      this.diffFingerprint = null;
      this.note = "This file has no changes left here.";
      this.diffLoading = false;
      cx.notify();
      return;
    }

    const isStale = () => token !== this.diffToken || !this.isCurrent(context);
    if (!background) this.diffLoading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const content = await this.readDiffContent(file, path, root, on);
        if (isStale()) return;
        const fingerprint = diffFingerprint(content);
        this.diffCache?.set(diffCacheKey({ root, on, path, scope, commit: commitRef, full: this.shownFull }), { content, fingerprint });
        if (background && fingerprint === this.diffFingerprint) return;
        this.diffFingerprint = fingerprint;
        this.applyDiffContent(content);
      } catch (error) {
        if (token === this.diffToken) {
          this.rows = [];
          this.diffFingerprint = null;
          this.note = error.message;
        }
      } finally {
        if (token === this.diffToken) {
          this.diffLoading = false;
          cx.notify();
        }
      }
    });
  },

  async readDiffContent(file, path, root, on) {
    if (this.scope === "patch") return { lines: file.patch?.split(/\r?\n/) ?? [NO_PATCH] };
    if (this.scope === "head") return this.readHeadFile(path, root, on);
    if (file.fresh) return this.readFreshFile(path, root, on);
    if (file.conflict) {
      const { rows, message, resultRows } = await this.readConflict(path, root, on);
      return rows ? { conflict: rows, resultRows } : { lines: [message], resultRows };
    }
    return { lines: await this.readDiffLines(file, path, root, on) };
  },

  async readHeadFile(path, root, on) {
    const result = await this.git(["show", `HEAD:${path}`], root, on);
    if (result.code !== 0) throw Error("File not found in HEAD.");
    if (result.stdout.includes("\0")) return { lines: ["Binary file · no text preview"] };
    if (!result.stdout) return { lines: ["Empty file in HEAD"] };
    const all = result.stdout.replace(/\r?\n$/, "").split(/\r?\n/);
    return {
      lines: [`@@ -1,${all.length} +1,${all.length} @@`, ...all.map((line) => ` ${line}`)],
    };
  },

  async readFreshFile(path, root, on) {
    const text = await readTextFile(`${root}/${path}`, { on });
    if (text === null) return { lines: ["Cannot preview this file: binary, too large, or unreadable."] };
    if (text.includes("\0")) return { lines: ["Binary file · no text diff"] };
    if (!text) return { lines: ["Empty new file"] };
    const all = text.replace(/\r?\n$/, "").split(/\r?\n/);
    return {
      freshLines: all.length,
      lines: [`@@ -0,0 +1,${all.length} @@`, ...all.map((line) => `+${line}`)],
    };
  },

  async readDiffLines(file, path, root, on) {
    const args = ["--literal-pathspecs", ...this.diffArgs()];

    if (this.shownFull) args.push("--unified=1000000");
    args.push("--no-ext-diff", "--no-textconv", "--no-color", "--", path);
    const result = await this.git(args, root, on);
    if (result.code !== 0) throw Error(result.stderr || "Cannot read diff");
    const all = result.stdout.replace(/\r?\n$/, "").split(/\r?\n/);
    const first = all.findIndex((line) => line.startsWith("@@"));
    if (first >= 0) return all.slice(first);
    if (this.scope === "commit" && this.commitRef?.stashRef) {
      const untracked = await this.git(
        ["--literal-pathspecs", "show", "--root", "--format=", "--no-ext-diff", "--no-textconv", "--no-color", `${this.commitRef.hash}^3`, "--", path],
        root,
        on,
      );
      if (untracked.code === 0) {
        const uLines = untracked.stdout.replace(/\r?\n$/, "").split(/\r?\n/);
        const uFirst = uLines.findIndex((line) => line.startsWith("@@"));
        if (uFirst >= 0) return uLines.slice(uFirst);
      }
    }
    return [file.binary ? "Binary file changed" : "No text diff (mode or submodule change)"];
  },

  showLines(lines) {
    this.truncated = lines.length > DIFF_MAX_LINES || lines.some((line) => line.length > DIFF_MAX_LINE_LENGTH);
    const visible = lines.slice(0, DIFF_MAX_LINES).map((line) => (line.length > DIFF_MAX_LINE_LENGTH ? `${line.slice(0, DIFF_MAX_LINE_LENGTH)}…` : line));
    this.rows = diffRows(visible);
    this.pairedRows = splitDiffRows(this.rows);
    this.maxInlineCols = maxVisualLength(this.rows.map((row) => row.text ?? ""));
    this.maxSplitCols = maxVisualLength(this.pairedRows.flatMap((row) => (row.kind === "pair" ? [row.left?.text ?? "", row.right?.text ?? ""] : [])));
  },

  conflictLabel() {
    const count = this.conflictCount;
    return count ? `${count} ${count === 1 ? "conflict" : "conflicts"}` : "Conflict";
  },

  head() {
    const file = this.diffFile();
    const parts = (this.path ?? "").split("/");
    const title = parts.pop() || "No file";
    const scopes = {
      staged: "Staged",
      unstaged: "Unstaged",
      committed: "Committed",
      commit: this.commitRef?.short,
      patch: this.commitRef?.short,
      head: "HEAD",
    };
    const scope = file?.conflict ? this.conflictLabel() : scopes[this.scope];
    const picture = this.path && fileIcon(this.fileIcons, `${this.root}/${this.path}`, { light: isLightTheme() });
    return {
      title,
      detail: [parts.join("/"), scope].filter(Boolean).join(" · "),

      ...(picture ? { icon: picture, color: true } : { icon: "mods/awsome-changes/icons/file.svg" }),
      add: this.scope === "head" ? 0 : (file?.add ?? 0),
      del: this.scope === "head" ? 0 : (file?.del ?? 0),
      root: this.root,
      on: this.on ?? null,
      space: this.diffSpace,
    };
  },

  publishHead() {
    const pane = this.headPane();
    if (!pane) return;
    const head = this.head();
    const heads = shared("pane-heads") ?? {};
    if (!sameHead(heads[pane], head)) setShared("pane-heads", { ...heads, [pane]: head });
  },

  headPane() {
    return panes().find((p) => p.mod === "awsome-changes" && p.tab === this.diffTab())?.pane;
  },

  headChanged() {
    const pane = this.headPane();
    if (!pane) return false;
    return !sameHead((shared("pane-heads") ?? {})[pane], this.head());
  },

  selectionChanged() {
    const selected = (shared("awsome-changes.diff-tabs") ?? {})[this.diffSpace]?.selection;
    return Boolean(selected && selected.context === this.context && selected !== this.lastSelected);
  },

  layoutUsesOurHeader() {
    return paneHeaderMod(layout()) === "awsome-changes";
  },

  renderDiff() {
    const root = Panel({ id: "awsome-changes-diff", framed: false })
      .track_focus(this.focus)
      .on_key_down((e, cx) => this.diffKeyDown(e, cx))
      .on_scroll_wheel((e, cx) => applyWheelZoom(this, e, cx, run))
      .on_window_mouse_move((e, cx) => this.handleDiffWindowMouseMove(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.handleDiffMouseUp(cx));
    const split = this.scope !== "head" && this.diffLayout === "split";
    const file = this.diffFile();
    const showResult = Boolean(file?.conflict && this.resultRows?.length > 0);
    if (!this.layoutUsesOurHeader()) root.child(this.renderFileRow());
    if (file?.conflict) root.child(this.renderConflictBar(file));
    else if (["unstaged", "staged", "head"].includes(this.scope)) root.child(this.renderScopeBar(file));
    if (this.error || this.note) root.child(Message(this.error || this.note, true));
    if (this.diffLoading && !this.rows.length) root.child(Message("Loading diff…"));
    if (showResult) {
      root.child(
        v_flex()
          .id("diff-conflict-split")
          .flex_1()
          .min_h(0)
          .on_size_change((size, cx) => {
            const h = size.height / zoomScale();
            if (Math.abs(h - (this.conflictSplitHeight || 0)) > 1) {
              this.conflictSplitHeight = h;
              cx.notify();
            }
          })
          .child(
            v_flex()
              .flex_1()
              .min_h(0)
              .when(split, (el) => el.child(this.renderColumnTitles()))
              .child(this.renderDiffRows(split)),
          )
          .child(this.renderConflictResult()),
      );
    } else {
      if (split) root.child(this.renderColumnTitles());
      root.child(this.renderDiffRows(split));
    }
    if (this.truncated) {
      const limit = DIFF_MAX_LINES.toLocaleString();
      root.child(Message(`Showing the first ${limit} lines.`));
    }
    return root;
  },

  renderScopeBar(file) {
    const t = theme();
    const busy = Boolean(this.busy);
    const send = (action) => setShared("awsome-changes.row-action", { action, path: this.path, scope: this.scope, context: this.context, at: Date.now() });
    const btns = [];
    if (this.scope === "unstaged" && file) {
      btns.push(TextButton({ id: "diff-stage", label: "Stage", primary: true, disabled: busy, onClick: () => send("stage") }));
      btns.push(TextButton({ id: "diff-discard", label: "Discard…", disabled: busy, onClick: () => send("discard") }));
    } else if (this.scope === "staged" && file) {
      btns.push(TextButton({ id: "diff-unstage", label: "Unstage", disabled: busy, onClick: () => send("unstage") }));
    } else if (this.scope === "head" && file) {
      btns.push(TextButton({ id: "diff-open-diff", label: "Open diff", primary: true, onClick: () => send("diff") }));
    }
    btns.push(TextButton({ id: "diff-preview", label: "Preview", onClick: () => send("preview") }));
    return h_flex()
      .id("diff-scope-bar")
      .h(36)
      .flex_none()
      .px(10)
      .gap(8)
      .items_center()
      .bg(t.raised)
      .border_b(1)
      .border_color(t.border)
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_size(TEXT.small)
          .text_color(t.muted)
          .child(this.scope === "head" ? "Read-only HEAD" : this.scope === "staged" ? "Staged changes" : "Unstaged changes"),
      )
      .children(btns);
  },

  renderFileRow() {
    const t = theme();
    const head = this.head();
    const finish = this.renderFinishReview(this.diffSpace, this.root, this.on ?? null, "diff-bar");
    return PaneBar()
      .child(FileIcon({ icons: this.path && this.fileIcons, path: `${this.root}/${this.path}`, color: t.dim }))
      .child(div().flex_none().truncate().max_w(260).font_medium().child(head.title))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(head.detail))
      .child(DiffStat(head))
      .when(Boolean(finish), (el) => el.child(finish))
      .child(this.diffViewButtons());
  },

  renderColumnTitles() {
    const t = theme();
    const conflict = Boolean(this.diffFile()?.conflict);
    return h_flex()
      .h(SIZE.row)
      .flex_none()
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .text_size(TEXT.caption)
      .text_color(t.muted)
      .child(
        div()
          .flex_1()
          .px(12)
          .child(conflict ? "Yours" : "Before"),
      )
      .child(
        div()
          .flex_1()
          .h_full()
          .flex()
          .items_center()
          .px(12)
          .border_l(1)
          .border_color(t.border)
          .child(conflict ? "Incoming" : "After"),
      );
  },

  renderDiffRows(split) {
    const rows = split ? (this.pairedRows ?? []) : this.rows;
    const listId = `diff-${this.context}-${this.path}-${this.scope}-${this.diffLayout}`;
    const fileComments = this.path ? commentsForFile(this.allComments(), this.root, this.on, this.path) : [];
    const markedLines = commentedLines(fileComments);
    const numW = Math.round(codeSize() * 3.5);
    const codeX = split ? GUTTER_PLUS + numW + codeSize() + 12 : GUTTER_PLUS + (this.conflictCount ? 1 : 2) * numW + codeSize() + 24;
    const layoutWidth = Math.max(320, this.diffViewportWidth || 600);
    const codeViewportW = split ? Math.max(40, Math.floor(layoutWidth / 2) - codeX) : Math.max(40, layoutWidth - codeX);
    const codeContentW = contentWidth(split ? (this.maxSplitCols ?? 0) : (this.maxInlineCols ?? 0), codeSize() * CHAR_WIDTH);
    const maxOffset = maxScrollOffset(codeContentW, codeViewportW);
    const scrollX = clampScrollOffset(this.diffScrollX ?? 0, maxOffset);
    const codeInnerW = Math.max(codeViewportW, codeContentW);
    const { items, sizes } = layoutRows({
      rows,
      split,
      comments: fileComments,
      draft: this.draft,
      rowHeight: rowHeight(),
      conflictHeaderHeight: CONFLICT_HEADER_HEIGHT,
      width: layoutWidth,
      codeX,
      charWidth: codeSize() * CHAR_WIDTH,
      lineRows: this.rows,
    });
    const list = v_virtual_list(
      listId,
      items.length,
      sizes,
      (i) => itemKey(items[i]),
      (range) =>
        items.slice(range.start, range.end).map((item, offset) => {
          if (item.type === "form") return this.renderFormRow(item.draft, layoutWidth, codeX);
          if (item.type === "note") return this.renderNoteRow(item.comment, item.outdated, layoutWidth, codeX, sizes[range.start + offset]);
          return split
            ? this.splitRow(item.row, markedLines, layoutWidth, scrollX, codeInnerW)
            : this.inlineRow(item.row, markedLines, layoutWidth, scrollX, codeInnerW);
        }),
    )
      .track_scroll(this.diffScroll)
      .size_full();
    const hscroll = HScrollbar({
      id: "diff-hscroll",
      offset: scrollX,
      contentW: codeContentW,
      viewportW: codeViewportW,
      trackW: layoutWidth,
      dragging: Boolean(this.diffHScrollDrag),
      hovered: this.diffHScrollHover,
      onHover: (over, cx) => {
        if (this.diffHScrollHover !== over) {
          this.diffHScrollHover = over;
          cx.notify();
        }
      },
      onStartDrag: (drag, cx) => {
        this.diffHScrollDrag = drag;
        if (drag.jumped !== null) this.diffScrollX = drag.jumped;
        cx.notify();
      },
    });
    return v_flex()
      .flex_1()
      .min_h(0)
      .min_w(0)
      .w_full()
      .child(
        div()
          .id("diff-viewport")
          .flex_1()
          .min_h(0)
          .min_w(0)
          .w_full()
          .relative()
          .font_family(codeFont())
          .text_size(codeSize())
          .on_size_change((size, cx) => {
            const width = size.width / zoomScale();
            if (Math.abs(width - this.diffViewportWidth) > 1) {
              this.diffViewportWidth = width;
              this.diffScrollX = clampScrollOffset(this.diffScrollX ?? 0, maxOffset);
              cx.notify();
            }
          })
          .on_mouse_move((e, cx) => this.handleDiffMouseMove(e, cx, sizes, items, split, layoutWidth, codeX))
          .on_mouse_down("left", (e, cx) => this.handleDiffMouseDown(e, cx, sizes, items, split, layoutWidth, codeX))
          .on_hover((over, cx) => this.handleDiffHover(over, cx))
          .on_scroll_wheel((e, cx) => {
            if (e.modifiers?.alt) return;
            const dx = wheelHorizontalDelta(e);
            if (dx && maxOffset > 0) {
              const next = applyWheelHorizontal(scrollX, dx, maxOffset);
              if (next !== this.diffScrollX) {
                this.diffScrollX = next;
                cx.notify();
              }
              cx.stop_propagation();
              return;
            }
            this.onDiffWheel(e, cx, sizes, rows);
          })
          .child(list)
          .child(Scrollbar.vertical(listId).viewport_from_layout().absolute().inset_0()),
      )
      .when(Boolean(hscroll), (el) => el.child(hscroll));
  },

  rowLook(kind) {
    const t = theme();
    const tinted = (color) => ({ color, background: `${color}26` });
    if (kind === "+" || kind === "incoming") return tinted(t.ansi2);
    if (kind === "-") return tinted(t.ansi1);
    if (kind === "yours") return tinted(t.accent);
    if (kind === "base") return { color: t.dim, background: null };
    if (kind === "marker") return { color: t.foreground, background: t.raised };
    return { color: t.foreground, background: null };
  },

  inlineRow(row, markedLines, layoutWidth, scrollX, codeInnerW) {
    const t = theme();
    if (row.kind === "@") return this.conflictHeadingRow(row, layoutWidth);
    const { color, background } = this.rowLook(row.kind);
    const anchor = this.conflictCount || this.scope === "head" ? null : sideLine(row);
    const range = this.dragRange ?? this.draft;
    const selected = Boolean(anchor && range && inDraft(range, anchor.side, anchor.line));
    const gutter = (value) =>
      div()
        .w(codeSize() * 3.5)
        .flex_none()
        .text_right()
        .text_color(t.dim)
        .child(value === undefined ? "" : String(value));
    const sign = row.kind === "+" || row.kind === "-" ? row.kind : "";
    return h_flex()
      .h(rowHeight())
      .w_full()
      .gap(8)
      .items_center()
      .when(Boolean(background), (el) => el.bg(background))
      .when(selected, (el) => el.bg(t.selection))
      .when(!this.conflictCount, (el) => el.child(plusGutter(anchor, this.hoverAnchor, markedLines, t)).child(gutter(row.old)))
      .child(gutter(row.next))
      .child(div().w(codeSize()).flex_none().text_color(color).child(sign))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .overflow_hidden()
          .child(div().w(codeInnerW).flex_none().ml(-scrollX).whitespace_nowrap().child(this.codeText(row, color))),
      );
  },

  highlightRows() {
    const language = languageOf(this.path);
    const runs = new Map();
    let before = null;
    let after = null;
    if (this.rows.length <= WHOLE_FILE_LINES)
      for (const row of this.rows) {
        if (row.kind === "@" || row.kind === "marker") {
          before = after = null;
          continue;
        }
        if (!["+", "-", " ", "yours", "incoming"].includes(row.kind)) continue;
        const result = tokenizeLine(row.text ?? "", language, row.kind === "-" ? before : after);
        runs.set(row, result.runs);
        if (row.kind === "-") before = result.state;
        else if (row.kind === " ") before = after = result.state;
        else after = result.state;
      }
    this.syntaxFor = this.rows;
    this.syntaxRuns = runs;
  },

  runsOf(row) {
    if (["@", "marker", "base", ""].includes(row.kind)) return null;
    if (this.syntaxFor !== this.rows) this.highlightRows();
    const runs = this.syntaxRuns.get(row);
    if (runs) return runs;
    return tokenizeLine(row.text ?? "", languageOf(this.path)).runs;
  },

  codeText(row, color) {
    const runs = row ? this.runsOf(row) : null;
    if (!runs)
      return div()
        .text_color(color)
        .child(row?.text || " ");
    const t = theme();
    const colors = syntaxColors(t);
    return h_flex().children(
      runs.map((run) =>
        div()
          .flex_none()
          .whitespace_nowrap()
          .text_color(colors[run.kind] ?? t.foreground)
          .child(run.text || " "),
      ),
    );
  },

  splitRow(row, markedLines, layoutWidth, scrollX, codeInnerW) {
    const t = theme();
    if (row.kind === "@") return this.conflictHeadingRow(row, layoutWidth);
    if (row.kind !== "pair") return div().h(rowHeight()).px(12).w_full().bg(t.raised).text_color(t.dim).truncate().child(row.text);
    const range = this.dragRange ?? this.draft;
    const side = (entry, line, half, right) => {
      const { color, background } = this.rowLook(entry?.kind);
      const sign = entry?.kind === "+" || entry?.kind === "-" ? entry.kind : "";
      const anchor = this.conflictCount ? null : sideLine(row, half);
      const selected = Boolean(anchor && range && inDraft(range, anchor.side, anchor.line));
      return h_flex()
        .flex_1()
        .min_w(0)
        .h_full()
        .gap(6)
        .items_center()
        .overflow_hidden()
        .when(right, (el) => el.border_l(1).border_color(t.border))
        .when(Boolean(background), (el) => el.bg(background))
        .when(!entry, (el) => el.bg(t.raised))
        .when(selected, (el) => el.bg(t.selection))
        .when(!this.conflictCount, (el) => el.child(plusGutter(anchor, this.hoverAnchor, markedLines, t)))
        .child(
          div()
            .w(codeSize() * 3.5)
            .flex_none()
            .text_right()
            .text_color(t.dim)
            .child(entry ? String(line ?? "") : ""),
        )
        .child(div().w(codeSize()).flex_none().text_color(color).child(sign))
        .child(
          div()
            .flex_1()
            .min_w(0)
            .overflow_hidden()
            .child(div().w(codeInnerW).flex_none().ml(-scrollX).whitespace_nowrap().child(this.codeText(entry, color))),
        );
    };
    return h_flex()
      .h(rowHeight())
      .w_full()
      .child(side(row.left, row.left?.old, "left", false))
      .child(side(row.right, row.right?.next, "right", true));
  },
};
