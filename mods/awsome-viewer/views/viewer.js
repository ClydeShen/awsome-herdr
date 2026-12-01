// A file in the centre pane or the preview column, editable in Herdr's editor where it can be
// saved (docs/REQUIREMENTS.md section 4.8), following the file as it changes on disk.
import { div } from "gpui-kit";
import { h_flex, v_flex, Editor } from "gpui-base";
import { focused, layout, panes, run, setShared, shared, spaces, theme } from "herdr";
import { isImage } from "../files/model.js";
import { fileCacheKey } from "../files/cache.js";
import { OPENING_MS, PRUNE_AFTER_MS, REQUESTS, viewerEntries } from "../actions/open.js";
import { hideSlot } from "../actions/zoom.js";
import { normalizeSlot, openSlotForSpace, patchSlotForSpace, reconcileSlotVisibility, slotForSpace, switchSlotSpace } from "../files/slot.js";
import { TEXT, FileIcon, Icon, Message } from "./ui.js";
import { LINE_BAR } from "./viewer-shared.js";
import { gotoOf } from "../files/goto.js";

// The preview column of the layout (docs/REQUIREMENTS.md section 4.4a): one viewer that shows the
// file any mod wrote to this key, { space, file: { path, root, on } }. It has no tab, so the
// tab registry, claiming and pruning below never see it.
export const SLOT = "awsome-viewer.slot";
export const SLOT_NODE = "preview";

export const viewerMethods = {
  activeSpaceId() {
    return spaces().find((s) => s.active)?.id ?? null;
  },

  slotNodeHidden() {
    const find = (node) => (node?.id === SLOT_NODE ? node : (node?.children ?? []).map(find).find(Boolean));
    const node = find(layout());
    return node ? Boolean(node.hidden) : true;
  },

  // What this tab shows: the registry, then what it was opened with, after a restart.
  viewerEntry() {
    if (this.slot) return slotForSpace(shared(SLOT), this.activeSpaceId());
    return viewerEntries()[this.viewerId] ?? null;
  },

  // The preview column reads and draws a file only while it is shown and the active space has an
  // open preview entry.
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
      if (this.dirty() && prev) {
        this.stashSlotDraft();
        cur = patchSlotForSpace(cur, prev, { silentDraft: true });
      }
      const { next, wantOpen } = switchSlotSpace(cur, active);
      setShared(SLOT, next);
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

  // Runs as the tab opens, which is when the focused tab is its own.
  claimTab() {
    if (this.slot) return;
    const entry = this.viewerEntry();
    const where = this.tabSpaces();
    const holds = (other) => Boolean(other.tab) && !this.wrongTab(other, where);
    // A tab recorded from another space isn't this one, so it keeps looking for its own.
    if (entry && holds(entry)) return;
    const space = entry?.space ?? this.viewerSpace;
    const tab = focused()?.tab;
    if (!tab || !panes().some((p) => p.tab === tab && p.mod === "awsome-viewer")) return;
    // Focus can sit in another space while this tab opens; that space's tab isn't this one.
    if ((where.get(tab) ?? space) !== space) return;
    const rest = Object.entries(viewerEntries())
      .filter(([id]) => id !== this.viewerId)
      .map(([, other]) => other);
    // A tab reopened behind another one must not take that one's place.
    if (rest.some((other) => holds(other) && other.tab === tab)) return;
    if (entry?.others?.includes(tab)) return;
    // Nor may it take the tab of a viewer here asked for after it, which hasn't claimed one yet.
    const unclaimed = (other) => (other.tab ? !holds(other) : this.viewerIsLive(other));
    const newer = (other) => other.space === space && (other.at ?? 0) > (entry?.at ?? 0) && unclaimed(other);
    if (rest.some((other) => newer(other) && other.others && !other.others.includes(tab))) return;
    // A click skips a viewer while its tab is wrong, so the space may have a new shared tab
    // by now; then this one becomes a tab you keep, leaving one shared tab per space.
    const sharedHere = rest.some((other) => other.space === space && other.preview && this.viewerIsLive(other) && !this.wrongTab(other, where));
    this.setViewer(this.viewerId, {
      tab,
      space,
      file: entry?.file ?? this.viewerFile,
      preview: (entry?.preview ?? false) && !sharedHere,
    });
  },

  // Runs first in render (main.js), so every frame of a viewer copy follows Herdr's live data and
  // the shared state. It only compares what it reads with what it last acted on; the work it finds
  // is queued with later(), and what waits for a clock arms a one-shot timer with wakeIn().
  follow(cx) {
    if (this.closed || this.startedAt === undefined) return;
    if (this.slot) {
      if (this.slotNeedsSync()) this.later(cx, (cx) => this.syncSlotSpace(cx), "slotSpacePending");
      this.followSlotFrame(cx);
    }
    this.followCleanup(cx);
    this.followPrune(cx);
    this.watch(
      cx,
      "requests",
      () => JSON.stringify(shared(REQUESTS) ?? {}),
      (cx) => this.takeRequests(cx),
    );
    if (this.answerWaiting()) this.later(cx, (cx) => this.takeAnswer(cx), "answerPending");
    if (this.clickWaiting()) this.later(cx, (cx) => this.takeStatusClick(cx), "clickPending");
    this.watch(
      cx,
      "status",
      () => JSON.stringify(this.statusItems()),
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
      () => JSON.stringify(this.headTarget()),
      () => this.publishHead(),
    );
  },

  // Requests from other mods (docs/REQUIREMENTS.md 4.0). The slot takes "preview" and writes the
  // slot itself; a tab takes "show" and "keep" addressed to its own ID and records the n it took in
  // its entry. Only a request newer than that n is taken, so a restart doesn't replay one, and a copy
  // that starts because the request showed it still takes it. "preview" and "show" may carry a line
  // (1-based) and a range ([startChar, endChar] in that line): the caret goes there (viewer-goto.js).
  takeRequests(_cx) {
    const asks = Object.values(shared(REQUESTS) ?? {});
    const newest = (list, seen) => list.filter((r) => r.n > seen).sort((a, b) => b.n - a.n)[0];
    if (this.slot) {
      const ask = newest(
        asks.filter((r) => r.kind === "preview"),
        shared(SLOT)?.n ?? 0,
      );
      if (ask) {
        this.slotSpace = ask.space;
        this.slotPending = { want: true, until: Date.now() + 1000 };
        setShared(SLOT, openSlotForSpace(shared(SLOT), { space: ask.space, file: ask.file, n: ask.n, goto: gotoOf(ask) }));
      }
      return;
    }
    const mine = asks.filter((r) => (r.kind === "show" || r.kind === "keep") && r.viewer === this.viewerId);
    const ask = newest(mine, viewerEntries()[this.viewerId]?.asked ?? 0);
    if (!ask) return;
    this.setViewer(this.viewerId, ask.kind === "keep" ? { preview: false, asked: ask.n } : { file: ask.file, asked: ask.n, goto: gotoOf(ask) });
  },

  // Queues fn as a task of its own, after this frame, then redraws. Work never starts in render.
  // The flag keeps one such task queued at a time; it clears first, so fn reads what changed meanwhile.
  later(cx, fn, flag) {
    if (this[flag]) return;
    this[flag] = true;
    cx.spawn(async (cx) => {
      await null;
      this[flag] = false;
      try {
        fn(cx);
      } finally {
        cx.notify();
      }
    });
  },

  // Queues fn when key() differs from what it was when fn last ran. The key is taken again after
  // fn, so what fn writes doesn't queue it again, and a throw in fn can't queue it forever.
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

  // A one-shot timer for something that waits for a clock: armed once per name, dropped on close.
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

  // Pruning waits out the start (PRUNE_AFTER_MS), so a restart keeps its tabs, and then runs when
  // the registry changes.
  followPrune(cx) {
    const wait = this.startedAt + PRUNE_AFTER_MS - Date.now();
    if (wait > 0) {
      this.wakeIn(cx, "prune", wait, (cx) => this.later(cx, () => this.pruneViewers(), "prunePending"));
      return;
    }
    this.watch(
      cx,
      "prune",
      () => JSON.stringify(viewerEntries()),
      () => this.pruneViewers(),
    );
  },

  // Each cleanup retry follows its own state (cleanupDue): a cooldown is a timer, work is a task.
  followCleanup(cx) {
    const due = this.cleanupDue();
    if (typeof due === "number") this.wakeIn(cx, "cleanup", due, (cx) => this.later(cx, (cx) => this.retryCleanup(cx), "cleanupPending"));
    else if (due === "now") this.later(cx, (cx) => this.retryCleanup(cx), "cleanupPending");
  },

  // A claim is asked again when what it depends on changes: the focused tab, the panes and spaces,
  // and the registry. A tab still opening blocks claims for OPENING_MS, and that ends with no change
  // Herdr reports, so its end is a timer.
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

  // The file this copy should show, as a key, or null when it shows that file already. The preview
  // column asks before it lets go of edited text, so the edits' state is in the key too.
  fileKey() {
    const file = this.viewerEntry()?.file ?? this.viewerFile;
    if (!file || (file.path === this.file?.path && file.root === this.file?.root && file.on === this.file?.on)) return null;
    return JSON.stringify([file, this.slot ? this.dirty() : false]);
  },

  syncFile(cx) {
    const file = this.viewerEntry()?.file ?? this.viewerFile;
    if (!file) return;
    if (file.path !== this.file?.path || file.root !== this.file?.root || file.on !== this.file?.on) {
      // The preview column asks before it lets go of edited text (docs/REQUIREMENTS.md 4.8);
      // until the answer comes it keeps showing the edited file.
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
      this.imageShown = null;
      this.imageFor = null;
      this.reading = null;
      this.diffing = null;
      this.text = undefined;
      this.problem = null;
      this.code?.release();
      this.code = null;
      // The operation bar closes silently: it belonged to the file before this one.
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
          draftAt: undefined,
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
          draftAt: undefined,
          lineInput: null,
          lineBad: false,
          lineFocused: false,
        });
      }
      this.hunks = [];
      this.openHunks = new Set();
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
      .text_size(TEXT.body);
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
          .child(div().min_w(0).truncate().max_w(260).font_medium().child(head.title))
          .when(Boolean(this.readOnlyReason()), (el) =>
            el.child(div().id("viewer-read-only").flex_none().tooltip(this.readOnlyReason()).child(Icon("pencil-simple-slash").text_color(t.dim))),
          )
          .when(Boolean(openIn), (el) => el.child(openIn))
          .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(this.headState().join(" · ")))
          .child(this.viewerActions({ floating: false })),
      );
    }
    // The operation bar shows over the editor only; the image, problem, preview and changed-lines
    // views have no editor for it to work on.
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
    else root.child(v_flex().flex_1().min_h(0).child(Editor.new(this.code).flex_1().min_h(0)));
    // There's no row of its own to sit in, so the actions float over the file's corner, under the
    // operation bar when it shows. On the file's own colour, nearly opaque, so the text under it
    // fades out without a box.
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
