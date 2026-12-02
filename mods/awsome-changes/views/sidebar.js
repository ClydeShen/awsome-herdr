import { div } from "gpui-kit";
import { setShared, shared, spaces, run } from "herdr";
import { Panel, zoomScale } from "./ui.js";

const askViewer = (kind, args) =>
  setShared("awsome-viewer.requests", { ...shared("awsome-viewer.requests"), "awsome-changes": { kind, ...args, n: Date.now() } });

export const sidebarMethods = {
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

  hover(key) {
    return (over, cx) => {
      const next = over ? key : this.hoverKey === key ? null : this.hoverKey;
      if (next === this.hoverKey) return;
      this.hoverKey = next;
      cx.notify();
    };
  },

  render(cx) {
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
    return Panel({ id: "awsome-changes", framed: false })
      .on_size_change((size, cx) => {
        const zoom = zoomScale();
        const height = size.height / zoom;
        const width = size.width / zoom;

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

  key(event, cx) {
    if (event.key === "escape" && this.generating) {
      cx.stop_propagation();
      this.stopGenerating(cx);
      return;
    }
    if (this.typing) {
      const mod = event.modifiers.control || event.modifiers.platform;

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

  point(key) {
    this.cursor = key;
    this.focus.focus();
  },

  openFile(path, cx) {
    const space = spaces().find((s) => s.active)?.id;
    const file = { path: `${this.root}/${path}`, root: this.root, on: this.on ?? null };
    askViewer("preview", { space, file });
    run("layout.show", { id: "preview" });
    cx.notify();
  },
};
