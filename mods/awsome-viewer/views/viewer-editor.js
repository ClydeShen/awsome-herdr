import { div } from "gpui-kit";
import { h_flex, EditorState, Input, InputState } from "gpui-base";
import { setShared, theme } from "herdr";
import { isMarkdown, languageOf } from "../files/model.js";
import { PaneButton, codeFont, codeSize } from "./ui.js";
import {
  toggleComment,
  moveLines,
  duplicateLines,
  deleteLines,
  insertLine,
  selectLine,
  indentLines,
  toggleBlockComment,
  matchBracket,
  joinLines,
} from "../files/edits.js";
import { commentTokens } from "../files/comments.js";
import detectIndent from "../files/detect-indent.js";
import { LINE_BAR, ACTIVE } from "./viewer-shared.js";

export const viewerEditorMethods = {
  // A command from keys.json's "mod:awsome-viewer" section, for the viewer whose editor has the
  // keyboard (main.js). Each edit is one replace, so one Ctrl+Z takes it back.
  runCommand(command, cx) {
    if (!this.code || this.gutterOn || this.showsPreview()) return;
    if (command === "save") return this.save(cx);
    if (command === "aiEdit") return this.openAiBar(cx);
    if (command === "goto") return this.openLineBar(cx);
    if (command === "wrap") return this.toggleWrap();
    const text = this.code.value();
    const sel = this.code.selected_range();
    // Moving the selection changes no text, so these work in a read-only viewer too.
    if (command === "selectLine") return this.moveSelection(selectLine(text, sel));
    if (command === "matchBracket") return this.moveSelection(matchBracket(text, sel));
    if (!this.editable()) return;
    if (command === "comment") this.applyEdit(toggleComment(text, sel, commentTokens(this.file.path)));
    else if (command === "moveUp") this.applyEdit(moveLines(text, sel, -1));
    else if (command === "moveDown") this.applyEdit(moveLines(text, sel, 1));
    else if (command === "duplicate") this.applyEdit(duplicateLines(text, sel));
    else if (command === "deleteLine") this.applyEdit(deleteLines(text, sel));
    else if (command === "insertBelow") this.applyEdit(insertLine(text, sel, 1));
    else if (command === "insertAbove") this.applyEdit(insertLine(text, sel, -1));
    else if (command === "indent") this.applyEdit(indentLines(text, sel, this.indentUnit(), 1));
    else if (command === "outdent") this.applyEdit(indentLines(text, sel, this.indentUnit(), -1));
    else if (command === "blockComment") this.applyEdit(toggleBlockComment(text, sel, commentTokens(this.file.path)?.block ?? null));
    else if (command === "joinLines") this.applyEdit(joinLines(text, sel));
  },

  applyEdit(edit) {
    if (!edit) return;
    this.code.set_selected_range({ start: edit.start, end: edit.end });
    this.code.replace(edit.replacement);
    this.code.set_selected_range(edit.select);
  },

  // Only the selection moves (selectLine, matchBracket), so no replace: it would fail in a read-only editor.
  moveSelection(edit) {
    if (edit) this.code.set_selected_range(edit.select);
  },

  // One level of indentation, as the file uses it (see newCode).
  indentUnit() {
    if (this.indent.type === "tab") return "\t";
    if (this.indent.type === "space") return " ".repeat(this.indent.amount);
    return "  ";
  },

  // Alt+Z: wraps only this viewer's file; the setting is left as it is.
  toggleWrap() {
    this.wrapped = !this.wrapped;
    this.code.set_soft_wrap(this.wrapped);
  },

  // The Wrap lines setting: "on" and "off" are for every file, "markdown" for Markdown only.
  wraps(file) {
    if (this.wrapSetting === "on") return true;
    if (this.wrapSetting === "off") return false;
    return isMarkdown(file.path);
  },

  // Ctrl+G: the operation bar under the header, for "line" or "line:column". Open already, it
  // takes the keyboard again with its text selected.
  openLineBar(cx) {
    if (this.aiBarOpen && !this.aiWaiting) {
      this.aiInput?.release();
      this.aiInput = null;
      this.aiBarOpen = false;
      this.aiFocused = false;
    }
    if (this.lineInput) {
      this.lineInput.focus();
      this.lineInput.set_selected_range({ start: 0, end: this.lineInput.value().length });
      cx.notify();
      return;
    }
    const count = this.code.value().split("\n").length;
    const input = InputState.new({ placeholder: `line or line:column, 1–${count}` });
    input.on("change", (_e, cx) => {
      if (this.lineInput !== input) return;
      this.lineBad = false;
      cx.notify();
    });
    input.on("submit", (_e, cx) => {
      if (this.lineInput !== input) return;
      this.goToLine(cx);
    });
    input.on("focus", (_e, cx) => {
      if (this.lineInput !== input) return;
      this.lineFocused = true;
      cx.notify();
    });
    input.on("blur", (_e, cx) => {
      if (this.lineInput !== input) return;
      this.lineFocused = false;
      cx.notify();
    });
    this.lineInput = input;
    this.lineBad = false;
    this.lineFocused = true;
    input.focus();
    cx.notify();
  },

  // Esc and × close it; the editor gets the keyboard back.
  closeLineBar(cx) {
    if (!this.lineInput) return;
    this.lineInput.release();
    this.lineInput = null;
    this.code?.focus();
    cx.notify();
  },

  // Enter or Go: "line" or "line:column"; out-of-range numbers go to the first or last line, as in
  // VS Code. The text is split when the answer comes, since it may have changed since the bar opened.
  goToLine(cx) {
    const match = /^\s*(\d+)\s*(?::\s*(\d+)\s*)?$/.exec(this.lineInput.value());
    if (!match) {
      this.lineBad = true;
      cx.notify();
      return;
    }
    const lines = this.code.value().split("\n");
    const line = Math.min(Math.max(Number(match[1]), 1), lines.length);
    const column = Math.min(Math.max(match[2] ? Number(match[2]) : 1, 1), lines[line - 1].length + 1);
    const offset = lines.slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0) + column - 1;
    this.code.set_selected_range({ start: offset, end: offset });
    this.closeLineBar(cx);
  },

  // The bar's row: label, input, Go, and a close button (docs/REQUIREMENTS.md section 4.8).
  lineBar(t) {
    return h_flex()
      .id("viewer-line-bar")
      .flex_none()
      .p(LINE_BAR.pad)
      .gap(LINE_BAR.gap)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          this.closeLineBar(cx);
          cx.stop_propagation();
        }
      })
      .child(div().flex_none().text_size(LINE_BAR.label).text_color(t.dim).child("Line"))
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
          .border_color(this.lineBad ? t.ansi1 : this.lineFocused ? t.accent : t.border)
          .child(Input.new(this.lineInput).h_full().text_size(LINE_BAR.text).text_color(t.foreground)),
      )
      .child(
        h_flex()
          .id("viewer-line-go")
          .h(LINE_BAR.input)
          .px(LINE_BAR.button)
          .items_center()
          .rounded(LINE_BAR.radius)
          .border_1()
          .border_color(t.input)
          .bg(t.raised)
          .text_size(LINE_BAR.text)
          .cursor_pointer()
          .hover((s) => s.opacity(0.9))
          .on_click((_e, cx) => this.goToLine(cx))
          .child("Go"),
      )
      .child(PaneButton({ id: "viewer-line-close", icon: "x", label: "Close (Esc)", onClick: (cx) => this.closeLineBar(cx) }));
  },

  // Indentation follows the file, as VS Code's editor.detectIndentation does. Nothing found keeps
  // Herdr's 2 spaces (docs/REQUIREMENTS.md section 4.8).
  newCode(file, value) {
    const t = theme();
    const indent = detectIndent(value);
    this.indent = indent;
    this.wrapped = this.wraps(file);
    const code = EditorState.new({
      language: languageOf(file.path),
      readonly: !this.editable(),
      value,
      soft_wrap: this.wrapped,
      ...(indent.type === "space" ? { tab_size: Math.min(16, indent.amount) } : {}),
      hard_tabs: indent.type === "tab",
      font_family: codeFont(),
      font_size: codeSize(),
      syntax: {
        keyword: t.ansi5,
        string: t.ansi2,
        comment: t.dim,
        function: t.ansi4,
        type: t.ansi3,
        number: t.ansi1,
        constant: t.ansi6,
        boolean: t.ansi6,
        operator: t.ansi6,
        "string.escape": t.ansi6,
      },
    });
    // The rendered Markdown and the header's `*` follow what is typed; commands go to the
    // viewer whose editor has the keyboard.
    code.on("change", (_e, cx) => {
      if (this.code !== code) return;
      this.text = code.value();
      this.armDraft(cx);
      cx.notify();
    });
    code.on("focus", (_e, cx) => {
      if (this.code !== code) return;
      this.editorFocused = true;
      setShared(ACTIVE, this.viewerId);
      this.startCursorWatch(cx);
      cx.notify();
    });
    code.on("blur", (_e, cx) => {
      if (this.code !== code) return;
      this.editorFocused = false;
      this.stopCursorWatch();
      cx.notify();
    });
    return code;
  },
};
