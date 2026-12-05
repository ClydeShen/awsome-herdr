import { focused, setShared, shared } from "herdr";
import { flushStatus, planStatusWrite } from "../files/status.js";
import { CURSOR_MS, STATUS, CLICK, ITEM_PREFIX, INDENT_ICON, WRAP_ICON, READ_ONLY_ICON } from "./viewer-shared.js";

const cursorAt = (text, range) => {
  const before = text.slice(0, range.end);
  return {
    line: before.split("\n").length,
    column: range.end - (before.lastIndexOf("\n") + 1) + 1,
    selected: Math.abs(range.end - range.start),
  };
};

export const viewerStatusMethods = {
  statusItems() {
    if (!this.isActive()) return null;
    if (!this.editorShown() || (focused()?.terminal && !this.editorFocused)) return this.statusShown ? [] : null;
    const range = this.code.selected_range();
    const text = this.text ?? this.code.value();
    const cur = cursorAt(text, range);
    const totalLines = this.fileLines().length;
    const { type, amount } = this.indentOf();
    const indLabel = `${type === "tab" ? "Tabs" : "Spaces"}: ${amount} · Change indentation`;
    const eolLabel = this.eol === "\r\n" ? "CRLF (Windows) · Switch to LF" : "LF (Unix) · Switch to CRLF";
    return [
      {
        id: "pos",
        name: "Cursor position",
        side: "left",
        order: 30,
        keep: 90,
        text: this.cursorText(),
        tip: `Line ${cur.line} of ${totalLines}, Col ${cur.column} · Go to line`,
      },
      {
        id: "ind",
        name: "Indentation",
        side: "left",
        order: 40,
        keep: 60,
        icon: INDENT_ICON,
        text: this.indentText(),
        tip: indLabel,
        choices: this.indentChoices(),
      },
      { id: "enc", name: "Encoding", side: "left", order: 50, keep: 40, text: this.bom ? "UTF-8 BOM" : "UTF-8" },
      {
        id: "eol",
        name: "Line endings",
        side: "left",
        order: 60,
        keep: 70,
        text: this.eol === "\r\n" ? "CRLF" : "LF",
        tip: eolLabel,
        choices: [
          { id: "lf", label: "LF", checked: this.eol !== "\r\n" },
          { id: "crlf", label: "CRLF", checked: this.eol === "\r\n" },
        ],
      },
      {
        id: "wrap",
        name: "Wrap lines",
        side: "left",
        order: 70,
        keep: 30,
        icon: WRAP_ICON,
        tip: `Word wrap: ${this.wrapped ? "On" : "Off"}`,
        active: this.wrapped,
      },
      ...(this.editable() ? [] : [{ id: "ro", name: "Read-only", side: "left", order: 80, keep: 20, icon: READ_ONLY_ICON, tip: this.readOnlyReason() }]),
    ];
  },

  syncStatus(cx) {
    const items = this.statusItems();
    if (!items) return;
    this.statusShown = items.length > 0;
    this.writeStatus(cx, items);
  },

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

  writeStatus(cx, items) {
    const all = shared(STATUS) ?? {};

    if (!this.statusState) this.statusState = { last: null, lastAt: 0, pending: null, armed: false };
    const onBar = JSON.stringify(all["awsome-viewer"] ?? []);
    if (onBar !== this.statusState.last) this.statusState.last = onBar;
    const { write, armMs } = planStatusWrite(this.statusState, items, Date.now());
    if (armMs !== null) cx.timer.after(armMs, () => this.flushStatusWrite());
    if (write) setShared(STATUS, { ...all, "awsome-viewer": write });
  },

  flushStatusWrite() {
    const items = flushStatus(this.statusState, Date.now());
    if (!items || this.closed || !this.isActive()) return;
    setShared(STATUS, { ...shared(STATUS), "awsome-viewer": items });
  },

  clickWaiting() {
    const click = shared(CLICK);
    return Boolean(click?.item?.startsWith(ITEM_PREFIX) && click.at > (this.lastStatusClickAt ?? 0) && this.isActive() && this.code);
  },

  takeStatusClick(cx) {
    if (!this.clickWaiting()) return;
    const click = shared(CLICK);
    this.lastStatusClickAt = click.at;
    this.statusClick(click, cx);
  },

  statusClick(click, cx) {
    const id = click.item.slice(ITEM_PREFIX.length);
    if (id === "pos") this.openLineBar(cx);
    else if (id === "wrap") this.toggleWrap();
    else if (id === "ind") this.setIndent(click.choice);
    else if (id === "eol") {
      this.eol = click.choice === "crlf" ? "\r\n" : "\n";

      this.armDraft(cx);
    }
    cx.notify();
  },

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
