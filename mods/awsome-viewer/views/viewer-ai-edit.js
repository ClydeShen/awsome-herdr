import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, Scrollbar, ScrollHandle, v_virtual_list } from "gpui-base";
import { agents, hc, notify, settings, spaces, theme, writeTextFile } from "herdr";
import { baseName, joinText } from "../files/model.js";
import { fileCacheKey } from "../files/cache.js";
import { languageOf as lexerLanguage, syntaxColors, tokenizeLine } from "../syntax.js";
import {
  HUNK_HEADER_HEIGHT,
  agentSendState,
  buildResolvedText,
  buildReviewRows,
  computeHunks,
  formatAiEditPrompt,
  hitHunkButton,
  hunkHeaderButtons,
  itemAt,
  nextHunkIndex,
  parseSendResult,
  pickAgent,
  selectionSpec,
} from "../files/ai-edit.js";
import { HScrollbar, Icon, PaneButton, Select, SPIN_MS, TEXT, codeFont, codeSize } from "./ui.js";
import { applyWheelHorizontal, clampScrollOffset, contentWidth, maxScrollOffset, maxVisualLength, wheelHorizontalDelta } from "../hscroll.js";
import { CHAR_WIDTH, LINE_BAR, LINE_COLUMNS, rowHeight } from "./viewer-shared.js";

const FALLBACK_ENTER_MS = 1500;
const REVIEW_BAR_HEIGHT = 36;

function zoomScale() {
  return settings().zoom;
}

function agentLabel(agent) {
  return agent ? agent.pane_name || agent.program?.name || agent.title || "Agent" : null;
}

function relativeFilePath(file) {
  if (!file) return "";
  if (file.root && file.path.startsWith(file.root) && file.path.length > file.root.length + 1) {
    return file.path.slice(file.root.length + 1).replace(/\\/g, "/");
  }
  return baseName(file.path);
}

function btnTextColor(t, disabled, primary) {
  if (disabled) return t.dim;
  return primary ? t.accent_foreground : t.foreground;
}

function aiSendLabel(sending, dirty, anyway) {
  if (sending) return "Sending…";
  if (dirty) return "Save & send";
  return anyway ? "Send anyway" : "Send";
}

function aiStatusLine(t, aiError, st) {
  if (aiError) return { text: aiError, color: t.ansi1 };
  if (!st.message) return null;
  return { text: st.message, color: st.tone === "blocked" ? t.ansi1 : t.dim };
}

function aiInputBorder(t, aiError, aiFocused) {
  if (aiError) return t.ansi1;
  return aiFocused ? t.accent : t.border;
}

function rowStyle(rowType, t) {
  if (rowType === "del") return { tint: t.ansi1, prefix: "-" };
  if (rowType === "add") return { tint: t.ansi2, prefix: "+" };
  return { tint: null, prefix: " " };
}

function reviewStatusText(conflict, working, countLabel) {
  if (conflict) return `Save conflict · ${countLabel}`;
  return working ? `Agent working · ${countLabel}` : `AI edit · ${countLabel}`;
}

function ReviewBtn({ id, label, onClick, disabled = false, primary = false, tip }) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(24)
    .flex_none()
    .px(8)
    .items_center()
    .rounded(6)
    .border_1()
    .border_color(primary ? t.accent : t.input)
    .bg(primary ? t.accent : t.raised)
    .text_size(TEXT.small)
    .text_color(btnTextColor(t, disabled, primary))
    .when(Boolean(tip), (el) => el.tooltip(tip))
    .when(!disabled, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.opacity(0.9))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onClick(cx);
        }),
    )
    .child(label);
}

export const viewerAiEditMethods = {
  initAiEdit(cx) {
    this.aiReviewScroll = ScrollHandle.new();
    this.aiAgentFocus = cx.focus_handle();
    this.aiAgentMenuFocus = cx.focus_handle();
    this.aiAgentAddress = null;
    this.resetAiEdit();
  },

  resetAiEdit() {
    this.aiInput?.release();
    Object.assign(this, {
      aiBarOpen: false,
      aiInput: null,
      aiFocused: false,
      aiScope: null,
      aiSending: false,
      aiWaiting: false,
      aiError: null,
      aiSession: null,
      aiActiveHunk: 0,
      aiHoverBtn: null,
      aiReviewWidth: 0,
      aiWriting: false,
      aiAgentMenuOpen: false,
      aiAgentIndex: 0,
    });
  },

  aiSpaceId() {
    return this.viewerEntry()?.space ?? this.viewerSpace ?? spaces().find((s) => s.active)?.id ?? null;
  },

  aiAgent() {
    return pickAgent(agents(), this.aiSpaceId(), this.aiAgentAddress);
  },

  aiSpaceAgents() {
    const spaceId = this.aiSpaceId();
    return agents().filter((a) => a.space === spaceId);
  },

  openAiBar(cx) {
    if (!this.code || !this.editable() || this.showsPreview() || this.gutterOn || this.aiSession) return;
    if (this.lineInput) {
      this.lineInput.release();
      this.lineInput = null;
      this.lineFocused = false;
    }
    this.aiScope = selectionSpec(this.code.value(), this.code.selected_range());
    this.aiError = null;
    if (this.aiInput) {
      this.aiBarOpen = true;
      this.aiInput.focus();
      this.aiInput.set_selected_range({ start: 0, end: this.aiInput.value().length });
      cx.notify();
      return;
    }
    const input = InputState.new({ placeholder: "Ask agent to edit…" });
    input.on("change", (_e, cx) => {
      if (this.aiInput !== input) return;
      this.aiError = null;
      cx.notify();
    });
    input.on("submit", (_e, cx) => {
      if (this.aiInput !== input) return;
      this.sendAiEdit(cx);
    });
    input.on("focus", (_e, cx) => {
      if (this.aiInput !== input) return;
      this.aiFocused = true;
      cx.notify();
    });
    input.on("blur", (_e, cx) => {
      if (this.aiInput !== input) return;
      this.aiFocused = false;
      cx.notify();
    });
    this.aiInput = input;
    this.aiBarOpen = true;
    this.aiFocused = true;
    input.focus();
    cx.notify();
  },

  closeAiBar(cx) {
    this.aiInput?.release();
    this.aiInput = null;
    this.aiBarOpen = false;
    this.aiFocused = false;
    this.aiWaiting = false;
    this.aiSending = false;
    this.aiError = null;
    this.aiAgentMenuOpen = false;
    this.code?.focus();
    cx.notify();
  },

  sendAiEdit(cx) {
    if (this.aiSending || this.aiWaiting || !this.aiInput) return;
    const instruction = this.aiInput.value().trim();
    if (!instruction) return;
    const agent = this.aiAgent();
    const name = agentLabel(agent);
    const st = agentSendState(agent?.status ?? null, name);
    if (!st.can) {
      this.aiError = st.message;
      cx.notify();
      return;
    }
    const scope = this.aiScope ?? selectionSpec(this.code.value(), this.code.selected_range());
    if (this.dirty() || this.deleted) {
      this.save(cx, (cx) => this.dispatchAiEdit(cx, instruction, scope, agent, name));
      return;
    }
    this.dispatchAiEdit(cx, instruction, scope, agent, name);
  },

  dispatchAiEdit(cx, instruction, scope, agent, name) {
    const beforeText = this.code.value();
    const relPath = relativeFilePath(this.file);
    const prompt = formatAiEditPrompt({
      relPath,
      startLine: scope.startLine,
      endLine: scope.endLine,
      hasSelection: scope.hasSelection,
      code: scope.code,
      instruction,
    });
    this.aiSending = true;
    this.aiError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const result = await hc(["send", "--json", agent.address, prompt]);
      if (this.closed) return;
      const parsed = parseSendResult(result);
      this.aiSending = false;
      if (!parsed.started) {
        this.aiError = parsed.error;
        cx.notify();
        return;
      }
      this.aiWaiting = true;
      this.aiBarOpen = true;
      this.aiSession = {
        beforeText,
        afterText: beforeText,
        agentAddress: agent.address,
        agentName: name,
        hunks: [],
        decisions: {},
        undoStack: [],
      };
      cx.timer.after(FALLBACK_ENTER_MS, () => {
        if (this.closed || !this.aiWaiting) return;
        const cur = agents().find((a) => a.address === agent.address);
        if (cur && cur.status !== "working") hc(["keys", agent.address, "enter"]);
      });
      cx.notify();
    });
  },

  onDiskTextForAi(text, cx) {
    if (!this.aiSession || this.aiSession.mode === "conflict" || this.aiWriting) return;
    const hunks = computeHunks(this.aiSession.beforeText, text);
    if (hunks.length === 0) return;
    this.aiSession = {
      ...this.aiSession,
      afterText: text,
      hunks,
      decisions: {},
      undoStack: [],
    };
    this.aiWaiting = false;
    this.aiBarOpen = false;
    this.aiInput?.release();
    this.aiInput = null;
    this.aiFocused = false;
    this.aiActiveHunk = 0;
    this.aiHoverBtn = null;
    cx.notify();
  },

  aiAgentSelector() {
    const list = this.aiSpaceAgents();
    const current = this.aiAgent();
    const label = agentLabel(current) ?? "No agent";
    const choices = list.map((a) => ({
      id: a.address,
      label: agentLabel(a),
      detail: a.status ?? "not ready",
    }));
    return Select({
      id: "viewer-ai-agent",
      label,
      choices,
      value: current?.address ?? null,
      open: this.aiAgentMenuOpen,
      index: this.aiAgentIndex ?? 0,
      focus: this.aiAgentMenuFocus,
      triggerFocus: this.aiAgentFocus,
      small: true,
      width: 190,
      anchor: "top_right",
      accessibilityLabel: "Target agent",
      onOpenChange: (open, cx) => {
        this.aiAgentMenuOpen = open && choices.length > 0;
        if (this.aiAgentMenuOpen) {
          this.aiAgentIndex = Math.max(
            0,
            choices.findIndex((c) => c.id === current?.address),
          );
        }
        cx.notify();
      },
      onMove: (idx, cx) => {
        this.aiAgentIndex = idx;
        cx.notify();
      },
      onChoose: (choice, cx) => {
        this.aiAgentAddress = choice.id;
        this.aiAgentMenuOpen = false;
        this.aiError = null;
        cx.notify();
      },
    });
  },

  aiWaitingBar(t) {
    const name = this.aiSession?.agentName ?? agentLabel(this.aiAgent()) ?? "agent";
    return h_flex()
      .id("viewer-ai-bar")
      .flex_none()
      .p(LINE_BAR.pad)
      .gap(LINE_BAR.gap)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          this.finishAiReview(cx);
          cx.stop_propagation();
        }
      })
      .child(Icon("refresh", 14).text_color(t.accent).spin(SPIN_MS))
      .child(div().flex_1().min_w(0).truncate().text_size(LINE_BAR.text).text_color(t.muted).child(`Waiting for ${name}…`))
      .child(ReviewBtn({ id: "viewer-ai-cancel", label: "Cancel", onClick: (cx) => this.finishAiReview(cx) }));
  },

  aiEditBar(t) {
    if (this.aiWaiting) return this.aiWaitingBar(t);
    const agent = this.aiAgent();
    const name = agentLabel(agent);
    const st = agentSendState(agent?.status ?? null, name);
    const canSend = st.can && !this.aiSending && Boolean(this.aiInput?.value().trim());
    const sendLabel = aiSendLabel(this.aiSending, this.dirty(), st.anyway);
    const statusLine = aiStatusLine(t, this.aiError, st);
    return v_flex()
      .id("viewer-ai-bar")
      .flex_none()
      .p(LINE_BAR.pad)
      .gap(6)
      .border_b(1)
      .border_color(t.border)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          this.closeAiBar(cx);
          cx.stop_propagation();
        }
      })
      .child(
        h_flex()
          .gap(LINE_BAR.gap)
          .items_center()
          .child(
            div()
              .flex_none()
              .px(6)
              .py(2)
              .rounded(4)
              .border_1()
              .border_color(t.border)
              .text_size(TEXT.caption)
              .font_family(codeFont())
              .text_color(t.muted)
              .child(this.aiScope?.label ?? "Line 1"),
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .h(LINE_BAR.input)
              .px(10)
              .flex()
              .items_center()
              .rounded(LINE_BAR.radius)
              .border_1()
              .border_color(aiInputBorder(t, this.aiError, this.aiFocused))
              .child(Input.new(this.aiInput).h_full().text_size(LINE_BAR.text).text_color(t.foreground)),
          )
          .child(this.aiAgentSelector())
          .child(
            ReviewBtn({
              id: "viewer-ai-send",
              label: sendLabel,
              disabled: !canSend,
              primary: canSend,
              onClick: (cx) => this.sendAiEdit(cx),
            }),
          )
          .child(PaneButton({ id: "viewer-ai-close", icon: "x", label: "Close (Esc)", onClick: (cx) => this.closeAiBar(cx) })),
      )
      .when(Boolean(statusLine), (el) => el.child(div().text_size(TEXT.caption).text_color(statusLine.color).child(statusLine.text)));
  },

  aiReviewActive() {
    return Boolean(this.aiSession && this.aiSession.hunks.length > 0 && !this.aiWaiting);
  },

  pendingAiHunks() {
    if (!this.aiSession) return [];
    return this.aiSession.hunks.filter((h) => !this.aiSession.decisions[h.id]);
  },

  applyAiDecision(hunkId, decision, cx) {
    const session = this.aiSession;
    if (!session) return;
    const prev = { ...session.decisions };
    const next = { ...session.decisions, [hunkId]: decision };
    session.undoStack.push(prev);
    session.decisions = next;
    const pending = this.pendingAiHunks();
    this.aiActiveHunk = pending.length ? Math.min(this.aiActiveHunk, pending.length - 1) : 0;
    if (session.mode === "conflict") {
      if (pending.length === 0) {
        this.saveConflictMerged(cx);
        return;
      }
      cx.notify();
      return;
    }
    if (decision === "revert") {
      this.writeAiResolved(cx, buildResolvedText(session.beforeText, session.hunks, next), () => {
        if (this.pendingAiHunks().length === 0) this.finishAiReview(cx);
      });
      return;
    }
    if (pending.length === 0) {
      this.finishAiReview(cx);
      return;
    }
    cx.notify();
  },

  undoAiHunk(cx) {
    const session = this.aiSession;
    if (!session || session.undoStack.length === 0) return;
    const prev = session.undoStack.pop();
    session.decisions = prev;
    if (session.mode === "conflict") {
      const pending = this.pendingAiHunks();
      this.aiActiveHunk = pending.length ? Math.min(this.aiActiveHunk, pending.length - 1) : 0;
      cx.notify();
      return;
    }
    this.writeAiResolved(cx, buildResolvedText(session.beforeText, session.hunks, prev));
  },

  keepAllHunks(cx) {
    this.finishAiReview(cx);
  },

  revertAllHunks(cx) {
    const session = this.aiSession;
    if (!session) return;
    this.writeAiResolved(cx, session.beforeText, () => this.finishAiReview(cx));
  },

  finishAiReview(cx) {
    this.aiSession = null;
    this.aiWaiting = false;
    this.aiBarOpen = false;
    this.aiHoverBtn = null;
    this.code?.focus();
    cx.notify();
  },

  writeAiResolved(cx, nextText, after) {
    const file = this.file;
    if (!file) return;
    const out = joinText(nextText, this.eol, this.bom);
    const expected = this.raw;
    this.aiWriting = true;
    cx.spawn(async (cx) => {
      try {
        await writeTextFile(file.path, out, expected);
      } catch (e) {
        this.aiWriting = false;
        notify({ title: `Couldn't update ${baseName(file.path)}`, body: String(e?.message ?? e), level: "error" });
        cx.notify();
        return;
      }
      this.aiWriting = false;
      if (this.file !== file) return;
      Object.assign(this, { raw: out, base: nextText, baseEol: this.eol, text: nextText, deleted: false });
      this.fileCache?.set(fileCacheKey(file), { raw: out, base: nextText, eol: this.eol, bom: this.bom, truncated: false, text: nextText });
      this.code?.set_value(nextText);
      after?.(cx);
      cx.notify();
    });
  },

  jumpAiHunk(delta, rows, cx) {
    const pending = this.pendingAiHunks();
    const next = nextHunkIndex(this.aiActiveHunk, pending.length, delta);
    if (next < 0) return;
    const rowIndex = rows.findIndex((r) => r.type === "hunk" && r.hunkIndex === next);
    if (rowIndex < 0) return;
    this.aiActiveHunk = next;
    this.aiReviewScroll.scroll_to_item(rowIndex, "center");
    cx.notify();
  },

  aiPointerCoords(event) {
    const pos = event.local_position;
    if (!pos) return null;
    const zoom = zoomScale();
    return { x: pos.x / zoom, listY: pos.y / zoom + this.aiReviewScroll.offset().y };
  },

  aiReviewBar(t, pending, rows) {
    const conflict = this.aiSession?.mode === "conflict";
    const agent = conflict ? null : agents().find((a) => a.address === this.aiSession?.agentAddress);
    const working = agent?.status === "working";
    const countLabel = `${pending.length} ${pending.length === 1 ? "hunk" : "hunks"}`;
    const statusText = reviewStatusText(conflict, working, countLabel);
    const canUndo = (this.aiSession?.undoStack?.length ?? 0) > 0;
    return h_flex()
      .id("viewer-ai-review-bar")
      .h(REVIEW_BAR_HEIGHT)
      .flex_none()
      .px(12)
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
          .text_color(working ? t.working : t.accent)
          .child(statusText),
      )
      .when(pending.length > 1, (el) =>
        el
          .child(ReviewBtn({ id: "ai-prev", label: "Prev", tip: "Previous hunk", onClick: (cx) => this.jumpAiHunk(-1, rows, cx) }))
          .child(ReviewBtn({ id: "ai-next", label: "Next", tip: "Next hunk", onClick: (cx) => this.jumpAiHunk(1, rows, cx) }))
          .child(div().w(1).h(14).flex_none().bg(t.border)),
      )
      .when(canUndo, (el) => el.child(ReviewBtn({ id: "ai-undo", label: "Undo", tip: "Undo last hunk decision", onClick: (cx) => this.undoAiHunk(cx) })))
      .child(
        ReviewBtn({
          id: "ai-revert-all",
          label: conflict ? "Use disk" : "Revert all",
          onClick: (cx) => (conflict ? this.useDiskAll(cx) : this.revertAllHunks(cx)),
        }),
      )
      .child(
        ReviewBtn({
          id: "ai-keep-all",
          label: conflict ? "Save merged" : "Keep all",
          primary: true,
          onClick: (cx) => (conflict ? this.saveConflictMerged(cx) : this.keepAllHunks(cx)),
        }),
      )
      .child(PaneButton({ id: "ai-review-done", icon: "x", label: "Close (Esc)", onClick: (cx) => this.finishAiReview(cx) }));
  },

  aiHunkHeaderRow(row, h, t) {
    const buttons = hunkHeaderButtons(this.aiReviewWidth, h, this.aiSession?.mode ?? "ai");
    return h_flex()
      .h(h)
      .w_full()
      .relative()
      .px(12)
      .items_center()
      .bg(t.raised)
      .child(div().truncate().text_size(TEXT.caption).font_medium().text_color(t.accent).child(row.text))
      .children(
        buttons.map((b) => {
          const hot = this.aiHoverBtn?.hunkId === row.hunkId && this.aiHoverBtn?.id === b.id;
          const dotColor = b.id === "keep" ? t.ansi2 : t.ansi1;
          return h_flex()
            .absolute()
            .left(b.x)
            .top(b.y)
            .w(b.w)
            .h(b.h)
            .items_center()
            .justify_center()
            .gap(5)
            .rounded(4)
            .bg(hot ? t.hover : t.background)
            .border_1()
            .border_color(t.input)
            .text_size(TEXT.caption)
            .text_color(t.foreground)
            .cursor_pointer()
            .child(div().size(6).flex_none().rounded_full().bg(dotColor))
            .child(b.label);
        }),
      );
  },

  aiDiffRow(row, h, t, SYNTAX, lang, scrollX, codeInnerW) {
    if (row.type === "hunk") return this.aiHunkHeaderRow(row, h, t);
    const { tint, prefix } = rowStyle(row.type, t);
    const runs = tokenizeLine(row.text, lang).runs;
    return h_flex()
      .h(h)
      .w_full()
      .items_center()
      .when(Boolean(tint), (el) => el.bg(`${tint.slice(0, 7)}26`))
      .child(
        div()
          .w(3)
          .h_full()
          .flex_none()
          .when(Boolean(tint), (el) => el.bg(tint)),
      )
      .child(
        div()
          .w(codeSize() * 3.5)
          .pr(6)
          .flex_none()
          .text_right()
          .text_color(t.dim)
          .child(String(row.line)),
      )
      .child(
        div()
          .w(codeSize())
          .flex_none()
          .text_color(tint ?? t.dim)
          .child(prefix),
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .overflow_hidden()
          .child(
            h_flex()
              .w(codeInnerW)
              .flex_none()
              .ml(-scrollX)
              .whitespace_nowrap()
              .children(
                runs.map((run) =>
                  div()
                    .flex_none()
                    .whitespace_nowrap()
                    .text_color(SYNTAX[run.kind] ?? t.foreground)
                    .child(run.text || " "),
                ),
              ),
          ),
      );
  },

  aiReviewView(_cx) {
    const t = theme();
    const session = this.aiSession;
    const pending = this.pendingAiHunks();
    const rows = buildReviewRows(session.beforeText, session.hunks, session.decisions);
    const h = rowHeight();
    const sizes = rows.map((r) => (r.type === "hunk" ? HUNK_HEADER_HEIGHT : h));
    const SYNTAX = syntaxColors(t);
    const lang = lexerLanguage(this.file.path);
    const listId = `viewer-ai-review-${this.viewerId}-${this.file.path}`;
    const trackW = Math.max(320, this.aiReviewWidth || 600);
    const gutterW = Math.round(LINE_COLUMNS * codeSize());
    const codeViewportW = Math.max(40, trackW - gutterW);
    const maxCols = maxVisualLength(
      rows.filter((r) => r.type !== "hunk").map((r) => r.text),
      this.indent?.amount || 4,
    );
    const codeContentW = contentWidth(maxCols, codeSize() * CHAR_WIDTH);
    const maxOffset = maxScrollOffset(codeContentW, codeViewportW);
    const scrollX = clampScrollOffset(this.aiScrollX ?? 0, maxOffset);
    const codeInnerW = Math.max(codeViewportW, codeContentW);
    const list = v_virtual_list(
      listId,
      rows.length,
      sizes,
      (i) => rows[i].key,
      (range) =>
        rows
          .slice(range.start, range.end)
          .map((row) => this.aiDiffRow(row, row.type === "hunk" ? HUNK_HEADER_HEIGHT : h, t, SYNTAX, lang, scrollX, codeInnerW)),
    )
      .track_scroll(this.aiReviewScroll)
      .size_full();
    const hscroll = HScrollbar({
      id: "viewer-ai-hscroll",
      offset: scrollX,
      contentW: codeContentW,
      viewportW: codeViewportW,
      trackW,
      dragging: this.hScrollDrag?.target === "ai",
      hovered: this.hScrollHover === "ai",
      onHover: (over, cx) => {
        const next = over ? "ai" : false;
        if (this.hScrollHover !== next) {
          this.hScrollHover = next;
          cx.notify();
        }
      },
      onStartDrag: (drag, cx) => {
        this.hScrollDrag = { ...drag, target: "ai" };
        if (drag.jumped !== null) this.aiScrollX = drag.jumped;
        cx.notify();
      },
    });
    return v_flex()
      .id("viewer-ai-review")
      .flex_1()
      .min_h(0)
      .min_w(0)
      .w_full()
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          this.finishAiReview(cx);
          cx.stop_propagation();
        }
      })
      .child(this.aiReviewBar(t, pending, rows))
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .min_w(0)
          .w_full()
          .child(
            div()
              .id("viewer-ai-review-body")
              .flex_1()
              .min_h(0)
              .min_w(0)
              .w_full()
              .relative()
              .font_family(codeFont())
              .text_size(codeSize())
              .on_size_change((size, cx) => {
                const w = size.width / zoomScale();
                if (Math.abs(w - this.aiReviewWidth) >= 1) {
                  this.aiReviewWidth = w;
                  this.aiScrollX = clampScrollOffset(this.aiScrollX ?? 0, maxOffset);
                  cx.notify();
                }
              })
              .on_scroll_wheel((e, cx) => {
                const dx = wheelHorizontalDelta(e);
                if (!dx || maxOffset <= 0) return;
                const next = applyWheelHorizontal(scrollX, dx, maxOffset);
                if (next !== this.aiScrollX) {
                  this.aiScrollX = next;
                  cx.notify();
                }
                cx.stop_propagation();
              })
              .on_hover((over, cx) => {
                if (!over && this.aiHoverBtn) {
                  this.aiHoverBtn = null;
                  cx.notify();
                }
              })
              .on_mouse_move((event, cx) => {
                const coords = this.aiPointerCoords(event);
                if (!coords) return;
                const hit = itemAt(coords.listY, sizes);
                const row = hit ? rows[hit.index] : null;
                const btn =
                  row && row.type === "hunk"
                    ? hitHunkButton(coords.x, coords.listY - hit.top, this.aiReviewWidth, sizes[hit.index], this.aiSession?.mode ?? "ai")
                    : null;
                const next = btn ? { hunkId: row.hunkId, id: btn } : null;
                if (next?.hunkId !== this.aiHoverBtn?.hunkId || next?.id !== this.aiHoverBtn?.id) {
                  this.aiHoverBtn = next;
                  cx.notify();
                }
              })
              .on_mouse_down("left", (event, cx) => {
                const coords = this.aiPointerCoords(event);
                if (!coords) return;
                const hit = itemAt(coords.listY, sizes);
                const row = hit ? rows[hit.index] : null;
                if (!row || row.type !== "hunk") return;
                const btn = hitHunkButton(coords.x, coords.listY - hit.top, this.aiReviewWidth, sizes[hit.index], this.aiSession?.mode ?? "ai");
                if (!btn) return;
                cx.stop_propagation();
                this.applyAiDecision(row.hunkId, btn, cx);
              })
              .child(list)
              .child(Scrollbar.vertical(listId).viewport_from_layout().absolute().inset_0()),
          )
          .when(Boolean(hscroll), (el) => el.child(hscroll)),
      );
  },
};
