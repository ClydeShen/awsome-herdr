import { div } from "gpui-kit";
import { h_flex, v_flex, Editor } from "gpui-base";
import { focused, layout, panes, run, setShared, shared, spaces, theme, window } from "herdr";
import { later as runLater } from "../later.js";
import { findLayoutNode } from "../layout.js";
import { isLight } from "../files/file-icons.js";
import { isImage } from "../files/model.js";
import { fileCacheKey } from "../files/paths.js";
import { OPENING_MS, PRUNE_AFTER_MS, REQUESTS, viewerEntries } from "../actions/open.js";
import { hideSlot } from "../actions/zoom.js";
import { normalizeSlot, openSlotForSpace, patchSlotForSpace, reconcileSlotVisibility, slotForSpace, switchSlotSpace } from "../files/slot.js";
import { HScrollbar, TEXT, FileIcon, Icon, Message, codeSize, zoomScale } from "./ui.js";
import { CHAR_WIDTH, LINE_BAR, LINE_COLUMNS } from "./viewer-shared.js";
import { applyWheelHorizontal, clampScrollOffset, contentWidth, maxScrollOffset, offsetFromThumbDrag, wheelHorizontalDelta } from "../hscroll.js";
import { applyWheelZoom } from "../wheel-zoom.js";
import { gotoOf } from "../files/goto.js";

export const SLOT = "awsome-viewer.slot";
export const SLOT_NODE = "preview";

export const viewerMethods = {
  activeSpaceId() {
    return spaces().find((s) => s.active)?.id ?? null;
  },

  slotNodeHidden() {
    const node = findLayoutNode(layout(), SLOT_NODE);
    return node ? Boolean(node.hidden) : true;
  },

  viewerEntry() {
    if (this.slot) return slotForSpace(shared(SLOT), this.activeSpaceId());
    return viewerEntries()[this.viewerId] ?? null;
  },

  slotShown() {
    const entry = this.viewerEntry();
    return !this.slotNodeHidden() && Boolean(entry?.open && entry?.file);
  },

  slotNeedsSync() {
    if (!this.slot) return false;
    const active = this.activeSpaceId();
    if (active !== this.slotSpace) return true;
    const nodeHidden = this.slotNodeHidden();
    const entry = slotForSpace(shared(SLOT), active);
    if (this.slotPending) {
      return Date.now() >= this.slotPending.until || this.slotPending.want !== nodeHidden;
    }
    return Boolean(nodeHidden && entry?.open);
  },

  syncSlotSpace(cx) {
    if (!this.slot || this.closed) return;
    this.takeRequests(cx);
    const active = this.activeSpaceId();
    const nodeHidden = this.slotNodeHidden();
    if (this.slotSpace === undefined) {
      this.slotSpace = active;
      const raw = shared(SLOT);
      const normalized = normalizeSlot(raw);
      if (raw && !raw.bySpace) setShared(SLOT, normalized);
      if (normalized.space && active && normalized.space !== active) {
        const { next, wantOpen } = switchSlotSpace(normalized, active);
        setShared(SLOT, next);
        if (wantOpen && nodeHidden) {
          this.slotPending = { want: true, until: Date.now() + 1000 };
          run("layout.show", { id: SLOT_NODE });
        } else if (!wantOpen && !nodeHidden) {
          this.slotPending = { want: false, until: Date.now() + 1000 };
          hideSlot();
        }
        cx?.notify();
      }
      return;
    }
    if (active !== this.slotSpace) {
      const prev = this.slotSpace;
      this.slotSpace = active;
      let cur = shared(SLOT);
      let stashed = false;
      if (this.dirty() && prev) {
        this.stashSlotDraft();
        cur = patchSlotForSpace(cur, prev, { silentDraft: true });
        stashed = true;
      }
      const { next, wantOpen } = switchSlotSpace(cur, active);
      if (stashed || wantOpen || !nodeHidden || Boolean(cur?.file)) setShared(SLOT, next);
      if (wantOpen && nodeHidden) {
        this.slotPending = { want: true, until: Date.now() + 1000 };
        run("layout.show", { id: SLOT_NODE });
      } else if (!wantOpen && !nodeHidden) {
        this.slotPending = { want: false, until: Date.now() + 1000 };
        hideSlot();
      }
      if (wantOpen) this.syncFile(cx);
      cx?.notify();
      return;
    }
    const res = reconcileSlotVisibility({
      slot: shared(SLOT),
      activeSpaceId: active,
      nodeHidden,
      pending: this.slotPending,
      now: Date.now(),
    });
    this.slotPending = res.pending;
    if (res.changed) {
      setShared(SLOT, res.slot);
      cx?.notify();
    }
  },

  claimTab() {
    if (this.slot) return;
    const entry = this.viewerEntry();
    const where = this.tabSpaces();
    const holds = (other) => Boolean(other.tab) && !this.wrongTab(other, where);

    if (entry && holds(entry)) return;
    const space = entry?.space ?? this.viewerSpace;
    const tab = focused()?.tab;
    if (!tab || !panes().some((p) => p.tab === tab && p.mod === "awsome-viewer")) return;

    if ((where.get(tab) ?? space) !== space) return;
    const rest = Object.entries(viewerEntries())
      .filter(([id]) => id !== this.viewerId)
      .map(([, other]) => other);

    if (rest.some((other) => holds(other) && other.tab === tab)) return;
    if (entry?.others?.includes(tab)) return;

    const unclaimed = (other) => (other.tab ? !holds(other) : this.viewerIsLive(other));
    const newer = (other) => other.space === space && (other.at ?? 0) > (entry?.at ?? 0) && unclaimed(other);
    if (rest.some((other) => newer(other) && other.others && !other.others.includes(tab))) return;

    const sharedHere = rest.some((other) => other.space === space && other.preview && this.viewerIsLive(other) && !this.wrongTab(other, where));
    this.setViewer(this.viewerId, {
      tab,
      space,
      file: entry?.file ?? this.viewerFile,
      preview: (entry?.preview ?? false) && !sharedHere,
    });
  },

  follow(cx) {
    if (this.closed || this.startedAt === undefined) return;
    const active = window()?.active !== false;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (refocused) {
      this.fileDirty = true;
      this.later(cx, (cx) => this.reloadFile(cx), "reloadPending");
    }
    this.watch(
      cx,
      "requests",
      () =>
        Object.entries(shared(REQUESTS) ?? {})
          .map(([k, v]) => `${k}:${v?.n ?? 0}`)
          .join(","),
      (cx) => this.takeRequests(cx),
    );
    if (this.slot) {
      if (this.slotNeedsSync()) this.later(cx, (cx) => this.syncSlotSpace(cx), "slotSpacePending");
      this.followSlotFrame(cx);
    }
    if (this.cacheSweepNeeded()) this.later(cx, (cx) => this.sweepCache(cx), "cleanupPending");
    this.followPrune(cx);
    if (this.answerWaiting()) this.later(cx, (cx) => this.takeAnswer(cx), "answerPending");
    if (this.clickWaiting()) this.later(cx, (cx) => this.takeStatusClick(cx), "clickPending");
    this.watch(
      cx,
      "status",
      () => this.statusKey(),
      (cx) => this.syncStatus(cx),
    );
    if (this.slot && !this.slotShown()) return;
    this.followClaim(cx);
    this.watch(
      cx,
      "file",
      () => this.fileKey() ?? "",
      (cx) => this.syncFile(cx),
    );
    if (this.gotoWaiting()) this.later(cx, (cx) => this.gotoStep(cx), "gotoPending");
    this.watch(
      cx,
      "head",
      () => this.headKey(),
      () => this.publishHead(),
    );
  },

  statusKey() {
    const active = this.isActive();
    const shown = this.editorShown();
    const term = Boolean(focused()?.terminal);
    const edFocus = Boolean(this.editorFocused);
    if (!active || !shown || (term && !edFocus)) return `${active}|${shown}|${term}|${edFocus}|${Boolean(this.statusShown)}`;
    const range = this.code?.selected_range();
    const len = (this.text ?? this.code?.value() ?? "").length;
    const indent = this.indent?.type ? `${this.indent.type}:${this.indent.amount}` : "";
    return `${active}|${shown}|${term}|${edFocus}|${range?.start ?? 0}:${range?.end ?? 0}|${len}|${indent}|${Boolean(this.bom)}|${this.eol === "\r\n"}|${Boolean(this.wrapped)}|${this.editable()}|${this.readOnlyReason() ?? ""}`;
  },

  headKey() {
    const entry = this.viewerEntry();
    const tab = entry && !this.wrongTab(entry) ? entry.tab : null;
    const pane = tab ? (panes().find((p) => p.mod === "awsome-viewer" && p.tab === tab)?.pane ?? "") : "";
    return `${pane}|${this.file?.path ?? ""}|${this.dirty()}|${Boolean(this.deleted)}|${Boolean(entry?.preview)}|${isLight(theme().background)}`;
  },

  takeRequests(cx) {
    const asks = Object.values(shared(REQUESTS) ?? {});
    const newest = (list, seen) => list.filter((r) => r.n > seen).sort((a, b) => b.n - a.n)[0];
    if (this.slot) {
      const ask = newest(
        asks.filter((r) => r.kind === "preview"),
        shared(SLOT)?.n ?? 0,
      );
      if (ask) {
        let cur = shared(SLOT);
        if (this.slotSpace && this.slotSpace !== ask.space && this.dirty()) {
          this.stashSlotDraft();
          cur = patchSlotForSpace(cur, this.slotSpace, { silentDraft: true });
        }
        this.slotSpace = ask.space;
        this.slotPending = { want: true, until: Date.now() + 1000 };
        setShared(SLOT, openSlotForSpace(cur, { space: ask.space, file: ask.file, n: ask.n, goto: gotoOf(ask) }));
        if (ask.space === this.activeSpaceId()) this.syncFile(cx);
      }
      return;
    }
    const mine = asks.filter((r) => (r.kind === "show" || r.kind === "keep") && r.viewer === this.viewerId);
    const ask = newest(mine, viewerEntries()[this.viewerId]?.asked ?? 0);
    if (!ask) return;
    this.setViewer(this.viewerId, ask.kind === "keep" ? { preview: false, asked: ask.n } : { file: ask.file, asked: ask.n, goto: gotoOf(ask) });
  },

  later(cx, fn, flag) {
    runLater(this, cx, fn, flag);
  },

  watch(cx, name, key, fn) {
    this.seen ??= {};
    if (key() === this.seen[name]) return;
    this.later(
      cx,
      (cx) => {
        try {
          fn(cx);
        } finally {
          this.seen[name] = key();
        }
      },
      `${name}Pending`,
    );
  },

  wakeIn(cx, name, ms, fn) {
    this.wakes ??= {};
    if (this.wakes[name]) return;
    this.wakes[name] = cx.timer.after(ms, (cx) => {
      this.wakes[name] = null;
      if (!this.closed) fn(cx);
    });
  },

  stopWakes() {
    for (const task of Object.values(this.wakes ?? {})) task?.cancel();
    this.wakes = {};
  },

  followPrune(cx) {
    const wait = this.startedAt + PRUNE_AFTER_MS - Date.now();
    if (wait > 0) {
      this.wakeIn(cx, "prune", wait, (cx) => this.later(cx, () => this.pruneViewers(), "prunePending"));
      return;
    }
    this.watch(
      cx,
      "prune",
      () =>
        Object.entries(viewerEntries())
          .map(([k, v]) => `${k}:${v?.tab ?? ""}:${v?.at ?? 0}`)
          .join(","),
      () => this.pruneViewers(),
    );
  },

  followClaim(cx) {
    if (this.slot) return;
    this.watch(
      cx,
      "claim",
      () => this.claimKey(),
      () => this.claimTab(),
    );
    const ends = Object.values(viewerEntries())
      .filter((entry) => !entry.tab && Date.now() - (entry.at ?? 0) < OPENING_MS)
      .map((entry) => (entry.at ?? 0) + OPENING_MS);
    if (ends.length) this.wakeIn(cx, "claim", Math.min(...ends) - Date.now(), (cx) => this.later(cx, () => this.claimTab(), "claimPending"));
  },

  claimKey() {
    return JSON.stringify([this.viewerId, focused()?.tab ?? null, [...this.tabSpaces()], panes().map((p) => [p.tab, p.mod]), viewerEntries()]);
  },

  fileKey() {
    const file = this.viewerEntry()?.file ?? this.viewerFile;
    if (!file || (file.path === this.file?.path && file.root === this.file?.root && file.on === this.file?.on)) return null;
    return JSON.stringify([file, this.slot ? this.dirty() : false]);
  },

  syncFile(cx) {
    const file = this.viewerEntry()?.file ?? this.viewerFile;
    if (!file) return;
    if (file.path !== this.file?.path || file.root !== this.file?.root || file.on !== this.file?.on) {
      if (this.slot && this.dirty()) {
        this.askToLetGo(
          cx,
          () => {},
          () => {
            const active = this.activeSpaceId();
            if (active && this.file) setShared(SLOT, patchSlotForSpace(shared(SLOT), active, { file: { ...this.file } }));
          },
        );
        return;
      }
      this.file = { ...file };
      this.syncFileWatch();
      this.imageShown = null;
      this.imageFor = null;
      this.reading = null;
      this.diffing = null;
      this.text = undefined;
      this.problem = null;
      this.code?.release();
      this.code = null;

      if (this.lineInput) this.lineInput.release();
      this.resetAiEdit();
      const cached = !isImage(file.path) && !this.gutterOn ? this.fileCache?.get(fileCacheKey(file)) : null;
      if (cached) {
        Object.assign(this, {
          raw: cached.raw,
          base: cached.base,
          eol: cached.eol,
          bom: cached.bom,
          baseEol: cached.eol,
          truncated: cached.truncated,
          deleted: false,
          text: cached.text,
          editorFocused: false,
          draftText: undefined,
          lineInput: null,
          lineBad: false,
          lineFocused: false,
        });
        this.code = this.newCode(file, cached.text);
      } else {
        Object.assign(this, {
          raw: undefined,
          base: undefined,
          eol: "\n",
          bom: false,
          baseEol: "\n",
          truncated: false,
          deleted: false,
          editorFocused: false,
          draftText: undefined,
          lineInput: null,
          lineBad: false,
          lineFocused: false,
        });
      }
      this.hunks = [];
      this.openHunks = new Set();
      this.editorScrollX = 0;
      this.linesScrollX = 0;
      this.aiScrollX = 0;
      this.hScrollDrag = null;
      this.readFile(cx);
      this.readHunks(cx);
      cx.notify();
    }
  },

  viewerView(cx) {
    const t = theme();
    if (this.slot && !this.slotShown()) return this.slotFrame(v_flex().id("awsome-viewer-viewer").size_full().bg(t.background), t);
    const head = this.viewerHead();
    const inHeader = !this.slot && this.headerShowsTitle();
    const root = v_flex()
      .id("awsome-viewer-viewer")
      .relative()
      .size_full()
      .min_w(0)
      .min_h(0)
      .overflow_hidden()
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(TEXT.body)
      .on_scroll_wheel((event, cx) => applyWheelZoom(this, event, cx, run))
      .on_window_mouse_move((event, cx) => {
        if (!this.hScrollDrag) return;
        const dx = event.position.x / zoomScale() - this.hScrollDrag.startX;
        const next = offsetFromThumbDrag(this.hScrollDrag.startOffset, dx, this.hScrollDrag.maxThumbX, this.hScrollDrag.maxOffset);
        const keyMap = { editor: "editorScrollX", ai: "aiScrollX", lines: "linesScrollX" };
        const key = keyMap[this.hScrollDrag.target] ?? "linesScrollX";
        if (next !== this[key]) {
          this[key] = next;
          cx.notify();
        }
      })
      .on_window_mouse_up("left", (_event, cx) => {
        if (!this.hScrollDrag) return;
        this.hScrollDrag = null;
        cx.notify();
      });
    if (this.slot) this.slotFrame(root, t);
    if (!inHeader && head) {
      const openIn = this.openInButton("top_left");
      root.child(
        h_flex()
          .id("viewer-bar")
          .on_hover((hovered, cx) => {
            this.hovered = hovered;
            cx.notify();
          })
          .h(30)
          .flex_none()
          .px(10)
          .gap(8)
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .text_size(TEXT.small)
          .child(FileIcon({ icons: this.fileIcons, path: this.file.path, color: t.dim, t }))
          .child(
            div()
              .id("viewer-bar-title")
              .min_w(0)
              .truncate()
              .max_w(260)
              .font_medium()
              .tooltip(this.dirty() ? `${this.file.path} · Unsaved changes` : this.file.path)
              .child(head.title),
          )
          .when(Boolean(this.readOnlyReason()), (el) =>
            el.child(div().id("viewer-read-only").flex_none().tooltip(this.readOnlyReason()).child(Icon("pencil-simple-slash").text_color(t.dim))),
          )
          .when(Boolean(openIn), (el) => el.child(openIn))
          .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(this.headState().join(" · ")))
          .child(this.viewerActions({ floating: false })),
      );
    }

    const editorShown = !(this.file && isImage(this.file.path)) && !this.problem && this.text !== undefined && !this.showsPreview() && !this.gutterOn;
    const aiReviewShown = editorShown && this.aiReviewActive();
    const aiBarShown = editorShown && !aiReviewShown && Boolean(this.aiBarOpen || this.aiWaiting);
    const barShown = editorShown && !aiReviewShown && !aiBarShown && Boolean(this.lineInput);
    if (aiBarShown) root.child(this.aiEditBar(t));
    else if (barShown) root.child(this.lineBar(t));
    if (this.file && isImage(this.file.path)) root.child(this.imageView());
    else if (this.problem) root.child(Message(this.problem));
    else if (this.text === undefined) root.child(Message(head ? "Loading…" : "This tab has no file."));
    else if (this.showsPreview()) root.child(this.previewView(cx));
    else if (this.gutterOn) root.child(this.linesView(cx));
    else if (aiReviewShown) root.child(this.aiReviewView(cx));
    else {
      const maxCols = this.maxLineCols();
      const viewportW = Math.max(200, this.viewerViewportWidth || 600);
      const editorContentW = contentWidth(maxCols, codeSize() * CHAR_WIDTH, Math.ceil((LINE_COLUMNS + 4) * codeSize()));
      const maxOffset = this.wrapped ? 0 : maxScrollOffset(editorContentW, viewportW);
      const scrollX = clampScrollOffset(this.editorScrollX ?? 0, maxOffset);
      const needsHScroll = maxOffset > 0;
      const hscroll = HScrollbar({
        id: "viewer-editor-hscroll",
        offset: scrollX,
        contentW: this.wrapped ? viewportW : editorContentW,
        viewportW,
        trackW: viewportW,
        dragging: this.hScrollDrag?.target === "editor",
        hovered: this.hScrollHover === "editor",
        onHover: (over, cx) => {
          const next = over ? "editor" : false;
          if (this.hScrollHover !== next) {
            this.hScrollHover = next;
            cx.notify();
          }
        },
        onStartDrag: (drag, cx) => {
          this.hScrollDrag = { ...drag, target: "editor" };
          if (drag.jumped !== null) this.editorScrollX = drag.jumped;
          cx.notify();
        },
      });
      root.child(
        v_flex()
          .flex_1()
          .min_h(0)
          .min_w(0)
          .w_full()
          .child(
            div()
              .id("viewer-editor-viewport")
              .flex_1()
              .min_h(0)
              .min_w(0)
              .w_full()
              .overflow_hidden()
              .on_size_change((size, cx) => {
                const width = size.width / zoomScale();
                if (Math.abs(width - (this.viewerViewportWidth || 0)) > 1) {
                  this.viewerViewportWidth = width;
                  this.editorScrollX = clampScrollOffset(this.editorScrollX ?? 0, maxOffset);
                  cx.notify();
                }
              })
              .on_scroll_wheel((e, cx) => {
                if (e.modifiers?.alt) return;
                const dx = wheelHorizontalDelta(e);
                if (!dx || maxOffset <= 0) return;
                const next = applyWheelHorizontal(scrollX, dx, maxOffset);
                if (next !== this.editorScrollX) {
                  this.editorScrollX = next;
                  cx.notify();
                }
                cx.stop_propagation();
              })
              .child(
                div()
                  .h_full()
                  .when(needsHScroll, (el) => el.w(editorContentW).flex_none().ml(-scrollX))
                  .when(!needsHScroll, (el) => el.w_full())
                  .child(Editor.new(this.code).size_full()),
              ),
          )
          .when(Boolean(hscroll), (el) => el.child(hscroll)),
      );
    }

    if (inHeader && !aiReviewShown)
      root.child(
        div()
          .absolute()
          .top(6 + (barShown || aiBarShown ? 2 * LINE_BAR.pad + LINE_BAR.input + 1 : 0))
          .right(18)
          .p(3)
          .rounded(7)
          .bg(`${t.background.slice(0, 7)}E6`)
          .child(this.viewerActions({ floating: true })),
      );
    return root;
  },
};
