import { div } from "gpui-kit";
import { h_flex, v_flex, TextareaState, VirtualListScrollHandle } from "gpui-base";
import { agents, theme } from "herdr";
import { canAdd, newComment, sendState } from "../review.js";
import { clampResultHeight, hitConflictButton } from "../git/conflict.js";
import { GEOMETRY, extendDraft, formButtons, formHeight, hitButton, itemAt, sideLine, sideLines } from "../review-layout.js";
import { addComment, codeForRange, deleteComment, pickReviewAgent, updateComment } from "../review-store.js";
import { TEXT, codeFont, zoomScale } from "./ui.js";
import { offsetFromThumbDrag } from "../hscroll.js";
import { TextBox } from "./ui-controls.js";

function agentLabel(agent) {
  return agent ? agent.pane_name || agent.program?.name || agent.title || "Agent" : null;
}

function agentStatusColor(t, status) {
  if (status === "working") return t.working;
  if (status === "blocked") return t.blocked;
  if (status === "done") return t.done;
  return t.dim;
}

function rowAnchorAt(row, x, split, layoutWidth) {
  if (!split) return sideLine(row);
  return sideLine(row, x >= layoutWidth / 2 ? "right" : "left");
}

function sameAnchor(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.side === b.side && a.line === b.line;
}

function buttonLabel(id, anyway) {
  if (id === "cancel") return "Cancel";
  if (id === "single") return anyway ? "Send anyway" : "Send now";
  if (id === "review") return "Add to review";
  if (id === "delete") return "Delete";
  return "Save";
}

function isButtonDisabled(id, hasBody, canSendSingle) {
  if (id === "cancel" || id === "delete") return false;
  if (id === "single") return !hasBody || !canSendSingle;
  return !hasBody;
}

function buttonTextColor(t, isDelete, disabled) {
  if (isDelete) return t.accent_foreground;
  return disabled ? t.dim : t.foreground;
}

function renderFormButton(b, { t, hasBody, canSendSingle, anyway }) {
  const isDelete = b.id === "delete";
  const disabled = isButtonDisabled(b.id, hasBody, canSendSingle);
  const label = buttonLabel(b.id, anyway);
  return h_flex()
    .absolute()
    .left(b.x)
    .top(b.y)
    .w(b.w)
    .h(b.h)
    .items_center()
    .justify_center()
    .rounded(6)
    .bg(isDelete ? t.blocked : t.raised)
    .when(!isDelete, (el) => el.border_1().border_color(t.input))
    .text_size(TEXT.small)
    .text_color(buttonTextColor(t, isDelete, disabled))
    .disabled(disabled)
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => (isDelete ? s.opacity(0.9) : s.bg(t.hover))))
    .child(label);
}

export const diffReviewMethods = {
  initDiffReview() {
    this.diffScroll = VirtualListScrollHandle.new();
    this.resultScroll = VirtualListScrollHandle.new();
    this.resultRows = [];
    const savedH = Number(localStorage.getItem("conflict-result-height"));
    this.resultHeight = Number.isFinite(savedH) && savedH >= 120 ? savedH : null;
    this.resizingResult = null;
    this.conflictSplitHeight = 600;
    this.diffSyncPending = false;
    this.resultSyncPending = false;
    this.diffViewportWidth = 600;
    this.hoverAnchor = null;
    this.hoverConflictBtn = null;
    this.conflictUndoStack = [];
    this.activeConflict = -1;
    this.draft = null;
    this.dragAnchor = null;
    this.dragRange = null;
    this.reviewInput = null;
    this.reviewBody = "";
    this.reviewInputFocused = false;
    this.pendingDraftAction = null;
  },

  resetDiffReview() {
    this.resultRows = [];
    this.hoverAnchor = null;
    this.hoverConflictBtn = null;
    this.conflictUndoStack = [];
    this.activeConflict = -1;
    this.draft = null;
    this.dragAnchor = null;
    this.dragRange = null;
    this.reviewBody = "";
    this.reviewInputFocused = false;
    this.pendingDraftAction = null;
    this.reviewSendError = null;
    if (this.reviewInput) {
      this.reviewInput.release();
      this.reviewInput = null;
    }
  },

  pointerCoords(event) {
    const pos = event.local_position;
    if (!pos) return null;
    const zoom = zoomScale();
    return {
      x: pos.x / zoom,
      listY: pos.y / zoom + this.diffScroll.offset().y,
    };
  },

  gutterHit(row, x, split, layoutWidth, codeX) {
    if (this.conflictCount) return null;
    if (!split) return x >= 0 && x < codeX ? sideLine(row) : null;
    const halfW = layoutWidth / 2;
    if (x >= 0 && x < codeX) return sideLine(row, "left");
    if (x >= halfW && x < halfW + codeX) return sideLine(row, "right");
    return null;
  },

  updateDragRange(item, x, split, layoutWidth, cx) {
    if (!item || item.type !== "row") return;
    const anchor = rowAnchorAt(item.row, x, split, layoutWidth);
    if (!anchor || anchor.side !== this.dragAnchor.side) return;
    const start = Math.min(this.dragAnchor.line, anchor.line);
    const end = Math.max(this.dragAnchor.line, anchor.line);
    if (this.dragRange && this.dragRange.start === start && this.dragRange.end === end) return;
    this.dragRange = { side: this.dragAnchor.side, start, end };
    cx.notify();
  },

  updateConflictHover(hit, item, coords, layoutWidth, sizes, cx) {
    const id =
      item && item.type === "row" && item.row.conflictIndex !== undefined
        ? hitConflictButton(coords.x, coords.listY - hit.top, layoutWidth, sizes[hit.index])
        : null;
    const nextBtn = id ? { index: item.row.conflictIndex, id } : null;
    if (nextBtn?.index !== this.hoverConflictBtn?.index || nextBtn?.id !== this.hoverConflictBtn?.id) {
      this.hoverConflictBtn = nextBtn;
      cx.notify();
    }
  },

  handleDiffMouseMove(event, cx, sizes, items, split, layoutWidth, _codeX) {
    if (this.scope === "head") return;
    const coords = this.pointerCoords(event);
    if (!coords) return;
    const hit = itemAt(coords.listY, sizes);
    const item = hit ? items[hit.index] : null;
    if (this.dragAnchor) {
      this.updateDragRange(item, coords.x, split, layoutWidth, cx);
      return;
    }
    if (this.conflictCount && !this.on) {
      this.updateConflictHover(hit, item, coords, layoutWidth, sizes, cx);
      return;
    }
    const nextHover = item && item.type === "row" && !this.conflictCount ? rowAnchorAt(item.row, coords.x, split, layoutWidth) : null;
    if (!sameAnchor(nextHover, this.hoverAnchor)) {
      this.hoverAnchor = nextHover;
      cx.notify();
    }
  },

  handleDiffHover(over, cx) {
    if (!over && !this.dragAnchor && (this.hoverAnchor !== null || this.hoverConflictBtn !== null)) {
      this.hoverAnchor = null;
      this.hoverConflictBtn = null;
      cx.notify();
    }
  },

  handleFormMouseDown(item, x, localY, cx, layoutWidth, codeX) {
    const btn = hitButton(x, localY, layoutWidth, codeX, Boolean(item.draft.editing));
    if (!btn) return;
    cx.stop_propagation();
    if (btn === "cancel") this.requestCloseDraft(null, cx);
    else if (btn === "single") this.sendSingleComment(cx);
    else if (btn === "review" || btn === "update") this.saveDraftComment(cx);
    else if (btn === "delete") this.deleteEditingComment(cx);
  },

  handleRowMouseDown(item, x, event, cx, split, layoutWidth, codeX) {
    const anchor = this.gutterHit(item.row, x, split, layoutWidth, codeX);
    if (!anchor) return;
    cx.stop_propagation();
    if (event.modifiers.shift && this.draft && !this.draft.editing && this.draft.side === anchor.side) {
      this.draft = extendDraft(this.draft, anchor.side, anchor.line);
      cx.notify();
      return;
    }
    this.dragAnchor = anchor;
    this.dragRange = { side: anchor.side, start: anchor.line, end: anchor.line };
    cx.notify();
  },

  handleDiffMouseDown(event, cx, sizes, items, split, layoutWidth, codeX) {
    if (this.scope === "head") return;
    const coords = this.pointerCoords(event);
    if (!coords) return;
    const hit = itemAt(coords.listY, sizes);
    if (!hit) return;
    const item = items[hit.index];
    const localY = coords.listY - hit.top;
    if (item.type === "form") {
      this.handleFormMouseDown(item, coords.x, localY, cx, layoutWidth, codeX);
      return;
    }
    if (item.type === "note") {
      if (coords.x >= codeX && coords.x <= layoutWidth - GEOMETRY.padRight) {
        cx.stop_propagation();
        const c = item.comment;
        this.requestOpenDraft({ side: c.side, start: c.start_line ?? c.line, end: c.line }, c, cx);
      }
      return;
    }
    if (item.type === "row") {
      if (this.conflictCount && !this.on && item.row.conflictIndex !== undefined) {
        const btn = hitConflictButton(coords.x, localY, layoutWidth, sizes[hit.index]);
        if (btn) {
          cx.stop_propagation();
          this.resolveConflictBlock(item.row.conflictIndex, btn, cx);
          return;
        }
      }
      this.handleRowMouseDown(item, coords.x, event, cx, split, layoutWidth, codeX);
    }
  },

  handleDiffWindowMouseMove(event, cx) {
    if (this.diffHScrollDrag) {
      const dx = event.position.x / zoomScale() - this.diffHScrollDrag.startX;
      const next = offsetFromThumbDrag(this.diffHScrollDrag.startOffset, dx, this.diffHScrollDrag.maxThumbX, this.diffHScrollDrag.maxOffset);
      if (next !== this.diffScrollX) {
        this.diffScrollX = next;
        cx.notify();
      }
      return;
    }
    if (this.resultHScrollDrag) {
      const dx = event.position.x / zoomScale() - this.resultHScrollDrag.startX;
      const next = offsetFromThumbDrag(this.resultHScrollDrag.startOffset, dx, this.resultHScrollDrag.maxThumbX, this.resultHScrollDrag.maxOffset);
      if (next !== this.resultScrollX) {
        this.resultScrollX = next;
        cx.notify();
      }
      return;
    }
    if (!this.resizingResult) return;
    const dy = this.resizingResult.startY - event.position.y / zoomScale();
    const next = clampResultHeight(this.resizingResult.startH + dy, this.conflictSplitHeight || 600);
    if (next !== this.resultHeight) {
      this.resultHeight = next;
      cx.notify();
    }
  },

  handleDiffMouseUp(cx) {
    if (this.diffHScrollDrag || this.resultHScrollDrag) {
      this.diffHScrollDrag = null;
      this.resultHScrollDrag = null;
      cx.notify();
      return;
    }
    if (this.resizingResult) {
      this.resizingResult = null;
      if (this.resultHeight) localStorage.setItem("conflict-result-height", String(this.resultHeight));
      cx.notify();
      return;
    }
    if (!this.dragAnchor) return;
    const range = this.dragRange ?? { side: this.dragAnchor.side, start: this.dragAnchor.line, end: this.dragAnchor.line };
    this.dragAnchor = null;
    this.dragRange = null;
    this.requestOpenDraft(range, null, cx);
  },

  openDraft(range, editingComment, cx) {
    if (this.reviewInput) this.reviewInput.release();
    const initial = editingComment ? editingComment.body : "";
    const input = TextareaState.new({ placeholder: "Leave a comment", rows: 4, value: initial });
    input.on("change", (_e, cx) => {
      this.reviewBody = input.value();
      cx.notify();
    });
    input.on("focus", (_e, cx) => {
      this.reviewInputFocused = true;
      cx.notify();
    });
    input.on("blur", (_e, cx) => {
      this.reviewInputFocused = false;
      cx.notify();
    });
    input.focus();
    this.reviewInput = input;
    this.draft = {
      side: range.side,
      start: range.start,
      end: range.end,
      editing: editingComment ? editingComment.id : null,
    };
    this.reviewBody = initial;
    this.reviewInputFocused = true;
    this.reviewSendError = null;
    cx.notify();
  },

  closeDraft() {
    this.draft = null;
    this.reviewBody = "";
    this.reviewInputFocused = false;
    this.reviewSendError = null;
    if (this.reviewInput) {
      this.reviewInput.release();
      this.reviewInput = null;
    }
  },

  hasUnsavedDraft() {
    if (!this.draft) return false;
    if (this.draft.editing) {
      const existing = this.allComments().find((c) => c.id === this.draft.editing);
      return this.reviewBody.trim() !== (existing ? existing.body : "");
    }
    return this.reviewBody.trim() !== "";
  },

  requestOpenDraft(range, editingComment, cx) {
    this.requestCloseDraft((cx) => this.openDraft(range, editingComment, cx), cx);
  },

  requestCloseDraft(nextAction, cx) {
    if (!this.hasUnsavedDraft()) {
      this.closeDraft();
      if (nextAction) nextAction(cx);
      cx.notify();
      return;
    }
    this.pendingDraftAction = nextAction;
    this.openAsk({
      reply: "review-discard-confirmed",
      text: { title: "Discard this comment?", names: [], action: "Discard", danger: true, dontAsk: null },
    });
    cx.notify();
  },

  handleReviewDiscardConfirm(cx) {
    const next = this.pendingDraftAction;
    this.pendingDraftAction = null;
    this.closeDraft();
    if (next) next(cx);
    cx.notify();
  },

  buildDraftComment() {
    const lines = sideLines(this.rows)[this.draft.side];
    const code = codeForRange(lines, this.draft.start, this.draft.end);
    return newComment({
      root: this.root,
      on: this.on ?? null,
      path: this.path,
      side: this.draft.side,
      start_line: Math.min(this.draft.start, this.draft.end),
      line: Math.max(this.draft.start, this.draft.end),
      body: this.reviewBody,
      code,
    });
  },

  saveDraftComment(cx) {
    if (!this.draft || !canAdd(this.reviewBody)) return;
    const all = this.allComments();
    if (this.draft.editing) {
      this.saveComments(updateComment(all, this.draft.editing, this.reviewBody));
    } else {
      this.saveComments(addComment(all, this.buildDraftComment()));
    }
    this.closeDraft();
    cx.notify();
  },

  sendSingleComment(cx) {
    if (!this.draft || !canAdd(this.reviewBody) || this.reviewSending) return;
    const comment = this.buildDraftComment();
    this.sendReviewComments([comment], "", this.diffSpace, cx, () => this.closeDraft());
  },

  deleteEditingComment(cx) {
    if (!this.draft || !this.draft.editing) return;
    this.saveComments(deleteComment(this.allComments(), this.draft.editing));
    this.closeDraft();
    cx.notify();
  },

  diffKeyDown(event, cx) {
    if (!this.draft && this.diffFile()?.conflict && !this.on) {
      const mod = event.modifiers.control || event.modifiers.platform;
      if (mod && event.key === "z" && !event.modifiers.shift && this.conflictUndoStack?.length > 0) {
        cx.stop_propagation();
        this.undoConflictBlock(cx);
      }
      return;
    }
    if (!this.draft) return;
    if (event.key === "escape") {
      cx.stop_propagation();
      this.requestCloseDraft(null, cx);
      return;
    }
    const mod = event.modifiers.control || event.modifiers.platform;
    if (event.key === "enter" && mod && canAdd(this.reviewBody)) {
      cx.stop_propagation();
      this.saveDraftComment(cx);
    }
  },

  formStatusNote(t, st, agent, agentName, buttons, editing, codeX) {
    if (editing) return null;
    const maxW = buttons[0].x - codeX - GEOMETRY.buttonGap;
    if (maxW <= 16) return null;
    const noteText = this.reviewSendError ?? st.message;
    const row = h_flex().absolute().left(codeX).bottom(GEOMETRY.boxPadY).h(GEOMETRY.button).max_w(maxW).items_center().text_size(TEXT.caption);
    if (noteText) {
      const color = this.reviewSendError || st.tone === "blocked" ? t.blocked : t.dim;
      return row.text_color(color).child(div().min_w(0).truncate().child(noteText));
    }
    return row
      .gap(6)
      .text_color(t.muted)
      .child(div().size(8).flex_none().rounded_full().bg(agentStatusColor(t, agent.status)))
      .child(div().min_w(0).truncate().child(`To ${agentName}`));
  },

  renderFormRow(draft, layoutWidth, codeX) {
    const t = theme();
    const first = Math.min(draft.start, draft.end);
    const last = Math.max(draft.start, draft.end);
    const rangeLabel = first === last ? `Commenting on line ${first}` : `Commenting on lines ${first}-${last}`;
    const editing = Boolean(draft.editing);
    const agent = pickReviewAgent(agents(), this.diffSpace, this.reviewAgentAddress);
    const agentName = agentLabel(agent);
    const st = sendState(agent ? agent.status : null, agentName);
    const buttons = formButtons(layoutWidth, codeX, editing);
    const hasBody = canAdd(this.reviewBody);
    const statusNote = this.formStatusNote(t, st, agent, agentName, buttons, editing, codeX);

    return v_flex()
      .w(layoutWidth)
      .h(formHeight())
      .relative()
      .pt(GEOMETRY.boxPadY)
      .pb(GEOMETRY.boxPadY)
      .pl(codeX)
      .pr(GEOMETRY.padRight)
      .gap(GEOMETRY.boxGap)
      .child(div().h(GEOMETRY.boxLabel).flex_none().text_size(TEXT.caption).text_color(t.muted).child(rangeLabel))
      .child(
        TextBox({ id: "diff-review-input", state: this.reviewInput, focused: this.reviewInputFocused, label: "Review comment", height: GEOMETRY.boxInput }),
      )
      .when(Boolean(statusNote), (el) => el.child(statusNote))
      .children(
        buttons.map((b) =>
          renderFormButton(b, {
            t,
            hasBody,
            canSendSingle: st.can && !this.reviewSending,
            anyway: st.anyway,
          }),
        ),
      );
  },

  renderNoteRow(comment, outdated, layoutWidth, codeX, height) {
    const t = theme();
    const first = comment.start_line ?? comment.line;
    const baseLoc = first === comment.line ? `Line ${comment.line}` : `Lines ${first}-${comment.line}`;
    const loc = comment.side === "LEFT" ? `${baseLoc} (removed)` : baseLoc;
    return div()
      .w(layoutWidth)
      .h(height)
      .pl(codeX)
      .pr(GEOMETRY.padRight)
      .py(GEOMETRY.noteMargin)
      .child(
        v_flex()
          .w_full()
          .h(height - GEOMETRY.noteMargin * 2)
          .px(GEOMETRY.notePadX)
          .py(GEOMETRY.notePadY)
          .gap(GEOMETRY.noteGap)
          .rounded(8)
          .bg(t.raised)
          .border_1()
          .border_color(t.border)
          .overflow_hidden()
          .cursor_pointer()
          .child(
            h_flex()
              .h(GEOMETRY.noteLabel)
              .flex_none()
              .gap(6)
              .items_center()
              .child(div().px(5).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child("Pending"))
              .when(outdated, (el) => el.child(div().px(5).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.working).child("Outdated")))
              .child(div().text_size(TEXT.caption).font_family(codeFont()).text_color(t.muted).truncate().child(loc)),
          )
          .child(div().flex_1().min_h(0).text_size(TEXT.body).text_color(t.foreground).whitespace_normal().overflow_hidden().child(comment.body)),
      );
  },
};
