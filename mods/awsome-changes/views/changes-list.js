import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme } from "herdr";
import { fileTree, grouped, shortAgo } from "../git/model.js";
import { gitColor, GIT_ORDER, GIT_WORD } from "../git-status.js";
import { commentCountsByFile } from "../review-store.js";
import { FileIcon, Message, PANEL as P, PaneButton } from "./ui.js";
import { GroupTitle, TreeRow } from "./ui-tree.js";
import { capital, cutOff, tipFor } from "./sidebar-shared.js";

const SCOPE_STATUS = {
  staged: (file) => file.stagedStatus,
  unstaged: (file) => file.unstagedStatus,
};

export const changesListMethods = {
  // ── Changes (§4.5, §4.5a) ─────────────────────────────────────────────────

  // The commit box on top, then the groups.
  renderChanges() {
    this.navRows = [];
    this.commentCounts = this.root ? commentCountsByFile(this.allComments(), this.root, this.on) : new Map();
    // The list ends with panel.end of space, so its end reads as the end (§4.5b B4).
    const list = v_flex().id("changes-list").flex_1().min_h(0).overflow_y_scrollbar().pb(P.end);
    if (this.error) return v_flex().flex_1().min_h(0).child(Message(this.error, true));
    const conflicts = this.files.filter((f) => f.conflict);
    const unstaged = this.files.filter((f) => f.unstaged && !f.conflict);
    const staged = this.files.filter((f) => f.staged);
    // VS Code's Source Control groups, named as the user chose (§4.5b B2). The upstream's
    // "Committed, not on origin" group is gone: History's button says what isn't pushed.
    this.addGroup(list, "conflict", "Conflicts", conflicts);
    this.addGroup(list, "staged", "Staged", staged);
    this.addGroup(list, "unstaged", "Unstaged", unstaged);
    this.addStashesGroup(list);
    const limit = this.settings.limits.files;
    if (this.total > limit)
      list.child(
        div()
          .px(P.px)
          .py(4)
          .text_size(P.secondary)
          .text_color(theme().muted)
          .child(`Showing the first ${grouped(limit)} of ${grouped(this.total)} changed files.`),
      );
    return v_flex().id("changes").flex_1().min_h(0).child(this.renderCommitBox()).child(list);
  },

  // A group: its title (with the whole group's actions while hovered), then its rows.
  addGroup(list, scope, label, files) {
    if (!files.length) return;
    const t = theme();
    const collapsed = this.collapsed.has(scope);
    const actions =
      {
        unstaged: [
          PaneButton({ id: "discard-all", icon: "arrow-counter-clockwise", label: "Discard all changes…", onClick: (cx) => this.askDiscard(null, cx) }),
          PaneButton({ id: "stage-all", icon: "plus", label: "Stage all changes", onClick: (cx) => this.indexAction("stage", null, cx) }),
        ],
        staged: [PaneButton({ id: "unstage-all", icon: "minus", label: "Unstage all changes", onClick: (cx) => this.indexAction("unstage", null, cx) })],
      }[scope] ?? [];
    list.child(
      GroupTitle({
        id: `group-${scope}`,
        open: !collapsed,
        title: [
          div()
            .flex_none()
            .when(scope === "conflict", (el) => el.text_color(t.ansi5))
            .child(label),
        ],
        count: grouped(files.length),
        hovered: this.hoverKey === `group:${scope}`,
        onHover: this.hover(`group:${scope}`),
        actions,
        onClick: (cx) => this.toggleGroup(scope, cx),
      }),
    );
    if (collapsed) return;
    const rows = v_flex().px(P.inset);
    if (this.view === "flat") {
      for (const file of files) rows.child(this.fileRow(file, scope, 0));
    } else {
      const closed = new Set([...this.closed].filter((key) => key.startsWith(`${scope}:`)).map((key) => key.slice(scope.length + 1)));
      const closedKey = [...closed].sort().join("\0");
      this.treeCache ??= new Map();
      let cached = this.treeCache.get(scope);
      if (!cached || cached.filesRef !== this.files || cached.closedKey !== closedKey) {
        const statusOf = SCOPE_STATUS[scope] ?? ((file) => file.status);
        cached = { filesRef: this.files, closedKey, tree: fileTree(files, closed, statusOf) };
        this.treeCache.set(scope, cached);
      }
      for (const row of cached.tree)
        rows.child(row.kind === "folder" ? this.folderRow(row, scope, closed.has(row.path)) : this.fileRow(row.file, scope, row.depth));
    }
    list.child(rows);
  },

  folderRow(row, scope, closed) {
    const t = theme();
    const key = `${scope}:${row.path}`;
    const toggle = (cx) => {
      if (closed) this.closed.delete(key);
      else this.closed.add(key);
      cx.notify();
    };
    this.navRows.push({ key: `folder:${key}`, open: !closed, toggle });
    const hovered = this.hoverKey === `folder:${key}`;
    // The whole folder's actions while hovered (§4.5b B2): Unstaged discards or stages it,
    // Staged unstages it.
    const actions = !hovered
      ? null
      : scope === "unstaged"
        ? [
            PaneButton({ id: `discard-${key}`, icon: "arrow-counter-clockwise", label: "Discard changes…", onClick: (cx) => this.askDiscard(row.path, cx) }),
            PaneButton({ id: `stage-${key}`, icon: "plus", label: "Stage changes", onClick: (cx) => this.indexAction("stage", row.path, cx) }),
          ]
        : scope === "staged"
          ? [PaneButton({ id: `unstage-${key}`, icon: "minus", label: "Unstage changes", onClick: (cx) => this.indexAction("unstage", row.path, cx) })]
          : null;
    return TreeRow({
      id: `folder-${key}`,
      depth: row.depth,
      chevron: !closed,
      icon: FileIcon({ icons: this.fileIcons, path: `${this.root}/${row.path}`, dir: true, open: !closed, size: P.fileIcon }),
      name: row.name,
      color: gitColor(t, row.status),
      actions,
      // What's inside (the folder shows only its worst status's color); the path only if cut off.
      tip: tipFor([
        cutOff(row.name, "", this.rowRoom(row.depth, false)) ? row.path : "",
        ...GIT_ORDER.filter((s) => row.counts?.[s]).map((s) => `${grouped(row.counts[s])} ${GIT_WORD[s]}`),
      ]),
      ringed: this.ringed(`folder:${key}`),
      onHover: this.hover(`folder:${key}`),
      onClick: (cx) => {
        this.point(`folder:${key}`);
        toggle(cx);
      },
    });
  },

  // A changed file (§4.5b B2): name in its status color, +N −N, and on hover, in the same slot,
  // VS Code's inline actions: Preview, Discard (Unstaged only), Stage or Unstage.
  fileRow(file, scope, depth) {
    const t = theme();
    const parts = file.path.split("/");
    const name = parts.pop();
    const stats = scope === "staged" ? file.stagedStats : scope === "unstaged" ? file.unstagedStats : file;
    const status = (SCOPE_STATUS[scope] ?? ((f) => f.status))(file) ?? (file.conflict ? "U" : null);
    const open = this.activeSelection();
    const key = `file:${scope}:${file.path}`;
    this.navRows.push({ key, file, scope });
    const hovered = this.hoverKey === key;
    // In Conflicts, staging marks the file resolved (VS Code).
    const stage = scope === "staged" ? "unstage" : "stage";
    const actions = hovered
      ? [
          PaneButton({ id: `preview-${key}`, icon: "eye", label: "Preview", onClick: (cx) => this.openFile(file.path, cx) }),
          ...(scope === "unstaged"
            ? [
                PaneButton({
                  id: `discard-${key}`,
                  icon: "arrow-counter-clockwise",
                  label: "Discard changes…",
                  onClick: (cx) => this.askDiscard(file.path, cx),
                }),
              ]
            : []),
          PaneButton({
            id: `${stage}-${key}`,
            icon: stage === "stage" ? "plus" : "minus",
            label: stage === "stage" ? "Stage changes" : "Unstage changes",
            onClick: (cx) => this.indexAction(stage, file.path, cx),
          }),
        ]
      : null;
    return TreeRow({
      id: key,
      depth,
      flat: this.view === "flat",
      icon: FileIcon({ icons: this.fileIcons, path: `${this.root}/${file.path}`, color: t.muted, size: P.fileIcon }),
      name,
      color: gitColor(t, status),
      strike: status === "D",
      dir: this.view === "flat" ? parts.join("/") : "",
      delta: file.conflict ? null : { add: stats.add ? grouped(stats.add) : "", del: stats.del ? grouped(stats.del) : "" },
      comments: this.commentCounts?.get(file.path) ?? 0,
      actions,
      selected: open?.path === file.path && open?.scope === scope,
      // The status in words, the other half of a partly staged file, binary; the path only if
      // the row cuts it off. Never the name or +N −N again: the row shows them.
      tip: tipFor([
        cutOff(name, this.view === "flat" ? parts.join("/") : "", this.rowRoom(depth, this.view === "flat")) ? file.path : "",
        capital(file.conflict ? file.conflictKind : GIT_WORD[status]),
        scope === "unstaged" && file.staged ? `Also staged +${grouped(file.stagedStats.add)} −${grouped(file.stagedStats.del)}` : "",
        scope === "staged" && file.unstaged ? `Also unstaged +${grouped(file.unstagedStats.add)} −${grouped(file.unstagedStats.del)}` : "",
        file.binary ? "Binary file" : "",
      ]),
      ringed: this.ringed(key),
      onHover: this.hover(key),
      onMenu: (cx) => this.openRowMenu(file, scope, key, cx),
      onClick: (cx) => {
        this.point(key);
        this.pick(file, scope, cx);
      },
    });
  },

  // The pixels a row has for its name and folder: the panel less the insets, indent, chevron
  // slot, icon, gaps and the 64px +N −N slot (§2.9).
  rowRoom(depth, flat) {
    const width = this.panelWidth ?? 360;
    const chevron = flat ? 0 : P.chevron + P.treeGap;
    return width - 2 * (P.inset + P.rowPx) - depth * P.indent - chevron - P.fileIcon - 3 * P.treeGap - P.delta;
  },

  addStashesGroup(list) {
    const stashes = this.stashes ?? [];
    if (!stashes.length) return;
    const collapsed = this.collapsed.has("stashes");
    list.child(
      GroupTitle({
        id: "group-stashes",
        open: !collapsed,
        title: [div().flex_none().child("Stashes")],
        count: grouped(stashes.length),
        hovered: this.hoverKey === "group:stashes",
        onHover: this.hover("group:stashes"),
        actions: [],
        onClick: (cx) => this.toggleGroup("stashes", cx),
      }),
    );
    if (collapsed) return;
    list.child(
      v_flex()
        .px(P.inset)
        .children(stashes.map((s) => this.stashRow(s))),
    );
  },

  stashRow(stash) {
    const t = theme();
    return h_flex()
      .id(`stash-${stash.index}`)
      .h(P.line)
      .px(P.rowPx)
      .gap(P.gap)
      .items_center()
      .rounded(P.radius)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.viewStash(stash.ref, cx))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.openStashMenu(stash, cx);
      })
      .child(div().flex_none().text_size(P.secondary).text_color(t.muted).child(`#${stash.index}`))
      .child(div().flex_1().min_w(0).truncate().text_size(P.body).child(stash.message))
      .child(div().flex_none().text_size(P.secondary).text_color(t.dim).child(shortAgo(stash.at)));
  },

  ringed(key) {
    return key === this.cursor && !this.typing && this.focus.is_focused();
  },
};
