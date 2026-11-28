import { div } from "gpui-kit";
import { h_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { theme } from "herdr";
import { buildRows, fileLinesOf, hunkKey } from "../files/model.js";
import { WHOLE_FILE_LINES, languageOf as lexerLanguage, syntaxColors, tokenizeLine } from "../syntax.js";
import { codeFont, codeSize } from "./ui.js";
import { CHAR_WIDTH, LINE_COLUMNS, rowHeight, REMOVED_ROW, COLOR_CHARS, COLOR_TICK_MS } from "./viewer-shared.js";

export const viewerCodeMethods = {
  // The file as rows, the way Awsome Changes draws a diff. Herdr's editor can't mark a line,
  // and marks laid over it slid as it scrolled, but here a line's colour is part of its row.
  linesView(cx) {
    const lines = this.fileLines();
    const runs = this.lineRuns(lines, cx);
    const rows = buildRows(lines, this.hunks ?? [], this.openHunks);
    const height = rowHeight();
    const sized = rows.some((row) => row.type === "removed") ? rows.map((row) => (row.type === "removed" ? REMOVED_ROW : height)) : height;
    const listId = `viewer-lines-${this.viewerId}-${this.file.path}`;
    const list = v_virtual_list(
      listId,
      rows.length,
      sized,
      (i) => rows[i].key,
      (range) => rows.slice(range.start, range.end).map((row) => this.fileRow(row, runs)),
    )
      // A handler per list, not per row: Herdr's virtual lists allow no handlers in a row.
      .on_item_click((key, cx) =>
        this.toggleChange(
          rows.find((row) => row.key === key),
          cx,
        ),
      )
      .size_full();
    const widest = lines.reduce((most, line) => Math.max(most, line.length), 0);
    return div()
      .id("viewer-lines")
      .flex_1()
      .min_h(0)
      .min_w(0)
      .relative()
      .font_family(codeFont())
      .text_size(codeSize())
      .child(
        div()
          .id("viewer-x")
          .size_full()
          .overflow_x_scrollbar()
          .child(
            div()
              .w_full()
              .min_w(Math.max(300, (widest * CHAR_WIDTH + LINE_COLUMNS) * codeSize()))
              .h_full()
              .child(list),
          ),
      )
      .child(Scrollbar.vertical(listId).viewport_from_layout().absolute().inset_0());
  },

  // Only a change that replaced something has anything to open.
  toggleChange(row, cx) {
    if (!row?.hunk?.old.length) return;
    const key = hunkKey(row.hunk);
    if (!this.openHunks.delete(key)) this.openHunks.add(key);
    cx.notify();
  },

  // Split once per version of the file: rows are drawn on every scroll.
  fileLines() {
    if (this.linesOf !== this.text) {
      this.linesOf = this.text;
      this.lines = fileLinesOf(this.text ?? "");
    }
    return this.lines;
  },

  // Coloured once per version too, top to bottom, so a comment or string opened on one
  // line is still one on the next, in steps by `colorStep`. Until those finish, and for a
  // huge file or one the lexer fails on, there are no runs here: rows are coloured one at a
  // time as they're drawn (`rowRuns`). The runs are kept only once they're complete, so a row
  // never shows another file's text.
  lineRuns(lines, cx) {
    // Keyed on the path too: two files with the same text share `lines`, not a language.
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

  // Called from render with its cx: the job is queued, and a task of its own starts the colour steps.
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
      try {
        while (budget > 0 && job.runs.length < job.lines.length) {
          const line = job.lines[job.runs.length];
          const result = tokenizeLine(line, job.language, job.state);
          job.state = result.state;
          job.runs.push(result.runs);
          budget -= line.length + 1;
        }
      } catch {
        jobs.shift();
        continue;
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

  // One row's runs: from the whole-file pass when there is one, else that line on its own.
  rowRuns(row, lineRuns) {
    const runs = lineRuns?.[row.number - 1];
    if (runs) return runs;
    try {
      return tokenizeLine(row.text, lexerLanguage(this.file.path)).runs;
    } catch {
      return [{ text: row.text, kind: null }];
    }
  },

  fileRow(row, lineRuns) {
    const t = theme();
    if (row.type === "removed")
      return h_flex().id(`viewer-${row.key}`).h(REMOVED_ROW).w_full().items_center().cursor_pointer().child(div().h(2).w_full().bg(t.ansi1));
    const old = row.type === "old";
    const open = row.hunk && this.openHunks.has(hunkKey(row.hunk));
    // A line whose old version is showing reads as what replaced it.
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
        h_flex()
          .flex_1()
          .min_w(0)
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
      );
  },
};
