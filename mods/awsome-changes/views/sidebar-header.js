import { run } from "herdr";
import { grouped } from "../git/model.js";
import { SPIN_MS, FrameHeader, PaneButton } from "./ui.js";

export const sidebarHeaderMethods = {
  repoName() {
    const root = (this.root ?? "").split(String.fromCharCode(92)).join("/");
    return root.split("/").reverse().find(Boolean) ?? "";
  },

  // Files' header (§4.3, §2.9): the repository, the two views, that view's tools.
  renderHeader() {
    const unpushed = this.committed?.unpushed.size;
    const views = [
      PaneButton({
        id: "view-changes",
        icon: "mods/changes/changes.svg",
        label: this.total ? `Changes (1) · ${grouped(this.total)} changed files` : "Changes (1)",
        active: this.tab === "changes",
        onClick: (cx) => this.setTab("changes", cx),
      }),
      PaneButton({
        id: "view-history",
        icon: "git-commit",
        label: ["History (2)", unpushed ? `${grouped(unpushed)} not pushed` : "", this.behind ? `${grouped(this.behind)} not pulled` : ""]
          .filter(Boolean)
          .join(" · "),
        active: this.tab === "commit",
        onClick: (cx) => this.setTab("commit", cx),
      }),
    ];
    return FrameHeader({
      name: this.repoName(),
      views,
      tools: this.tab === "commit" ? this.historyTools() : this.changesTools(),
      onName: () => run("layout.select", { stack: "panel-body", child: "files" }),
    });
  },

  // VS Code's More actions (§4.11 section 2), the last tool in both views.
  moreButton() {
    return PaneButton({ id: "more-actions", icon: "dots-three", label: "More actions", onClick: (cx) => this.openMoreMenu(cx) });
  },

  refreshButton() {
    return PaneButton({
      id: "refresh",
      icon: "arrows-clockwise",
      label: "Refresh",
      spinning: Boolean(this.refreshSpinning),
      onClick: (cx) => this.refreshAll(cx),
    });
  },

  // Side by side lives on the diff's own header now, next to what it changes (§4.5b B3, L16).
  changesTools() {
    const tree = this.view === "tree";
    return [
      PaneButton({
        id: "view-tree",
        icon: "tree-structure",
        label: tree ? "Show as list" : "Show as tree",
        active: tree,
        onClick: (cx) => this.setView(tree ? "flat" : "tree", cx),
      }),
      this.refreshButton(),
      this.moreButton(),
    ];
  },

  historyTools() {
    const graph = this.historyView === "graph";
    const all = this.range === "all";
    return [
      PaneButton({
        id: "history-graph",
        icon: "git-merge",
        label: graph ? "Show list" : "Show graph",
        active: graph,
        onClick: (cx) => this.setHistoryView(graph ? "list" : "graph", cx),
      }),
      ...(graph
        ? [
            PaneButton({
              id: "history-all",
              icon: "git-fork",
              label: all ? "Show current branch" : "Show all branches",
              active: all,
              onClick: (cx) => this.setRange(all ? "current" : "all", cx),
            }),
          ]
        : []),
      this.refreshButton(),
      this.moreButton(),
    ];
  },

  refreshAll(cx) {
    this.startRefreshSpin(cx);
    this.refresh(cx);
    if (this.tab === "commit") this.loadCommits(cx);
    if (!this.loading && !this.commitsLoading) this.finishRefreshSpin(cx);
  },

  startRefreshSpin(cx) {
    if (this.refreshSpinning) return;
    this.refreshSpinning = true;
    this.spinStartedAt = Date.now();
    this.spinStopArmed = false;
    cx.notify();
  },

  // Wait for the current full 360° turn to finish before stopping, so the icon never snaps back.
  finishRefreshSpin(cx) {
    if (!this.refreshSpinning || this.spinStopArmed || this.loading || this.commitsLoading) return;
    const elapsed = Date.now() - (this.spinStartedAt ?? 0);
    const rem = elapsed < SPIN_MS ? SPIN_MS - elapsed : (SPIN_MS - (elapsed % SPIN_MS)) % SPIN_MS;
    if (rem <= 30) {
      this.refreshSpinning = false;
      cx.notify();
      return;
    }
    this.spinStopArmed = true;
    cx.timer.after(rem, (cx) => {
      this.spinStopArmed = false;
      if (!this.loading && !this.commitsLoading) {
        this.refreshSpinning = false;
        cx.notify();
      }
    });
  },
};
