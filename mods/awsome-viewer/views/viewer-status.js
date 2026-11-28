import { setShared, shared, spaces } from "herdr";
import { flushStatus, planStatusWrite } from "../files/status.js";
import { CURSOR_MS, STATUS, CLICK, ITEM_PREFIX, INDENT_ICON, WRAP_ICON, READ_ONLY_ICON } from "./viewer-shared.js";

// Line and column from 1, as the status bar and Go to Line show them, and the selection's length.
const cursorAt = (text, range) => {
  const before = text.slice(0, range.end);
  return {
    line: before.split("\n").length,
    column: range.end - (before.lastIndexOf("\n") + 1) + 1,
    selected: Math.abs(range.end - range.start),
  };
};

export const viewerStatusMethods = {
  // The active viewer lists its items while an editor shows, and clears them once it shows no
  // editor (an image, the preview, a problem). null: nothing to write.
  statusItems() {
    if (!this.isActive()) return null;
    if (!this.editorShown()) return this.statusShown ? [] : null;
    return [
      { id: "pos", name: "Cursor position", side: "left", order: 30, keep: 90, text: this.cursorText(), tip: "Go to line" },
      {
        id: "ind",
        name: "Indentation",
        side: "left",
        order: 40,
        keep: 60,
        icon: INDENT_ICON,
        text: this.indentText(),
        tip: "Indentation",
        choices: this.indentChoices(),
      },
      { id: "enc", name: "Encoding", side: "left", order: 50, keep: 40, text: this.bom ? "UTF-8 BOM" : "UTF-8", tip: "Encoding" },
      {
        id: "eol",
        name: "Line endings",
        side: "left",
        order: 60,
        keep: 70,
        text: this.eol === "\r\n" ? "CRLF" : "LF",
        tip: "Line endings",
        choices: [
          { id: "lf", label: "LF", checked: this.eol !== "\r\n" },
          { id: "crlf", label: "CRLF", checked: this.eol === "\r\n" },
        ],
      },
      { id: "wrap", name: "Wrap lines", side: "left", order: 70, keep: 30, icon: WRAP_ICON, tip: "Wrap lines", active: this.wrapped },
      ...(this.editable() ? [] : [{ id: "ro", name: "Read-only", side: "left", order: 80, keep: 20, icon: READ_ONLY_ICON, tip: this.readOnlyReason() }]),
    ];
  },

  syncStatus(cx) {
    const items = this.statusItems();
    if (!items) return;
    this.statusShown = items.length > 0;
    this.writeStatus(cx, items);
  },

  // The caret's line and column on the status bar. Herdr's editor emits no event for the caret, so
  // while this copy's editor has the focus a timer looks at it (a change makes the copy redraw, and
  // the bar follows in follow). It stops on blur and on close, and by itself once no editor has focus.
  startCursorWatch(cx) {
    if (this.cursorWatch) return;
    this.cursorSeen = null;
    this.cursorWatch = cx.timer.every(CURSOR_MS, (cx) => this.checkCursor(cx));
  },

  stopCursorWatch() {
    this.cursorWatch?.cancel();
    this.cursorWatch = null;
  },

  checkCursor(cx) {
    if (!this.code || !this.editorFocused || this.closed) return this.stopCursorWatch();
    const { start, end } = this.code.selected_range();
    const at = `${start}:${end}`;
    if (at === this.cursorSeen) return;
    this.cursorSeen = at;
    cx.notify();
  },

  // Runs every frame of the active copy (status items) and every 250 ms while the editor has focus:
  // it reuses the text the change event keeps (this.text) and its last answer while neither the
  // text nor the selection moved, instead of copying the whole text out of the editor each time.
  cursorText() {
    const range = this.code.selected_range(),
      text = this.text ?? this.code.value();
    const memo = this.cursorMemo;
    if (memo && memo.text === text && memo.start === range.start && memo.end === range.end) return memo.out;
    const { line, column, selected } = cursorAt(text, range);
    const out = `${line}:${column}${selected ? ` (${selected})` : ""}`;
    this.cursorMemo = { text, start: range.start, end: range.end, out };
    return out;
  },

  // Without a type the file has no indentation found: spaces, 2, as Herdr's default.
  indentOf() {
    return this.indent.type ? this.indent : { type: "space", amount: 2 };
  },

  indentText() {
    const { type, amount } = this.indentOf();
    return type === "tab" ? `Tab ${amount}` : `${amount}`;
  },

  indentChoices() {
    const { type, amount } = this.indentOf();
    return [
      { id: "spaces", label: "Spaces", checked: type === "space" },
      { id: "tabs", label: "Tabs", checked: type === "tab" },
      "-",
      { id: "size:2", label: "2", checked: amount === 2 },
      { id: "size:4", label: "4", checked: amount === 4 },
      { id: "size:8", label: "8", checked: amount === 8 },
    ];
  },

  // Written at most once per 150 ms, and not at all when unchanged (files/status.js). A burst of
  // changes is written as its newest items at the end of the gap, through a one-shot timer armed
  // from this call's cx. Clearing ([]) is written at once, so close() may call it without a cx.
  writeStatus(cx, items) {
    const all = shared(STATUS) ?? {};
    // Another viewer may have written the bar since this one last did (e.g. after it was not
    // active), so the comparison is with what is on the bar now.
    if (!this.statusState) this.statusState = { last: null, lastAt: 0, pending: null, armed: false };
    const onBar = JSON.stringify(all["awsome-viewer"] ?? []);
    if (onBar !== this.statusState.last) this.statusState.last = onBar;
    const { write, armMs } = planStatusWrite(this.statusState, items, Date.now());
    if (armMs !== null) cx.timer.after(armMs, () => this.flushStatusWrite());
    if (write) setShared(STATUS, { ...all, "awsome-viewer": write });
  },

  // The timer's write: a pending write is dropped when this copy closed or stopped being active.
  flushStatusWrite() {
    const items = flushStatus(this.statusState, Date.now());
    if (!items || this.closed || !this.isActive()) return;
    setShared(STATUS, { ...(shared(STATUS) ?? {}), "awsome-viewer": items });
  },

  // A click on one of this viewer's items, taken here because the status bar's clicks would
  // otherwise be refused: a click moves focus off the editor.
  clickWaiting() {
    const click = shared(CLICK);
    return Boolean(click?.item?.startsWith(ITEM_PREFIX) && this.isActive() && this.code);
  },

  takeStatusClick(cx) {
    const click = shared(CLICK);
    if (!click?.item?.startsWith(ITEM_PREFIX) || !this.isActive() || !this.code) return;
    setShared(CLICK, null);
    this.statusClick(click, cx);
  },

  statusClick(click, cx) {
    const id = click.item.slice(ITEM_PREFIX.length);
    if (id === "pos") this.openLineBar(cx);
    else if (id === "wrap") this.toggleWrap();
    else if (id === "ind") this.setIndent(click.choice);
    else if (id === "eol") {
      this.eol = click.choice === "crlf" ? "\r\n" : "\n";
      // Line endings are part of what's unsaved, and no text change reports them.
      this.armDraft(cx);
    }
    cx.notify();
  },

  // Changes what the Tab key inserts, not the text: the file's indentation is left as it is.
  setIndent(choice) {
    const current = this.indentOf();
    let next;
    if (choice === "spaces") next = { type: "space", amount: current.amount };
    else if (choice === "tabs") next = { type: "tab", amount: current.amount };
    else next = { type: current.type, amount: Number(choice.slice("size:".length)) };
    this.indent = next;
    this.code.set_tab_size(next.amount, next.type === "tab");
  },
};
