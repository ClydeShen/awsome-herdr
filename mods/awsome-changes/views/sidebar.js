// The sidebar: Files' frame (docs/REQUIREMENTS.md §2.9) around the Changes and History views.
import { div } from "gpui-kit";
import { setShared, shared, spaces, run } from "herdr";
import { Panel, zoomScale } from "./ui.js";

// A request to the viewer mod, which owns the preview column (docs/REQUIREMENTS.md 4.0). This mod
// writes only its own entry of the request table.
const askViewer = (kind, args) =>
  setShared("awsome-viewer.requests", { ...shared("awsome-viewer.requests"), "awsome-changes": { kind, ...args, n: Date.now() } });

export const sidebarMethods = {
  // ── Preferences ───────────────────────────────────────────────────────────

  setTab(tab, cx) {
    this.tab = tab;
    localStorage.setItem("tab", tab);
    if (tab === "commit") this.loadCommits(cx);
    cx.notify();
  },

  setView(view, cx) {
    this.view = view;
    localStorage.setItem("view", view);
    cx.notify();
  },

  toggleGroup(scope, cx) {
    if (!this.collapsed.delete(scope)) this.collapsed.add(scope);
    localStorage.setItem("collapsed", JSON.stringify([...this.collapsed]));
    cx.notify();
  },

  setDiffLayout(style, cx) {
    this.diffLayout = style;
    localStorage.setItem("diff-layout", style);
    setShared("awsome-changes.diff-layout", style);
    cx.notify();
  },

  // One row at a time shows its actions: the one under the pointer.
  hover(key) {
    return (over, cx) => {
      const next = over ? key : this.hoverKey === key ? null : this.hoverKey;
      if (next === this.hoverKey) return;
      this.hoverKey = next;
      cx.notify();
    };
  },

  // ── Frame ─────────────────────────────────────────────────────────────────

  render(cx) {
    // Sidebar and diff copies follow Herdr's live data here, once per frame (no timer).
    if (this.mode === "sidebar" || this.mode === "diff") this.follow(cx);
    if (this.mode === "panel-key") return div();
    if (this.mode === "pane-header") return this.renderPaneHeader();
    if (this.mode === "diff") return this.renderDiff();
    if (this.mode === "menu") return this.renderRowMenu();
    if (this.mode === "commit-menu") return this.renderHistoryCommitMenu();
    if (this.mode === "stash-menu") return this.renderStashMenu();
    if (this.mode === "commit-file-menu") return this.renderCommitFileMenu();
    if (this.mode === "ask") return this.renderAsk();
    if (this.mode === "more") return this.renderMoreMenu();
    if (this.mode === "pick") return this.renderPicker();
    if (this.mode === "input") return this.renderInputDialog();
    // The graph asks for its next page while it draws (wantMore). Arm one check after this draw;
    // it reads the flag and loads, outside the draw. It is armed only while history is unfinished.
    if (this.mode === "sidebar" && this.tab === "commit" && !this.commitsDone && !this.moreArmed) {
      this.moreArmed = true;
      cx.timer.after(50, (cx) => {
        this.moreArmed = false;
        if (this.wantMore) {
          this.wantMore = false;
          this.loadCommits(cx, true);
        }
      });
    }
    return Panel({ id: "awsome-changes" })
      .on_size_change((size, cx) => {
        const zoom = zoomScale();
        const height = size.height / zoom;
        const width = size.width / zoom;
        // The width tells a tooltip whether a name is cut off (tipFor).
        if (Math.abs(height - (this.panelHeight ?? 0)) > 4 || Math.abs(width - (this.panelWidth ?? 0)) > 4) {
          this.panelHeight = height;
          this.panelWidth = width;
          cx.notify();
        }
      })
      .track_focus(this.focus)
      .on_key_down((event, cx) => this.key(event, cx))
      .child(this.renderHeader())
      .child(this.tab === "commit" ? this.renderHistory() : this.renderChanges());
  },

  // Ctrl+Enter (macOS Cmd+Enter) commits from the message box; 1 and 2 switch views, as in Files;
  // the arrows, Enter and Space work the changed files (§4.5a); Esc closes a commit's details.
  key(event, cx) {
    // Esc stops waiting for a message being generated (§4.11 section 7).
    if (event.key === "escape" && this.generating) {
      cx.stop_propagation();
      this.stopGenerating(cx);
      return;
    }
    if (this.typing) {
      const mod = event.modifiers.control || event.modifiers.platform;
      // Ctrl+Z (macOS Cmd+Z) right after Undo or Generate brings back what was typed before.
      if (event.key === "z" && mod && this.restoreReplaced(cx)) {
        cx.stop_propagation();
        return;
      }
      if (event.key === "enter" && mod && this.canCommit()) {
        cx.stop_propagation();
        this.commitOrAsk(cx);
      }
      return;
    }
    if (this.tab === "changes" && this.rowKey(event, cx)) {
      cx.stop_propagation();
      return;
    }
    if (event.key === "1" || event.key === "2") {
      cx.stop_propagation();
      this.setTab(event.key === "1" ? "changes" : "commit", cx);
      return;
    }
    if (event.key !== "escape" || !this.selectedCommit) return;
    cx.stop_propagation();
    this.closeCommit(cx);
  },

  // The keyboard cursor over the rows drawn last (navRows, in order): the same keys as Files.
  rowKey(event, cx) {
    const rows = this.navRows ?? [];
    if (!rows.length) return false;
    const at = rows.findIndex((r) => r.key === this.cursor);
    const row = rows[at];
    if (event.key === "down" || event.key === "up") {
      const next = at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + (event.key === "down" ? 1 : -1)));
      this.cursor = rows[next].key;
      cx.notify();
      return true;
    }
    if (!row) return false;
    if (event.key === "enter") {
      if (row.file) this.pick(row.file, row.scope, cx);
      else row.toggle(cx);
      return true;
    }
    if (event.key === "space" && row.file) {
      // In Conflicts, Space stages the file: marks it resolved, as VS Code does (§4.5b B2).
      const stage = row.scope === "staged" ? "unstage" : "stage";
      this.indexAction(stage, row.file.path, cx);
      return true;
    }
    if ((event.key === "left" || event.key === "right") && !row.file) {
      if ((event.key === "left") === row.open) row.toggle(cx);
      return true;
    }
    return false;
  },

  // A row the pointer or the menu acted on becomes the cursor, and the panel takes the keyboard.
  point(key) {
    this.cursor = key;
    this.focus.focus();
  },

  // The file as it is now, in the layout's preview column, the way Files previews one (§4.4a).
  openFile(path, cx) {
    const space = spaces().find((s) => s.active)?.id;
    const file = { path: `${this.root}/${path}`, root: this.root, on: this.on ?? null };
    askViewer("preview", { space, file });
    run("layout.show", { id: "preview" });
    cx.notify();
  },
};
