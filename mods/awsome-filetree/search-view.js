import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Scrollbar, v_virtual_list } from "gpui-base";
import { settings } from "herdr";
import { runSearch } from "./search-engine.js";
import { hasSh, hasTool } from "./listing.js";
import { buildRows, summaryText } from "./search-rows.js";
import { baseOf } from "./util.js";

export const SEARCH_DEFAULTS = { searchResults: 500, searchPerFile: 20 };
const DEBOUNCE = 300;
const DOUBLE = 450;
const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;

const TOGGLES = [
  ["fs-case", "Aa", "matchCase", "Stop matching case", "Match case"],
  ["fs-word", "ab", "word", "Stop matching whole words", "Match whole word"],
  ["fs-regex", ".*", "regex", "Stop using regular expressions", "Use regular expression"],
];

export const searchMethods = {
  searchInit(prefs) {
    const saved = prefs.search ?? {};
    this.sOpt = { matchCase: Boolean(saved.matchCase), word: Boolean(saved.word), regex: Boolean(saved.regex), globs: Boolean(saved.globs) };
    this.limits = { ...SEARCH_DEFAULTS };
    this.sRes = null;
    this.sRows = [];
    this.sCollapsed = new Set();
    this.sCur = "";
    this.sTimer = null;
    this.sFocus = "";
    this.sDown = null;
    this.sLastPress = null;
    this.searchSeqContent = 0;
    this.findRunning = false;

    this.sInput = InputState.new({ placeholder: "Search" });
    this.sInput.on("change", (_e, cx) => this.searchTyped(cx));
    this.sInput.on("submit", (_e, cx) => this.searchNow(cx));
    this.sInput.on("focus", (_e, cx) => {
      this.sFocus = "search";
      cx.notify();
    });
    this.sInput.on("blur", (_e, cx) => {
      if (this.sFocus === "search") this.sFocus = "";
      cx.notify();
    });
    this.sInc = InputState.new({ placeholder: "files to include" });
    this.sExc = InputState.new({ placeholder: "files to exclude" });
    for (const [box, name] of [
      [this.sInc, "include"],
      [this.sExc, "exclude"],
    ]) {
      box.on("change", (_e, cx) => this.searchTyped(cx));
      box.on("submit", (_e, cx) => this.searchNow(cx));
      box.on("focus", (_e, cx) => {
        this.sFocus = name;
        cx.notify();
      });
      box.on("blur", (_e, cx) => {
        if (this.sFocus === name) this.sFocus = "";
        cx.notify();
      });
    }
  },

  searchPrefs() {
    return { search: this.sOpt };
  },

  searchRootChanged(cx) {
    this.searchSeqContent++;
    this.sRes = null;
    this.sRows = [];
    this.findRunning = false;
    if (!this.sInput || !this.sInput.value()) return;
    if (this.view !== "search") {
      this.sStale = true;
      return;
    }
    cx.spawn(async (cx) => {
      await null;
      this.searchNow(cx);
    });
  },

  searchShown(cx) {
    if (!this.sStale) return;
    this.sStale = false;
    this.searchNow(cx);
  },

  searchTyped(cx) {
    this.sTimer?.cancel();
    this.sTimer = cx.timer.after(DEBOUNCE, (cx) => {
      this.sTimer = null;
      this.searchNow(cx);
    });
  },

  searchNow(cx) {
    this.sTimer?.cancel();
    this.sTimer = null;
    const query = this.sInput.value(),
      seq = ++this.searchSeqContent;
    this.sStale = false;
    if (!query || !this.root) {
      this.sRes = null;
      this.sRows = [];
      this.findRunning = false;
      cx.notify();
      return;
    }
    this.findRunning = true;
    const { matchCase, word, regex, globs } = this.sOpt;
    const opts = {
      query,
      matchCase,
      word,
      regex,
      include: globs ? this.sInc.value() : "",
      exclude: globs ? this.sExc.value() : "",
      hidden: this.showHidden,
      root: this.root,
      on: this.on ?? null,
      hasSh: hasSh(),
      hasRg: hasTool("rg", this.on ?? null),
      total: this.limits.searchResults,
      perFile: this.limits.searchPerFile,
    };
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await runSearch(opts).catch((e) => ({ files: [], count: 0, truncated: false, error: String(e?.message ?? e), engine: null }));
      if (seq !== this.searchSeqContent) return;
      this.sRes = res;
      this.findRunning = false;
      this.searchRebuild();
      cx.notify();
    });
  },

  searchRebuild() {
    this.sRows = buildRows(this.sRes, this.sCollapsed);
  },

  searchToggle(name, cx) {
    this.sOpt = { ...this.sOpt, [name]: !this.sOpt[name] };
    this.savePrefs();
    this.searchNow(cx);
    cx.notify();
  },

  searchClear(cx) {
    this.sInput.set_value("");
    this.searchNow(cx);
  },

  searchCollapseAll() {
    this.sCollapsed = new Set((this.sRes?.files ?? []).map((f) => f.rel));
    this.searchRebuild();
  },

  searchToggleGroup(rel) {
    const next = new Set(this.sCollapsed);
    if (next.has(rel)) next.delete(rel);
    else next.add(rel);
    this.sCollapsed = next;
    this.searchRebuild();
  },

  searchActivate(row, cx, double = false) {
    if (row.kind === "file") {
      if (!double) this.searchToggleGroup(row.rel);
    } else {
      const at = { line: row.line, range: row.range };
      if (double) {
        this.cancelWait();
        this.openViewer(row.rel, true, cx, at);
      } else this.previewSlot(row.rel, cx, false, at);
    }
    cx.notify();
  },

  searchPress(key, cx) {
    const row = this.sRows.find((r) => r.key === key);
    if (!row || row.kind === "summary") return;
    const down = this.sDown;
    this.sDown = null;
    const now = Date.now();
    const double = (down?.count ?? 0) >= 2 || (this.sLastPress?.key === key && now - this.sLastPress.at < DOUBLE);
    this.sLastPress = double ? null : { key, at: now };
    this.sCur = key;
    this.handle.focus();
    this.searchActivate(row, cx, double);
  },

  searchMove(delta) {
    const nav = this.sRows.filter((r) => r.kind !== "summary");
    if (!nav.length) return;
    const at = nav.findIndex((r) => r.key === this.sCur);
    const next = Math.max(0, Math.min(nav.length - 1, at < 0 ? (delta > 0 ? 0 : nav.length - 1) : at + delta));
    this.sCur = nav[next].key;
    this.scroll.scroll_to_item(this.sRows.indexOf(nav[next]));
  },

  searchKey(e, cx) {
    const k = e.key;
    if (this.sFocus) {
      if (k === "escape") {
        if (this.sInput.value() && this.sFocus === "search") this.searchClear(cx);
        else this.handle.focus();
        return true;
      }
      if (k === "down" || k === "up") {
        this.searchMove(k === "down" ? 1 : -1);
        return true;
      }
      return false;
    }
    const cur = this.sRows.find((r) => r.key === this.sCur);
    if (k === "up" || k === "k") this.searchMove(-1);
    else if (k === "down" || k === "j") this.searchMove(1);
    else if (k === "pageup") {
      for (let i = 0; i < 10; i++) this.searchMove(-1);
    } else if (k === "pagedown") {
      for (let i = 0; i < 10; i++) this.searchMove(1);
    } else if (k === "enter" && cur) this.searchActivate(cur, cx, false);
    else if ((k === "right" || k === "l") && cur?.kind === "file" && !cur.open) this.searchToggleGroup(cur.rel);
    else if ((k === "left" || k === "h") && cur?.kind === "file" && cur.open) this.searchToggleGroup(cur.rel);
    else if (k === "escape") {
      if (this.sInput.value()) this.searchClear(cx);
      else this.hideSlot();
    } else if (k === ".") {
      this.showHidden = !this.showHidden;
      this.savePrefs();
      this.searchNow(cx);
    } else if (k === "1" || k === "2") this.setView(k === "1" ? "tree" : "search", cx);
    else return false;
    return true;
  },

  searchTools(btn, ic) {
    return [
      btn("fs-globs", ic("funnel"), "Include / exclude files", this.sOpt.globs, (cx) => this.searchToggle("globs", cx)),
      btn("fs-collapse", ic("arrows-in-line-vertical"), "Collapse all", false, () => this.searchCollapseAll()),
      btn("fs-refresh", ic("arrows-clockwise"), "Refresh", false, (cx) => this.searchNow(cx)),
    ];
  },

  searchPane(t, R, H) {
    const { P, ROW } = H;
    const q = this.sInput.value();
    const err = this.sRes?.error ?? null;
    const rows = this.sRows;
    const box = (id, input, border, lead, trail) =>
      h_flex()
        .id(id)
        .flex_1()
        .min_w(0)
        .h(24)
        .px(8)
        .gap(6)
        .items_center()
        .rounded(R)
        .bg(t.canvas ?? t.background)
        .border_1()
        .border_color(border)
        .cursor_text()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .when(Boolean(lead), (el) => el.child(lead))
        .child(Input.new(input).flex_1().h_full().text_size(12).text_color(t.foreground))
        .children(trail ?? []);
    const toggle = ([id, label, key, on, off]) => {
      const on_ = this.sOpt[key];
      return div()
        .id(id)
        .size(P.icon + 2 * P.pad)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(R)
        .cursor_pointer()
        .font_family(H.codeFont())
        .text_size(P.secondary)
        .text_color(on_ ? t.foreground : t.dim)
        .when(on_, (el) => el.bg(t.selected))
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(on_ ? on : off)
        .accessibility_label(on_ ? on : off)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => this.searchToggle(key, cx))
        .child(label);
    };
    const searchTrail = [
      h_flex().id("fs-toggles").flex_none().gap(P.groupGap).items_center().children(TOGGLES.map(toggle)),
      ...(q
        ? [
            div()
              .id("fs-clear")
              .flex_none()
              .text_size(12)
              .text_color(t.dim)
              .cursor_pointer()
              .tooltip("Clear search (Esc)")
              .hover((s) => s.text_color(t.foreground))
              .on_click((_e, cx) => this.searchClear(cx))
              .child("×"),
          ]
        : []),
    ];
    const searchBorder = err ? t.blocked : this.sFocus === "search" ? t.accent : (t.input ?? t.border);
    const glob = (id, input, focus) => box(id, input, this.sFocus === focus ? t.accent : (t.input ?? t.border));
    const search = h_flex()
      .flex_none()
      .items_center()
      .child(box("fs-box", this.sInput, searchBorder, svg(UI("magnifying-glass")).size(12).flex_none().text_color(t.dim), searchTrail));
    const globs = this.sOpt.globs ? [glob("fs-include", this.sInc, "include"), glob("fs-exclude", this.sExc, "exclude")] : [];

    const note = !this.root
      ? { text: "No folder", color: t.dim }
      : !q
        ? { text: `Type to search file contents in ${baseOf(this.root)}`, color: t.dim }
        : err
          ? { text: err, color: t.blocked }
          : this.findRunning && !rows.length
            ? { text: "Searching…", color: t.dim }
            : this.sRes && !this.sRes.count
              ? { text: "No results (ignored files are skipped)", color: t.dim }
              : null;
    return v_flex()
      .flex_1()
      .min_h(0)
      .child(v_flex().flex_none().mx(P.px).my(P.px).gap(P.groupGap).child(search).children(globs))
      .child(
        div()
          .flex_1()
          .min_h(0)
          .relative()
          .px(P.inset)
          .on_mouse_down("left", (e, _cx) => {
            this.sDown = { count: e.click_count };
          })
          .child(
            v_virtual_list(
              "fs-rows",
              rows.length + 1,
              [...rows.map(() => ROW), P.end],
              (i) => rows[i]?.key ?? "fs-end",
              (range) => {
                const out = rows.slice(range.start, Math.min(range.end, rows.length)).map((r) => this.searchRow(r, t, R, H));
                if (range.end > rows.length) out.push(div().id("fs-end").w_full().h(P.end));
                return out;
              },
            )
              .track_scroll(this.scroll)
              .size_full()
              .on_item_click((key, cx) => this.searchPress(key, cx)),
          )
          .child(Scrollbar.vertical("fs-rows").viewport_from_layout().absolute().inset_0())
          .when(Boolean(note), (el) =>
            el.child(div().absolute().top(4).left(0).right(0).px(10).text_size(12).text_color(note.color).truncate().child(note.text)),
          ),
      );
  },

  searchRow(r, t, R, H) {
    const { P, ROW } = H;
    const cur = r.key === this.sCur;
    const select = (el) => el.when(cur, (e) => e.bg(t.selected)).when(!cur, (e) => e.hover((s) => s.bg(t.hover)));
    if (r.kind === "summary") {
      return h_flex()
        .id("fs-summary")
        .h(ROW)
        .flex_none()
        .px(P.rowPx)
        .items_center()
        .text_size(P.secondary)
        .text_color(t.muted)
        .child(div().min_w(0).truncate().child(summaryText(r, this.findRunning)));
    }
    if (r.kind === "file") {
      return select(
        h_flex().id(`fs-${r.key}`).h(ROW).flex_none().relative().pl(P.rowPx).pr(P.rowPx).gap(P.treeGap).items_center().rounded(P.radius).cursor_pointer(),
      )
        .child(
          svg(UI(r.open ? "caret-down" : "caret-right"))
            .size(P.chevron)
            .flex_none()
            .text_color(t.dim),
        )
        .child(
          image(H.iconOf(this.fileIcons, r.rel, false, false, settings().dark !== false))
            .size(P.fileIcon)
            .flex_none(),
        )
        .child(div().flex_none().font_family(H.codeFont()).text_size(P.body).text_color(t.foreground).child(r.name))
        .child(div().flex_1().min_w(0).truncate().text_size(P.secondary).text_color(t.dim).child(r.folder))
        .child(
          div()
            .flex_none()
            .px(5)
            .rounded(P.radius)
            .border_1()
            .border_color(t.border)
            .text_size(10)
            .text_color(t.muted)
            .font_family(H.codeFont())
            .child(String(r.count)),
        );
    }
    return select(
      h_flex()
        .id(`fs-${r.key}`)
        .h(ROW)
        .flex_none()
        .relative()
        .pl(P.rowPx + P.indent + P.chevron)
        .pr(P.rowPx)
        .items_center()
        .rounded(P.radius)
        .cursor_pointer()
        .tooltip(r.tip),
    ).child(
      h_flex()
        .flex_1()
        .min_w(0)
        .overflow_hidden()
        .font_family(H.codeFont())
        .text_size(P.body)
        .text_color(t.muted)
        .children(
          r.segments.map((seg) =>
            seg.hit ? div().flex_none().rounded(2).bg(t.selection).text_color(t.foreground).child(seg.text) : div().flex_none().child(seg.text),
          ),
        ),
    );
  },
};
