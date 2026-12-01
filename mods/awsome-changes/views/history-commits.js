import { div } from "gpui-kit";
import { v_flex, h_flex, v_virtual_list, Scrollbar, v_resizable, resizable_panel } from "gpui-base";
import { theme } from "herdr";
import { grouped, shortAgo, stamp, timeAgo } from "../git/model.js";
import { Message, PaneButton, codeFont, PANEL as P, HISTORY as H } from "./ui.js";
import { GroupTitle } from "./ui-tree.js";
import { LaneCell, RefLabel } from "./ui-history.js";
import { MONO_11 } from "./sidebar-shared.js";

// The graph's lane colors, one hue each, blue first like the current branch's label (§4.6a).
const laneColors = (t) => [t.ansi4, t.ansi2, t.ansi5, t.ansi6, t.ansi3, t.ansi1];

export const historyCommitsMethods = {
  // ── History (§4.6a) ───────────────────────────────────────────────────────

  // Commits and, when one is chosen, its details: groups that fold, in a resizable split.
  renderHistory() {
    const commitsOpen = !this.collapsed.has("h-commits");
    const detailOpen = !this.collapsed.has("h-detail");
    const more = this.commitsDone ? "" : "+";
    const commitsTitle = GroupTitle({
      id: "h-commits",
      open: commitsOpen,
      title: [div().flex_none().child("Commits")],
      count: this.commits.length ? `${grouped(this.commits.length)}${more}` : null,
      onClick: (cx) => this.toggleGroup("h-commits", cx),
    });
    const commitsBody = this.historyView === "graph" ? this.renderGraph() : this.renderCommitList();
    const commit = this.selectedCommit;
    const detailTitle =
      commit &&
      GroupTitle({
        id: "h-detail",
        open: detailOpen,
        // A fixed title; which commit it is shows as the selected row above (§4.5b B1). The
        // title row holds only what acts on the block itself (L16).
        title: [div().flex_none().child("Details")],
        hovered: this.hoverKey === "group:h-detail",
        onHover: this.hover("group:h-detail"),
        actions: [PaneButton({ id: "commit-close", icon: "x", label: "Close (Esc)", onClick: (cx) => this.closeCommit(cx) })],
        onClick: (cx) => this.toggleGroup("h-detail", cx),
      });
    const body = v_flex().id("history").flex_1().min_h(0);
    if (commitsOpen && commit && detailOpen) {
      const room = (this.panelHeight ?? 640) - P.header - P.list;
      const detail = Math.max(H.detailMin, Math.round(room * H.detailShare));
      return body.child(
        v_resizable("history:commits+detail")
          .flex_1()
          .min_h(0)
          .child(
            resizable_panel()
              .size_range(P.title + H.listRows * P.list)
              .child(v_flex().size_full().min_h(0).child(commitsTitle).child(commitsBody)),
          )
          .child(resizable_panel().size(detail).size_range(H.detailMin).child(v_flex().size_full().min_h(0).child(detailTitle).child(this.renderCommitBody()))),
      );
    }
    return body
      .child(commitsTitle)
      .when(commitsOpen, (el) => el.child(commitsBody))
      .when(Boolean(commit), (el) => el.child(detailTitle).when(detailOpen, (el) => el.child(this.renderCommitBody())));
  },

  // The graph: a virtual list that reads the next page when it nears the end.
  renderGraph() {
    const t = theme();
    const list = div().id("graph").flex_1().min_h(0).relative().px(P.inset);
    if (this.commitsError) return list.child(Message(this.commitsError, true));
    if (!this.commits.length) return this.commitsLoading || !this.root ? list.child(Message("Loading history…")) : list;
    const commits = this.commits;
    // The last item is the loading row while there's more, else panel.end of space (§4.5b B4).
    const count = commits.length + 1;
    const sizes = this.commitsDone ? [...commits.map(() => P.list), P.end] : P.list;
    return list
      .child(
        v_virtual_list(
          "graph-rows",
          count,
          sizes,
          (i) => commits[i]?.hash ?? (this.commitsDone ? "end" : "loading"),
          (range) => {
            if (!this.commitsDone && range.end >= commits.length - H.loadAhead) this.wantMore = true;
            const rows = [];
            for (let i = range.start; i < range.end; i++)
              rows.push(
                i < commits.length
                  ? this.graphRow(i)
                  : this.commitsDone
                    ? div().id("graph-end").w_full().h(P.end)
                    : h_flex().id("graph-loading").w_full().h(P.list).px(P.rowPx).items_center().text_size(P.text).text_color(t.muted).child("Loading…"),
              );
            return rows;
          },
        )
          .size_full()
          // A virtual list's rows can't hold handlers (gpui-kit.d.ts): the list takes the click.
          .on_item_click((key, cx) => {
            const commit = this.commits.find((c) => c.hash === key);
            if (commit) this.openCommit(commit, cx);
          })
          .on_item_secondary_click((key, _ev, cx) => {
            const commit = this.commits.find((c) => c.hash === key);
            if (commit) this.openHistoryCommitMenu(commit, cx);
          }),
      )
      .child(Scrollbar.vertical("graph-rows").viewport_from_layout().absolute().inset_0());
  },

  // Whether a graph row cuts its subject off: what's left after the lanes, the labels (their
  // natural width, at most labelMax), the time and the hash (§4.6a's order).
  subjectCut(commit, row, shown) {
    const width = this.panelWidth ?? 360;
    const labels = shown.reduce((n, ref) => n + Math.min(H.labelMax, ref.name.length * 6 + 2 * H.labelPx + 2) + P.gap, 0);
    const room = width - 2 * (P.inset + P.rowPx) - this.graph.width * H.lane - labels - H.time - 7 * MONO_11 - 3 * P.gap;
    return commit.subject.length * 7 > room;
  },

  graphRow(i) {
    const t = theme();
    const commit = this.commits[i];
    const row = this.graph.rows[i];
    const colors = laneColors(t);
    const color = (lane) => colors[lane % colors.length];
    const head = commit.refs.some((r) => r.kind === "current" || r.kind === "head");
    const shown = commit.refs.slice(0, H.labels);
    const hidden = commit.refs.slice(H.labels);
    const mono = (text) => div().flex_none().text_size(P.secondary).font_family(codeFont()).text_color(t.muted).child(text);
    return (
      h_flex()
        .id(`graph-${commit.hash}`)
        .w_full()
        .h(P.list)
        .flex_none()
        .px(P.rowPx)
        .gap(P.gap)
        .items_center()
        .rounded(P.radius)
        .cursor_pointer()
        .when(this.selectedCommit?.hash === commit.hash, (el) => el.bg(t.selected))
        .hover((s) => s.bg(t.hover))
        // The author and the full time aren't on the row; the subject only when it's cut off (L20).
        .tooltip(`${this.subjectCut(commit, row, shown) ? `${commit.subject}\n` : ""}${commit.author} · ${stamp(commit.at)}`)
        .child(LaneCell({ row, lanes: this.graph.width, color, ring: head || commit.parents.length > 1 }))
        .child(div().flex_1().min_w(H.subjectMin).truncate().text_size(P.body).child(commit.subject))
        .when(shown.length > 0, (el) =>
          el.child(
            h_flex()
              .flex_shrink_1()
              .min_w(H.labelMin)
              .gap(P.gap)
              .overflow_hidden()
              .children(shown.map((ref) => RefLabel({ ...ref, color: color(row.lane) })))
              .when(hidden.length > 0, (el) =>
                el.child(
                  RefLabel({ kind: "more", name: `+${hidden.length}` })
                    .flex_none()
                    .tooltip(hidden.map((ref) => ref.name).join(", ")),
                ),
              ),
          ),
        )
        .child(mono(shortAgo(commit.at)).w(H.time).text_right())
        .child(mono(commit.short))
    );
  },

  // List: the commits grouped by where they are (local, remote, default branch), as before.
  renderCommitList() {
    const list = v_flex().id("commit-list").flex_1().min_h(0).overflow_y_scrollbar().pb(P.end);
    if (this.commitsError) return list.child(Message(this.commitsError, true));
    if (!this.commits.length) return this.commitsLoading || !this.root ? list.child(Message("Loading history…")) : list;
    const remote = this.committed;
    const more = this.commitsDone ? "" : "+";
    const local = this.branch ?? "HEAD";
    if (!remote) {
      this.addCommits(list, {
        scope: "branch",
        label: local,
        count: `${this.commits.length}${more}`,
        commits: this.commits,
        withMore: true,
      });
      return list;
    }
    const notPulled = (n) => (n ? `${n} not pulled` : null);
    const detail = (...parts) => parts.filter(Boolean).join(" · ");
    const head = this.remoteHead;
    const pushed = this.commits.filter((c) => !remote.unpushed.has(c.hash));
    this.addCommits(list, {
      scope: "branch",
      label: local,
      count: remote.unpushed.size,
      commits: this.commits.filter((c) => remote.unpushed.has(c.hash)),
    });
    if (head && head.target !== remote.name) {
      // A feature branch: what the remote branch has, then the default branch under it.
      const onBranch = pushed.filter((c) => head.ahead.has(c.hash));
      const onDefault = pushed.filter((c) => !head.ahead.has(c.hash));
      this.addCommits(list, { scope: "remote", label: remote.name, count: onBranch.length, commits: onBranch, detail: notPulled(this.behind) });
      this.addCommits(list, {
        scope: "default",
        label: head.name,
        count: `${onDefault.length}${more}`,
        commits: onDefault,
        detail: detail(head.target, notPulled(head.behind)),
        withMore: true,
      });
      return list;
    }
    this.addCommits(list, {
      scope: "remote",
      label: remote.name,
      count: `${pushed.length}${more}`,
      commits: pushed,
      detail: detail(head?.name, notPulled(this.behind)),
      withMore: true,
    });
    return list;
  },

  addCommits(list, { scope, label, count, commits, detail, withMore = false }) {
    if (!commits.length) return;
    const t = theme();
    const collapsed = this.collapsed.has(scope);
    list.child(
      GroupTitle({
        id: `group-${scope}`,
        open: !collapsed,
        title: [
          div().flex_none().font_family(codeFont()).child(label),
          ...(detail ? [div().min_w(0).truncate().font_normal().text_color(t.muted).child(detail)] : []),
        ],
        count,
        onClick: (cx) => this.toggleGroup(scope, cx),
      }),
    );
    if (collapsed) return;
    const rows = v_flex()
      .px(P.inset)
      .children(commits.map((commit) => this.commitRow(commit)));
    if (withMore && !this.commitsDone)
      rows.child(
        h_flex()
          .id("commits-more")
          .h(P.list)
          .flex_none()
          .px(P.rowPx)
          .justify_center()
          .items_center()
          .rounded(P.radius)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.loadCommits(cx, true))
          .text_size(P.text)
          .text_color(t.muted)
          .child(this.commitsLoading ? "Loading…" : "Load more"),
      );
    list.child(rows);
  },

  commitRow(commit) {
    const t = theme();
    return h_flex()
      .id(`commit-${commit.hash}`)
      .flex_none()
      .px(P.rowPx)
      .py(6)
      .gap(P.gap)
      .items_center()
      .rounded(P.radius)
      .cursor_pointer()
      .when(this.selectedCommit?.hash === commit.hash, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.openCommit(commit, cx))
      .on_mouse_down("right", (_ev, cx) => {
        cx.stop_propagation();
        this.openHistoryCommitMenu(commit, cx);
      })
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(1)
          .child(div().truncate().text_size(P.body).child(commit.subject))
          .child(
            div()
              .truncate()
              .text_size(P.secondary)
              .text_color(t.muted)
              .child(`${commit.author} · ${timeAgo(commit.at)}`),
          ),
      )
      .child(div().flex_none().text_size(P.secondary).text_color(t.muted).font_family(codeFont()).child(commit.short));
  },

  // Only a commit the remote has can be opened there.
  commitUrl(commit) {
    if (!this.repo || this.committed?.unpushed.has(commit.hash)) return null;
    return `https://github.com/${this.repo}/commit/${commit.hash}`;
  },
};
