// The Files tree's drawing: the buttons, the selection bar, the rows, the Git summary, the footer and the confirmation and menu views.
// Mixed into FileTree.prototype (see main.js); `this` is the tree.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, settings, closeOverlay, props, setShared } from "herdr";
import { menuView, menuKey } from "./menu.js"; // shared awsome-* menu (identical copies in each mod)
import { confirmView, confirmKey } from "./confirm.js"; // shared awsome-* confirmation (identical copies in each mod)
import { gitColor, GIT_WORD } from "./git-status.js";
import { editRow } from "./editrow.js";
import { join, formatSize, stamp, fullStamp, rowDisplay, isRecentFile } from "./util.js";
import { menuEntries, askSend, sendAsk, sendToAgent, trashAsk } from "./menu-entries.js";
import { NAME, UI, ROW, MSG, PANEL as P, grouped, CHAR, summaryFit, iconOf, codeFont } from "./look.js";

export const drawMethods = {
  // ── drawing ──────────────────────────────────────────────────────────────────────────
  button(id, label, tip, on, onClick, t, _R) {
    return div()
      .id(id)
      .p(P.pad)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(P.radius)
      .cursor_pointer()
      .text_size(P.text)
      .text_color(on ? t.foreground : t.dim)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .accessibility_label(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        onClick(cx);
        cx.notify();
      })
      .child(label);
  },

  // The keyboard cursor: a 1px accent ring inside the row, only while this list has the keyboard
  // (docs/REQUIREMENTS.md section 2.3).
  ringed(rel) {
    return rel === this.cursor && !this.file && !this.typing && this.handle.is_focused();
  },
  ring(t, R) {
    return div().absolute().inset_0().rounded(R).border_1().border_color(t.accent);
  },

  // Two or more rows selected: how many, and what can be done to all of them. docs/REQUIREMENTS.md
  // section 4.4a: 32 high (the title row's grid), 24px ghost buttons, 8px sides, 4px between.
  selectionBar(t) {
    const pill = (id, label, caret, fn) =>
      h_flex()
        .id(id)
        .h(24)
        .px(8)
        .gap(4)
        .items_center()
        .flex_none()
        .rounded(6)
        .cursor_pointer()
        .text_size(12)
        .text_color(t.foreground)
        .hover((s) => s.bg(t.hover))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          fn(cx);
          cx.notify();
        })
        .child(label)
        .when(caret, (el) => el.child(svg(UI("caret-down")).size(12).text_color(t.muted)));
    return h_flex()
      .id("ft-selbar")
      .h(32)
      .flex_none()
      .px(8)
      .gap(4)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(`${this.sel.size} selected`))
      .child(
        pill("ft-sel-send", "Send to agent", false, (cx) =>
          askSend(
            cx,
            this.paths().map((p) => join(this.root, p)),
          ),
        ),
      )
      .child(pill("ft-sel-copy", "Copy path", true, () => this.openManyMenu(true)))
      .child(
        div()
          .id("ft-sel-clear")
          .size(24)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(6)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .tooltip("Clear selection (Esc)")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            this.clearSelection(true);
            cx.notify();
          })
          .child(svg(UI("x")).size(16).text_color(t.muted)),
      );
  },

  row(r, t, R, now) {
    if (r.edit) return editRow(this, r, t, R, { P, ROW, MSG, UI, iconOf, codeFont });
    const { rel, e, depth, open } = r,
      g = this.git;
    const disp = rowDisplay({
      detail: this.detail,
      width: this.width,
      detailMinWidth: this.detailMinWidth,
      column: this.rowColumn,
      lineDelta: this.lineDelta,
      recentMinutes: this.recentMinutes,
    });
    const status = g.status.get(rel) ?? (this.underUntracked(rel) ? "A" : null);
    const ignored = !status && this.isIgnored(rel);
    const gc = gitColor(t, status),
      hidden = e.name.startsWith(".");
    const nameColor = ignored ? t.dim : (gc ?? (hidden ? t.muted : t.foreground));
    const loc = !e.dir ? g.diff.get(rel) : null,
      counts = e.dir ? g.counts.get(rel) : null;
    const shownLoc = disp.showLineDelta ? loc : null;
    const recent = !e.dir && isRecentFile(e.mtime, now, disp.recentMs);
    const meta =
      disp.column === "size"
        ? e.dir
          ? this.sizes.has(rel)
            ? formatSize(this.sizes.get(rel))
            : "…"
          : formatSize(e.size)
        : disp.column === "time" && !e.dir && !shownLoc
          ? stamp(e.mtime)
          : "";
    const selected = this.sel.has(rel);
    // The tooltip says only what the row doesn't (docs/REQUIREMENTS.md §2.5, RULES.md L20): the
    // status in words (the row shows it by color), a folder's contents and totals (a folder row
    // shows neither), the time when the row isn't showing it, and the path only if the name is cut off.
    const held = counts
      ? [
          [counts[0], "new"],
          [counts[1], "modified"],
          [counts[2], "deleted"],
        ]
          .filter(([n]) => n)
          .map(([n, w]) => `${grouped(n)} ${w}`)
      : [];
    const sum = e.dir ? g.diff.get(rel) : null;
    const side =
      (meta ? meta.length * CHAR + P.treeGap : 0) +
      (shownLoc?.[0] ? String(shownLoc[0]).length * CHAR + 10 : 0) +
      (shownLoc?.[1] ? String(shownLoc[1]).length * CHAR + 10 : 0);
    const room = this.width - 2 * (P.inset + P.rowPx) - depth * P.indent - P.chevron - P.fileIcon - 2 * P.treeGap - side;
    const fileDeltaTip = !e.dir && !shownLoc && (loc?.[0] || loc?.[1]) ? `+${grouped(loc[0] ?? 0)} −${grouped(loc[1] ?? 0)}` : "";
    const tip = [
      e.name.length * 7.8 > room ? rel : "",
      ...(e.dir
        ? [...held, sum?.[0] || sum?.[1] ? `+${grouped(sum[0] ?? 0)} −${grouped(sum[1] ?? 0)}` : ""]
        : [
            (status ? GIT_WORD[status][0].toUpperCase() + GIT_WORD[status].slice(1) : undefined) ?? (ignored ? "Ignored by Git" : ""),
            fileDeltaTip,
            meta && disp.column === "time" ? "" : e.mtime ? `Changed ${fullStamp(e.mtime)}` : "",
          ]),
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      h_flex()
        .id(`ft-${rel}`)
        .h(P.tree)
        .flex_none()
        .relative()
        .pl(P.rowPx + depth * P.indent)
        .pr(P.rowPx)
        .gap(P.treeGap)
        .items_center()
        .rounded(P.radius)
        .when(!this.drag?.active, (el) => el.cursor_pointer())
        .when(Boolean(tip), (el) => el.tooltip(tip))
        .when(selected, (el) => el.bg(t.selected))
        .when(!selected, (el) => el.hover((s) => s.bg(t.hover)))
        .when(this.ringed(rel), (el) => el.child(this.ring(t, Math.min(R, 4))))
        // The drop target folder: a 1px accent outline on the selection's rectangle (drag-move.js).
        .when(this.isDragTarget(rel), (el) => el.child(div().absolute().inset_0().rounded(P.radius).border_1().border_color(t.accent)))
        .children(
          Array.from({ length: depth }, (_, d) =>
            div()
              .absolute()
              .left(P.rowPx + d * P.indent + P.chevron / 2)
              .top(0)
              .bottom(0)
              .w(1)
              .bg(t.border),
          ),
        )
        .child(
          e.dir
            ? svg(UI(`caret-${open ? "down" : "right"}`))
                .size(12)
                .flex_none()
                .text_color(t.dim)
            : div().w(12).flex_none(),
        )
        .child(
          image(iconOf(this.fileIcons, rel, e.dir, open, settings().dark !== false))
            .size(16)
            .flex_none(),
        )
        .when(recent, (el) => el.child(div().size(5).flex_none().rounded_full().bg(t.accent)))
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .font_family(codeFont())
            .text_color(nameColor)
            .when(status === "D" && !e.dir, (el) => el.line_through())
            .child(e.name + (e.link ? " ↪" : "")),
        )
        .when(Boolean(meta), (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(meta)))
        .when(Boolean(shownLoc?.[0]), (el) => el.child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${shownLoc[0]}`)))
        .when(Boolean(shownLoc?.[1]), (el) => el.child(div().flex_none().text_size(11).text_color(t.ansi1).child(`−${shownLoc[1]}`)))
        .when(this.statusLetter && !e.dir && Boolean(status), (el) =>
          el.child(div().flex_none().w(10).text_size(P.secondary).font_semibold().text_color(gc).child(status)),
        )
        .when(!counts && !status && ignored, (el) => el.child(div().flex_none().w(10).text_size(11).text_color(t.dim).child("⊘")))
    );
  },

  // Branch, totals, a bar of modified / new / deleted, and its legend (§2.9, §4.3a).
  summary(t) {
    const g = this.git;
    if (!g.top)
      return h_flex()
        .h(P.list)
        .flex_none()
        .px(P.px)
        .gap(6)
        .items_center()
        .text_size(P.secondary)
        .text_color(t.dim)
        .border_b(1)
        .border_color(t.border)
        .child(
          div()
            .truncate()
            .child(this.root ? "± no git repo · git status starts after git init" : ""),
        );
    const totals = g.diff.get("") ?? [0, 0];
    const c = g.counts.get("") ?? [0, 0, 0],
      total = c[0] + c[1] + c[2];
    const parts = [
      [c[0], gitColor(t, "A"), "new", "A"],
      [c[1], gitColor(t, "M"), "modified", "M"],
      [c[2], gitColor(t, "D"), "deleted", "D"],
    ].filter(([n]) => n > 0);
    const totalTexts = [totals[0] ? `+${grouped(totals[0])}` : "", totals[1] ? `−${grouped(totals[1])}` : ""].filter(Boolean);
    const fit = summaryFit(parts, totalTexts, this.width - 2 * P.px);
    const short = fit.letters || !fit.totals;
    const countsText = parts.map(([n, , word]) => `${grouped(n)} ${word}`).join(" · ");
    const full = [countsText, totalTexts.join(" ")].filter(Boolean).join(" · ");
    const room = Math.max(40, this.width - 2 * P.px - 2 * (parts.length - 1));
    // §2.9: no branch here (the sidebar row and the status bar show it); the counts, the totals, the bar.
    // Clicking the summary opens Git's Changes view (§2.9 "摘要可以点"): the same switch as the Git button.
    return v_flex()
      .id("ft-summary")
      .flex_none()
      .pb(6)
      .border_b(1)
      .border_color(t.border)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip([short ? full : "", "Open Changes"].filter(Boolean).join(" · "))
      .on_click((_e, _cx) => {
        run("layout.select", { stack: "panel-body", child: "changes" });
        run("awsome-changes.changes");
      })
      .child(
        h_flex()
          .h(P.list)
          .px(P.px)
          .gap(10)
          .items_center()
          .text_size(P.secondary)
          .text_color(t.muted)
          .when(!total, (el) => el.child(div().child("clean")))
          .children(
            parts.map(([n, color, word, letter]) =>
              h_flex()
                .flex_none()
                .gap(3)
                .items_center()
                .child(div().text_color(color).child(grouped(n)))
                .child(fit.letters ? letter : word),
            ),
          )
          .child(div().flex_1())
          .when(fit.totals && Boolean(totals[0]), (el) =>
            el.child(
              div()
                .flex_none()
                .text_color(t.ansi2)
                .child(`+${grouped(totals[0])}`),
            ),
          )
          .when(fit.totals && Boolean(totals[1]), (el) =>
            el.child(
              div()
                .flex_none()
                .text_color(t.ansi1)
                .child(`−${grouped(totals[1])}`),
            ),
          ),
      )
      .child(
        total
          ? h_flex()
              .mx(P.px)
              .h(2)
              .gap(1)
              .children(
                parts.map(([n, color]) =>
                  div()
                    .h_full()
                    .w(Math.max(3, (room * n) / total))
                    .bg(color),
                ),
              )
          : div().mx(P.px).h(2).bg(t.raised),
      );
  },

  footer(t) {
    if (!this.cursor) return null;
    return h_flex()
      .h(24)
      .flex_none()
      .px(10)
      .gap(8)
      .items_center()
      .text_size(11)
      .border_t(1)
      .border_color(t.border)
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(this.cursor));
  },

  renderAsk() {
    const close = () => closeOverlay(props().overlay);
    const text = sendAsk(this.ask.abs);
    const yes = (cx) => {
      close();
      sendToAgent(cx, this.ask.abs);
    };
    return div()
      .size_full()
      .track_focus(this.handle)
      .on_key_down((ev, cx) => {
        if (confirmKey(ev.key, () => yes(cx), close)) cx.stop_propagation();
      })
      .child(confirmView({ id: `${NAME}-send`, ...text, onConfirm: yes, onCancel: close, mono: codeFont() }));
  },

  renderMenu(_cx) {
    const entries = menuEntries(this.menu, this);
    const close = () => closeOverlay(props().overlay);
    const run = (e, cx) => {
      close();
      e.run(cx);
    };
    return div()
      .size_full()
      .track_focus(this.handle)
      .on_key_down((ev, cx) => {
        const next = menuKey(entries, this.at, ev.key, (e) => run(e, cx), close);
        if (next === null) return;
        this.at = next;
        cx.stop_propagation();
        cx.notify();
      })
      .child(menuView({ id: "ft-menu", entries, at: this.at, run }));
  },

  // The confirmation for Move to Trash. Confirm hands the work back to the tree (handOff).
  renderTrash() {
    const close = () => closeOverlay(props().overlay);
    const { root, rels } = this.trash;
    const yes = (_cx) => {
      close();
      setShared(`${NAME}.op`, { kind: "trashNow", root, paths: rels, forget: Boolean(this.forget), n: Date.now() });
    };
    return div()
      .size_full()
      .track_focus(this.handle)
      .on_key_down((ev, cx) => {
        if (confirmKey(ev.key, () => yes(cx), close)) cx.stop_propagation();
      })
      .child(
        confirmView({
          id: `${NAME}-trash`,
          ...trashAsk(rels),
          dontAsk: Boolean(this.forget),
          onToggle: (cx) => {
            this.forget = !this.forget;
            cx.notify();
          },
          onConfirm: yes,
          onCancel: close,
          mono: codeFont(),
        }),
      );
  },
};
