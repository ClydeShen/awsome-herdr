import { div } from "gpui-kit";
import { h_flex, v_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { theme } from "herdr";
import { buildRows, fileLinesOf, hunkKey } from "../files/model.js";
import { WHOLE_FILE_LINES, languageOf as lexerLanguage, syntaxColors, tokenizeLine } from "../syntax.js";
import { HScrollbar, codeFont, codeSize, zoomScale } from "./ui.js";
import { applyWheelHorizontal, clampScrollOffset, contentWidth, maxScrollOffset, maxVisualLength, wheelHorizontalDelta } from "../hscroll.js";
import { CHAR_WIDTH, LINE_COLUMNS, rowHeight, REMOVED_ROW, COLOR_CHARS, COLOR_TICK_MS } from "./viewer-shared.js";

export const viewerCodeMethods = {
  linesView(cx) {
    const lines = this.fileLines();
    const runs = this.lineRuns(lines, cx);
    const rows = buildRows(lines, this.hunks ?? [], this.openHunks);
    const height = rowHeight();
    const sized = rows.some((row) => row.type === "removed") ? rows.map((row) => (row.type === "removed" ? REMOVED_ROW : height)) : height;
    const listId = `viewer-lines-${this.viewerId}-${this.file.path}`;
    const trackW = Math.max(320, this.viewerViewportWidth || 600);
    const gutterW = Math.round(LINE_COLUMNS * codeSize());
    const codeViewportW = Math.max(40, trackW - gutterW);
    const codeContentW = contentWidth(this.linesMaxCols ?? 0, codeSize() * CHAR_WIDTH);
    const maxOffset = maxScrollOffset(codeContentW, codeViewportW);
    const scrollX = clampScrollOffset(this.linesScrollX ?? 0, maxOffset);
    const codeInnerW = Math.max(codeViewportW, codeContentW);
    const list = v_virtual_list(
      listId,
      rows.length,
      sized,
      (i) => rows[i].key,
      (range) => rows.slice(range.start, range.end).map((row) => this.fileRow(row, runs, scrollX, codeInnerW)),
    )
      .on_item_click((key, cx) =>
        this.toggleChange(
          rows.find((row) => row.key === key),
          cx,
        ),
      )
      .size_full();
    const hscroll = HScrollbar({
      id: "viewer-lines-hscroll",
      offset: scrollX,
      contentW: codeContentW,
      viewportW: codeViewportW,
      trackW,
      dragging: this.hScrollDrag?.target === "lines",
      hovered: this.hScrollHover === "lines",
      onHover: (over, cx) => {
        const next = over ? "lines" : false;
        if (this.hScrollHover !== next) {
          this.hScrollHover = next;
          cx.notify();
        }
      },
      onStartDrag: (drag, cx) => {
        this.hScrollDrag = { ...drag, target: "lines" };
        if (drag.jumped !== null) this.linesScrollX = drag.jumped;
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
          .id("viewer-lines")
          .flex_1()
          .min_h(0)
          .min_w(0)
          .w_full()
          .relative()
          .font_family(codeFont())
          .text_size(codeSize())
          .on_size_change((size, cx) => {
            const width = size.width / zoomScale();
            if (Math.abs(width - (this.viewerViewportWidth || 0)) > 1) {
              this.viewerViewportWidth = width;
              this.linesScrollX = clampScrollOffset(this.linesScrollX ?? 0, maxOffset);
              cx.notify();
            }
          })
          .on_scroll_wheel((e, cx) => {
            const dx = wheelHorizontalDelta(e);
            if (!dx || maxOffset <= 0) return;
            const next = applyWheelHorizontal(scrollX, dx, maxOffset);
            if (next !== this.linesScrollX) {
              this.linesScrollX = next;
              cx.notify();
            }
            cx.stop_propagation();
          })
          .child(list)
          .child(Scrollbar.vertical(listId).viewport_from_layout().absolute().inset_0()),
      )
      .when(Boolean(hscroll), (el) => el.child(hscroll));
  },

  toggleChange(row, cx) {
    if (!row?.hunk?.old.length) return;
    const key = hunkKey(row.hunk);
    if (!this.openHunks.delete(key)) this.openHunks.add(key);
    cx.notify();
  },

  fileLines() {
    if (this.linesOf !== this.text) {
      this.linesOf = this.text;
      this.lines = fileLinesOf(this.text ?? "");
      this.linesMaxCols = maxVisualLength(this.lines, this.indent?.amount || 4);
    }
    return this.lines;
  },

  maxLineCols() {
    this.fileLines();
    return this.linesMaxCols ?? 0;
  },

  lineRuns(lines, cx) {
    if (this.runsFor !== lines || this.runsPath !== this.file.path) {
      const path = this.file.path;
      this.runs = null;
      this.runsFor = lines;
      this.runsPath = path;
      if (lines.length <= WHOLE_FILE_LINES)
        this.colorLater(
          lines,
          lexerLanguage(path),
          {
            live: () => this.runsFor === lines && this.runsPath === path,
            done: (runs) => (this.runs = runs),
          },
          cx,
        );
    }
    return this.runs;
  },

  colorLater(lines, language, { live, done }, cx) {
    this.colorJobs ??= [];
    this.colorJobs.push({ lines, language, live, done, runs: [], state: null });
    this.later(cx, (cx) => this.colorStep(cx), "colorPending");
  },

  colorStep(cx) {
    const jobs = this.colorJobs;
    if (this.colorQueued || !jobs?.length) return;
    let budget = COLOR_CHARS;
    while (budget > 0 && jobs.length) {
      const job = jobs[0];
      if (!job.live()) {
        jobs.shift();
        continue;
      }
      while (budget > 0 && job.runs.length < job.lines.length) {
        const line = job.lines[job.runs.length];
        const result = tokenizeLine(line, job.language, job.state);
        job.state = result.state;
        job.runs.push(result.runs);
        budget -= line.length + 1;
      }
      if (job.runs.length < job.lines.length) break;
      jobs.shift();
      job.done(job.runs);
      cx.notify();
    }
    if (!jobs.length) return;
    this.colorQueued = true;
    cx.timer.after(COLOR_TICK_MS, (cx) => {
      this.colorQueued = false;
      this.colorStep(cx);
    });
  },

  rowRuns(row, lineRuns) {
    const runs = lineRuns?.[row.number - 1];
    if (runs) return runs;
    return tokenizeLine(row.text, lexerLanguage(this.file.path)).runs;
  },

  fileRow(row, lineRuns, scrollX, codeInnerW) {
    const t = theme();
    if (row.type === "removed")
      return h_flex().id(`viewer-${row.key}`).h(REMOVED_ROW).w_full().items_center().cursor_pointer().child(div().h(2).w_full().bg(t.ansi1));
    const old = row.type === "old";
    const open = row.hunk && this.openHunks.has(hunkKey(row.hunk));

    const color = old ? t.ansi1 : row.hunk ? { added: t.ansi2, changed: open ? t.ansi2 : t.ansi3 }[row.hunk.kind] : null;
    const SYNTAX = syntaxColors(t);
    const runs = old ? [{ text: row.text, kind: "old" }] : this.rowRuns(row, lineRuns);
    return h_flex()
      .id(`viewer-${row.key}`)
      .h(rowHeight())
      .w_full()
      .items_center()
      .when(Boolean(color), (el) => el.bg(`${color?.slice(0, 7)}26`))
      .when(Boolean(row.hunk?.old.length), (el) => el.cursor_pointer())
      .child(
        div()
          .id(color && !old ? `viewer-mark-${row.number - 1}` : `viewer-bar-${row.key}`)
          .w(3)
          .h_full()
          .flex_none()
          .when(Boolean(color), (el) => el.bg(color)),
      )
      .child(
        div()
          .w(codeSize() * 3.5)
          .pr(codeSize())
          .flex_none()
          .text_right()
          .text_color(t.dim)
          .child(String(row.number)),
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
                    .text_color(run.kind === "old" ? t.ansi1 : (SYNTAX[run.kind] ?? t.foreground))
                    .child(run.text || " "),
                ),
              ),
          ),
      );
  },
};
