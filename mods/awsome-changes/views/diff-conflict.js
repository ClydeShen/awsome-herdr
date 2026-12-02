import { div } from "gpui-kit";
import { h_flex, v_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { theme } from "herdr";
import {
  CONFLICT_HEADER_HEIGHT,
  clampResultHeight,
  conflictHeaderButtons,
  diffIndexForFileLine,
  fileLineAtDiffIndex,
  nextConflictIndex,
} from "../git/conflict.js";
import { itemAt } from "../review-layout.js";
import { TEXT, SIZE, codeFont, codeSize, zoomScale } from "./ui.js";
import { HScrollbar, TextButton } from "./ui-controls.js";
import { applyWheelHorizontal, clampScrollOffset, contentWidth, maxScrollOffset, wheelHorizontalDelta } from "../hscroll.js";

const CHAR_WIDTH = 0.62;
const rowHeight = () => Math.round(codeSize() * 1.5);

export const diffConflictMethods = {
  conflictStatus(file, t) {
    if (this.conflictCount > 0) {
      const active = this.activeConflict >= 0 && this.activeConflict < this.conflictCount;
      const text = active ? `Conflict ${this.activeConflict + 1} of ${this.conflictCount}` : this.conflictLabel();
      return { text, color: t.ansi5 };
    }
    if (!file.conflictKind?.includes("deleted")) return { text: "All conflicts resolved", color: t.done };
    return { text: `Conflict: ${file.conflictKind}`, color: t.ansi5 };
  },

  jumpConflict(delta, cx) {
    const next = nextConflictIndex(this.activeConflict ?? -1, this.conflictCount, delta);
    if (next < 0) return;
    const rows = this.diffLayout === "split" ? (this.pairedRows ?? []) : this.rows;
    const rowIndex = rows.findIndex((r) => r.conflictIndex === next);
    if (rowIndex < 0) return;
    this.activeConflict = next;
    this.diffScroll.scroll_to_item(rowIndex, "center");
    const resultIndex = (this.resultRows ?? []).findIndex((r) => r.conflictIndex === next);
    if (resultIndex >= 0 && this.resultScroll) this.resultScroll.scroll_to_item(resultIndex, "center");
    cx.notify();
  },

  renderConflictBar(file) {
    const t = theme();
    const status = this.conflictStatus(file, t);
    const busy = Boolean(this.busy || this.resolvingConflict);
    const canUndo = !this.on && (this.conflictUndoStack?.length ?? 0) > 0;
    return h_flex()
      .id("diff-conflict-bar")
      .h(36)
      .flex_none()
      .px(10)
      .gap(8)
      .items_center()
      .bg(t.raised)
      .border_b(1)
      .border_color(t.border)
      .child(div().flex_1().min_w(0).truncate().text_size(TEXT.small).text_color(status.color).child(status.text))
      .when(this.conflictCount > 1, (el) =>
        el
          .child(TextButton({ id: "conflict-prev", label: "Prev", disabled: busy, tip: "Previous conflict", onClick: (cx) => this.jumpConflict(-1, cx) }))
          .child(TextButton({ id: "conflict-next", label: "Next", disabled: busy, tip: "Next conflict", onClick: (cx) => this.jumpConflict(1, cx) }))
          .child(div().w(1).h(14).flex_none().bg(t.border)),
      )
      .when(canUndo, (el) =>
        el.child(
          TextButton({ id: "conflict-undo", label: "Undo", disabled: busy, tip: "Undo last conflict resolution", onClick: (cx) => this.undoConflictBlock(cx) }),
        ),
      )
      .child(
        TextButton({
          id: "conflict-accept-current",
          label: "Accept current",
          disabled: busy,
          onClick: (cx) => this.resolveWholeFile(this.path, "current", cx),
        }),
      )
      .child(
        TextButton({
          id: "conflict-accept-incoming",
          label: "Accept incoming",
          disabled: busy,
          onClick: (cx) => this.resolveWholeFile(this.path, "incoming", cx),
        }),
      )
      .child(
        TextButton({
          id: "conflict-stage",
          label: "Stage",
          disabled: busy,
          primary: this.conflictCount === 0 && !busy,
          onClick: (cx) => this.askStageConflict(cx),
        }),
      );
  },

  conflictHeadingRow(row, layoutWidth) {
    const t = theme();
    const isConflict = row.conflictIndex !== undefined;
    const h = isConflict ? CONFLICT_HEADER_HEIGHT : rowHeight();
    const buttons = !this.on && isConflict ? conflictHeaderButtons(layoutWidth, h) : [];
    return h_flex()
      .h(h)
      .w_full()
      .relative()
      .px(12)
      .items_center()
      .bg(t.raised)
      .child(
        div()
          .truncate()
          .text_size(TEXT.caption)
          .font_medium()
          .text_color(isConflict ? t.foreground : t.accent)
          .child(row.text),
      )
      .children(
        buttons.map((b) => {
          const hot = this.hoverConflictBtn?.index === row.conflictIndex && this.hoverConflictBtn?.id === b.id;
          const dotColors = { current: t.accent, incoming: t.ansi2 };
          const dotColor = dotColors[b.id] ?? null;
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
            .when(Boolean(dotColor), (el) => el.child(div().size(6).flex_none().rounded_full().bg(dotColor)))
            .child(b.label);
        }),
      );
  },

  startResultResize(e, cx) {
    const startH = this.resultHeight ?? Math.round((this.conflictSplitHeight || 600) * 0.5);
    this.resizingResult = { startY: e.position.y / zoomScale(), startH };
    cx.stop_propagation();
    cx.notify();
  },

  onDiffWheel(e, cx, sizes, rows) {
    if (!this.resultRows?.length || !this.resultScroll || e.modifiers?.shift || Math.abs(e.delta.y) === 0) return;
    if (this.diffSyncPending) return;
    this.diffSyncPending = true;
    cx.timer.after(16, () => {
      this.diffSyncPending = false;
      const offsetY = this.diffScroll?.offset()?.y ?? 0;
      const hit = itemAt(offsetY, sizes);
      const line = fileLineAtDiffIndex(rows, hit ? hit.index : 0);
      const target = Math.max(0, Math.min(this.resultRows.length - 1, line - 1));
      this.resultScroll.scroll_to_item(target, "top");
    });
  },

  onResultWheel(e, cx) {
    if (!this.resultRows?.length || !this.diffScroll || e.modifiers?.shift || Math.abs(e.delta.y) === 0) return;
    if (this.resultSyncPending) return;
    this.resultSyncPending = true;
    cx.timer.after(16, () => {
      this.resultSyncPending = false;
      const offsetY = this.resultScroll?.offset()?.y ?? 0;
      const topLine = Math.floor(offsetY / rowHeight()) + 1;
      const rows = this.diffLayout === "split" ? (this.pairedRows ?? []) : this.rows;
      const target = diffIndexForFileLine(rows, topLine);
      this.diffScroll.scroll_to_item(target, "top");
    });
  },

  renderConflictResult() {
    const t = theme();
    const rows = this.resultRows ?? [];
    const listId = `diff-result-${this.context}-${this.path}`;
    const h = rowHeight();
    const sizes = rows.map(() => h);
    const trackW = Math.max(320, this.resultViewportWidth || 600);
    const gutterW = Math.round(codeSize() * 3.5) + 32;
    const codeViewportW = Math.max(40, trackW - gutterW);
    const codeContentW = contentWidth(this.maxResultCols ?? 0, codeSize() * CHAR_WIDTH);
    const maxOffset = maxScrollOffset(codeContentW, codeViewportW);
    const scrollX = clampScrollOffset(this.resultScrollX ?? 0, maxOffset);
    const codeInnerW = Math.max(codeViewportW, codeContentW);
    const unresolved = this.conflictCount > 0;
    const statusText = unresolved ? `${this.conflictCount} unresolved` : "Ready to stage";
    const lineLabel = `${rows.length} ${rows.length === 1 ? "line" : "lines"}`;
    const fixedH = this.resultHeight ? clampResultHeight(this.resultHeight, this.conflictSplitHeight || 600) : null;
    const list = v_virtual_list(
      listId,
      rows.length,
      sizes,
      (i) => `res-${rows[i].line}`,
      (range) => rows.slice(range.start, range.end).map((row) => this.renderResultRow(row, h, t, scrollX, codeInnerW)),
    )
      .track_scroll(this.resultScroll)
      .size_full();
    const hscroll = HScrollbar({
      id: "diff-result-hscroll",
      offset: scrollX,
      contentW: codeContentW,
      viewportW: codeViewportW,
      trackW,
      dragging: Boolean(this.resultHScrollDrag),
      hovered: this.resultHScrollHover,
      onHover: (over, cx) => {
        if (this.resultHScrollHover !== over) {
          this.resultHScrollHover = over;
          cx.notify();
        }
      },
      onStartDrag: (drag, cx) => {
        this.resultHScrollDrag = drag;
        if (drag.jumped !== null) this.resultScrollX = drag.jumped;
        cx.notify();
      },
    });
    return v_flex()
      .id("diff-conflict-result")
      .when(Boolean(fixedH), (el) => el.h(fixedH).flex_none())
      .when(!fixedH, (el) => el.flex_1().min_h(0))
      .child(
        div()
          .id("diff-result-resize")
          .h(6)
          .w_full()
          .flex_none()
          .cursor_row_resize()
          .bg(t.raised)
          .border_t(1)
          .border_color(this.resizingResult ? t.accent : t.border)
          .hover((s) => s.border_color(t.accent))
          .on_mouse_down("left", (e, cx) => this.startResultResize(e, cx)),
      )
      .child(
        h_flex()
          .h(SIZE.row)
          .flex_none()
          .px(12)
          .gap(8)
          .items_center()
          .bg(t.raised)
          .border_b(1)
          .border_color(t.border)
          .child(div().text_size(TEXT.caption).font_medium().text_color(t.foreground).child("Result"))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(TEXT.caption)
              .text_color(unresolved ? t.ansi5 : t.done)
              .child(statusText),
          )
          .child(div().flex_none().text_size(TEXT.caption).text_color(t.muted).child(lineLabel)),
      )
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .min_w(0)
          .w_full()
          .child(
            div()
              .id("diff-result-viewport")
              .flex_1()
              .min_h(0)
              .min_w(0)
              .w_full()
              .relative()
              .font_family(codeFont())
              .text_size(codeSize())
              .on_size_change((size, cx) => {
                const width = size.width / zoomScale();
                if (Math.abs(width - (this.resultViewportWidth || 0)) > 1) {
                  this.resultViewportWidth = width;
                  this.resultScrollX = clampScrollOffset(this.resultScrollX ?? 0, maxOffset);
                  cx.notify();
                }
              })
              .on_scroll_wheel((e, cx) => {
                const dx = wheelHorizontalDelta(e);
                if (dx && maxOffset > 0) {
                  const next = applyWheelHorizontal(scrollX, dx, maxOffset);
                  if (next !== this.resultScrollX) {
                    this.resultScrollX = next;
                    cx.notify();
                  }
                  cx.stop_propagation();
                  return;
                }
                this.onResultWheel(e, cx);
              })
              .child(list)
              .child(Scrollbar.vertical(listId).viewport_from_layout().absolute().inset_0()),
          )
          .when(Boolean(hscroll), (el) => el.child(hscroll)),
      );
  },

  renderResultRow(row, h, t, scrollX, codeInnerW) {
    const backgrounds = { marker: t.raised, conflict: `${t.ansi5}1a` };
    const bg = backgrounds[row.kind] ?? null;
    const text =
      row.kind === "marker"
        ? div()
            .text_color(t.ansi5)
            .child(row.text || " ")
        : this.codeText({ kind: " ", text: row.text }, t.foreground);
    return h_flex()
      .h(h)
      .w_full()
      .gap(8)
      .px(12)
      .items_center()
      .when(Boolean(bg), (el) => el.bg(bg))
      .child(
        div()
          .w(codeSize() * 3.5)
          .flex_none()
          .text_right()
          .text_color(t.dim)
          .child(String(row.line)),
      )
      .child(div().flex_1().min_w(0).overflow_hidden().child(div().w(codeInnerW).flex_none().ml(-scrollX).whitespace_nowrap().child(text)));
  },
};
