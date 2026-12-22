import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { closeOverlay, home, notify, panes, props, run, spaces, theme } from "herdr";
import {
  findCleanableMergedWorktrees,
  findCurrentWorktree,
  findSpaceForWorktree,
  formatRelativeAge,
  formatSyncDelta,
  pathsEqual,
  shortenHomePath,
  sortWorktreesByAttention,
  worktreeRole,
  worktreeRowTitle,
} from "./worktrees-git.js";

const WORKTREE_ICON = "mods/awsome-statusline/icons/worktree.svg";
const UI_ICON = (name) => `mods/awsome-icons/ui/${name}.svg`;
const GUTTER_W = 16;
const ACTIONS_W = 76;

function iconButton({ id, icon, tip, danger = false, spin = false, active = false, onClick, t }) {
  let color = t.muted;
  if (danger) color = t.blocked;
  else if (active) color = t.accent;
  const iconEl = svg(UI_ICON(icon)).size(13).flex_none().text_color(color);
  return h_flex()
    .id(id)
    .size(24)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(5)
    .cursor_pointer()
    .tooltip(tip)
    .when(active, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover))
    .on_click((e, cx) => {
      e.stop_propagation?.();
      onClick(cx);
    })
    .child(spin ? iconEl.spin(900) : iconEl);
}

function textAction({ id, label, width = null, danger = false, primary = false, disabled = false, onClick, t }) {
  const bg = primary ? t.accent : t.raised;
  let borderColor = t.input;
  if (danger) borderColor = t.blocked;
  else if (primary) borderColor = t.accent;
  let fg = t.foreground;
  if (danger) fg = t.blocked;
  else if (primary) fg = t.accent_foreground;
  return h_flex()
    .id(id)
    .h(24)
    .when(width !== null, (el) => el.w(width).justify_center())
    .when(width === null, (el) => el.px(8))
    .flex_none()
    .items_center()
    .rounded(5)
    .border(1)
    .border_color(borderColor)
    .bg(bg)
    .text_size(11.5)
    .font_medium()
    .text_color(fg)
    .when(disabled, (el) => el.opacity(0.45))
    .when(!disabled, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(primary ? t.accent : t.hover))
        .on_click((e, cx) => {
          e.stop_propagation?.();
          onClick(cx);
        }),
    )
    .child(label);
}

function openWorktreeSpace(item, openSpace, isCurrent, machine) {
  closeOverlay(props().overlay);
  if (isCurrent) return;
  if (openSpace) run("space.select", { id: openSpace.id });
  else run("space.new", { folder: item.path, machine: machine ?? "" });
}

function renderStatusDot(isCurrent, openSpace, t) {
  const status = openSpace?.status ?? null;
  let fill = null;
  if (status === "blocked") fill = t.blocked;
  else if (status === "working") fill = t.working;
  else if (status === "done") fill = t.done;
  else if (isCurrent) fill = t.accent;
  else if (openSpace) fill = t.muted;

  const dot = div()
    .size(6)
    .rounded(3)
    .when(Boolean(fill), (el) => el.bg(fill))
    .when(!fill, (el) => el.border(1).border_color(t.dim));
  return h_flex().w(GUTTER_W).flex_none().items_center().justify_center().child(dot);
}

function renderMetaLine(item, isCurrent, openSpace, now, t) {
  const role = worktreeRole(item, isCurrent, openSpace);
  const dirty = typeof item.dirty === "number" && item.dirty > 0 ? item.dirty : 0;
  const sync = formatSyncDelta(item.ahead, item.behind);
  const age = formatRelativeAge(item.at, now);
  const parts = [];
  if (role) parts.push({ text: role.text, color: t[role.tone] ?? t.muted, medium: role.tone === "accent" || role.tone === "done" });
  if (dirty > 0) parts.push({ text: `~${dirty}`, color: t.ansi3, medium: true });
  if (sync) parts.push({ text: sync, color: t.muted, medium: false });
  if (age && parts.length < 3) parts.push({ text: age, color: t.dim, medium: false });
  if (!parts.length) return null;

  const children = [];
  parts.forEach((part, index) => {
    if (index > 0) children.push(div().text_size(11).text_color(t.dim).child("·"));
    children.push(
      div()
        .text_size(11)
        .text_color(part.color)
        .when(part.medium, (el) => el.font_medium())
        .child(part.text),
    );
  });
  return h_flex().gap(5).items_center().children(children);
}

function renderRowSlot3(item, state, actions, t) {
  if (!item.main && !item.locked) {
    return iconButton({
      id: `wt-del-${item.path}`,
      icon: "trash",
      tip: "Remove worktree",
      danger: true,
      t,
      onClick: (cx) => actions.startRemoveCheck(item, state, cx),
    });
  }
  if (item.locked) {
    const tip = item.lockReason ? `Locked: ${item.lockReason}` : "Locked worktree";
    return h_flex()
      .size(24)
      .flex_none()
      .items_center()
      .justify_center()
      .tooltip(tip)
      .child(svg(UI_ICON("lock-simple")).size(12).flex_none().text_color(t.dim));
  }
  return div().size(24).flex_none();
}

function renderRowActions(item, openSpace, state, actions, t) {
  if (pathsEqual(state.checkingPath, item.path)) {
    return h_flex().w(ACTIONS_W).flex_none().justify_end().child(div().text_size(11).text_color(t.dim).child("Checking…"));
  }
  if (pathsEqual(state.removingPath, item.path)) {
    return h_flex().w(ACTIONS_W).flex_none().justify_end().child(div().text_size(11).text_color(t.dim).child("Removing…"));
  }
  if (state.confirm && pathsEqual(state.confirm.path, item.path)) {
    const dirty = state.confirm.dirty;
    return h_flex()
      .gap(4)
      .flex_none()
      .items_center()
      .child(
        textAction({
          id: `wt-cancel-${item.path}`,
          label: "Cancel",
          t,
          onClick: (cx) => {
            state.confirm = null;
            cx.notify();
          },
        }),
      )
      .child(
        textAction({
          id: `wt-confirm-${item.path}`,
          label: dirty ? "Force" : "Remove",
          danger: true,
          t,
          onClick: (cx) => actions.confirmRemove(item, openSpace, dirty, state, cx),
        }),
      );
  }
  return h_flex()
    .w(ACTIONS_W)
    .gap(2)
    .flex_none()
    .items_center()
    .justify_end()
    .child(
      iconButton({
        id: `wt-split-${item.path}`,
        icon: "columns",
        tip: "Open in split pane",
        t,
        onClick: () => {
          closeOverlay(props().overlay);
          run("terminal.open", { folder: item.path, place: "right" });
        },
      }),
    )
    .child(
      iconButton({
        id: `wt-copy-${item.path}`,
        icon: "copy",
        tip: "Copy path",
        t,
        onClick: (cx) => {
          cx.write_to_clipboard(item.path);
          notify({ title: "Copied path", body: item.path, timeout: 1500 });
        },
      }),
    )
    .child(renderRowSlot3(item, state, actions, t));
}

function rowTooltip(item, openSpace, userHome) {
  const parts = [shortenHomePath(item.path, userHome)];
  if (openSpace?.status) parts.push(`Agent: ${openSpace.status}`);
  if (typeof item.dirty === "number" && item.dirty > 0) parts.push(`${item.dirty} changed`);
  if (item.locked && item.lockReason) parts.push(`Locked: ${item.lockReason}`);
  return parts.join(" · ");
}

function renderWorktreeRow(item, index, ctx, state, actions, t) {
  const { currentPath, spaceByPath, userHome, now } = ctx;
  const isCurrent = Boolean(currentPath && pathsEqual(item.path, currentPath));
  const isFocused = state.cursor === index;
  const openSpace = spaceByPath.get(item.path) ?? null;
  const title = worktreeRowTitle(item);
  const meta = renderMetaLine(item, isCurrent, openSpace, now, t);
  let rowBorder = t.popover;
  if (isFocused) rowBorder = t.accent;
  else if (isCurrent) rowBorder = t.selected;
  return h_flex()
    .id(`wt-row-${item.path}`)
    .h(44)
    .px(8)
    .gap(8)
    .flex_none()
    .items_center()
    .rounded(7)
    .border(1)
    .border_color(rowBorder)
    .when(isCurrent, (el) => el.bg(t.selected))
    .cursor_pointer()
    .hover((s) => s.bg(isCurrent ? t.selected : t.hover))
    .tooltip(rowTooltip(item, openSpace, userHome))
    .on_click(() => openWorktreeSpace(item, openSpace, isCurrent, state.machine))
    .child(renderStatusDot(isCurrent, openSpace, t))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .child(
          div()
            .truncate()
            .text_size(12.5)
            .text_color(t.foreground)
            .when(isCurrent, (el) => el.font_semibold())
            .when(!isCurrent, (el) => el.font_medium())
            .child(title),
        )
        .when(Boolean(meta), (el) => el.child(meta)),
    )
    .child(renderRowActions(item, openSpace, state, actions, t));
}

function renderHeader(state, actions, t) {
  const subtitle = state.repo?.name && state.active.length ? `${state.repo.name} · ${state.active.length}` : (state.repo?.name ?? "");
  return h_flex()
    .h(30)
    .px(8)
    .gap(8)
    .flex_none()
    .items_center()
    .border_b(1)
    .border_color(t.border)
    .child(h_flex().w(GUTTER_W).flex_none().items_center().justify_center().child(svg(WORKTREE_ICON).size(14).flex_none().text_color(t.muted)))
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(6)
        .items_center()
        .child(div().flex_none().font_semibold().text_size(12.5).child("Worktrees"))
        .when(Boolean(subtitle), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(subtitle))),
    )
    .child(
      h_flex()
        .w(ACTIONS_W)
        .gap(2)
        .flex_none()
        .items_center()
        .justify_end()
        .child(
          iconButton({
            id: "wt-new-toggle",
            icon: "plus",
            tip: "New worktree",
            active: state.creating,
            t,
            onClick: (cx) => (state.creating ? actions.closeCreateBar(state, cx) : actions.openCreateBar(state, cx)),
          }),
        )
        .child(
          iconButton({
            id: "wt-refresh",
            icon: "arrows-clockwise",
            tip: state.loading ? "Refreshing…" : "Refresh worktrees",
            spin: state.loading,
            t,
            onClick: (cx) => actions.refresh(state, cx),
          }),
        ),
    );
}

function renderTargetChoice(id, label, selected, onClick, t) {
  return h_flex()
    .id(id)
    .h(20)
    .px(7)
    .flex_none()
    .items_center()
    .rounded(4)
    .border(1)
    .border_color(selected ? t.accent : t.border)
    .bg(selected ? t.selected : t.background)
    .text_size(11)
    .text_color(selected ? t.foreground : t.muted)
    .when(selected, (el) => el.font_medium())
    .cursor_pointer()
    .hover((s) => s.bg(selected ? t.selected : t.hover))
    .on_click((e, cx) => {
      e.stop_propagation?.();
      onClick(cx);
    })
    .child(label);
}

function renderCreateBar(state, actions, t) {
  const canCreate = Boolean(state.createText.trim()) && !state.busy;
  const target = state.createTarget ?? "split";
  return v_flex()
    .id("wt-create-bar")
    .px(8)
    .py(6)
    .gap(6)
    .flex_none()
    .rounded(7)
    .bg(t.surface)
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(
          h_flex()
            .w(GUTTER_W)
            .flex_none()
            .items_center()
            .justify_center()
            .child(svg(UI_ICON("git-branch")).size(13).flex_none().text_color(t.muted)),
        )
        .child(
          Input.new(state.input)
            .flex_1()
            .min_w(0)
            .h(26)
            .px(8)
            .items_center()
            .rounded(5)
            .border(1)
            .border_color(state.inputFocused ? t.accent : t.input)
            .bg(t.background)
            .text_size(12)
            .text_color(t.foreground),
        )
        .child(
          h_flex()
            .w(ACTIONS_W)
            .gap(2)
            .flex_none()
            .items_center()
            .justify_end()
            .child(
              textAction({
                id: "wt-create-submit",
                label: state.busy ? "…" : "Create",
                width: 50,
                primary: true,
                disabled: !canCreate,
                t,
                onClick: (cx) => actions.submitCreate(state, cx),
              }),
            )
            .child(
              iconButton({
                id: "wt-create-close",
                icon: "x",
                tip: "Cancel",
                t,
                onClick: (cx) => actions.closeCreateBar(state, cx),
              }),
            ),
        ),
    )
    .child(
      h_flex()
        .pl(24)
        .gap(6)
        .items_center()
        .child(div().text_size(11).text_color(t.dim).child("Open in"))
        .child(
          renderTargetChoice(
            "wt-target-split",
            "Split pane",
            target === "split",
            (cx) => {
              state.createTarget = "split";
              cx.notify();
            },
            t,
          ),
        )
        .child(
          renderTargetChoice(
            "wt-target-space",
            "New space",
            target === "space",
            (cx) => {
              state.createTarget = "space";
              cx.notify();
            },
            t,
          ),
        ),
    );
}

function renderMergedFooter(merged, ctx, state, actions, t) {
  const tip = merged.map((item) => worktreeRowTitle(item)).join("\n");
  const label = merged.length === 1 ? "1 merged worktree" : `${merged.length} merged worktrees`;
  const confirming = Boolean(state.confirmCleanMerged);
  return h_flex()
    .id("wt-clean-merged")
    .h(32)
    .px(8)
    .gap(8)
    .flex_none()
    .items_center()
    .border_t(1)
    .border_color(t.border)
    .tooltip(tip)
    .child(
      h_flex()
        .w(GUTTER_W)
        .flex_none()
        .items_center()
        .justify_center()
        .child(svg(UI_ICON("check")).size(13).flex_none().text_color(t.done)),
    )
    .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(label))
    .when(confirming, (el) =>
      el.child(
        h_flex()
          .gap(4)
          .flex_none()
          .items_center()
          .child(
            textAction({
              id: "wt-clean-cancel",
              label: "Cancel",
              t,
              onClick: (cx) => {
                state.confirmCleanMerged = false;
                cx.notify();
              },
            }),
          )
          .child(
            textAction({
              id: "wt-clean-confirm",
              label: state.busy ? "…" : `Clean ${merged.length}`,
              danger: true,
              disabled: state.busy,
              t,
              onClick: (cx) => actions.cleanMerged(merged, ctx.spaceByPath, state, cx),
            }),
          ),
      ),
    )
    .when(!confirming, (el) =>
      el.child(
        h_flex()
          .w(ACTIONS_W)
          .flex_none()
          .justify_end()
          .child(
            textAction({
              id: "wt-clean-btn",
              label: state.busy ? "…" : "Clean",
              disabled: state.busy,
              t,
              onClick: (cx) => {
                state.confirmCleanMerged = true;
                state.confirm = null;
                cx.notify();
              },
            }),
          ),
      ),
    );
}

function renderPrunableFooter(prunable, state, actions, userHome, t) {
  const tip = prunable.map((item) => shortenHomePath(item.path, userHome)).join("\n");
  const label = prunable.length === 1 ? "1 stale worktree" : `${prunable.length} stale worktrees`;
  return h_flex()
    .id("wt-prunable")
    .h(32)
    .px(8)
    .gap(8)
    .flex_none()
    .items_center()
    .border_t(1)
    .border_color(t.border)
    .tooltip(tip)
    .child(
      h_flex()
        .w(GUTTER_W)
        .flex_none()
        .items_center()
        .justify_center()
        .child(svg(UI_ICON("warning")).size(13).flex_none().text_color(t.ansi3)),
    )
    .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(label))
    .child(
      h_flex()
        .w(ACTIONS_W)
        .flex_none()
        .justify_end()
        .child(
          textAction({
            id: "wt-prune-btn",
            label: state.busy ? "…" : "Prune",
            disabled: state.busy,
            t,
            onClick: (cx) => actions.runPrune(state, cx),
          }),
        ),
    );
}

function handleEscape(state, actions, cx) {
  if (state.creating) {
    actions.closeCreateBar(state, cx);
    cx.stop_propagation();
  } else if (state.confirm) {
    state.confirm = null;
    cx.stop_propagation();
    cx.notify();
  } else if (state.confirmCleanMerged) {
    state.confirmCleanMerged = false;
    cx.stop_propagation();
    cx.notify();
  }
}

function moveCursor(state, delta, len, cx) {
  let base = state.cursor;
  if (base < 0) base = delta > 0 ? -1 : 0;
  state.cursor = (base + delta + len) % len;
  cx.stop_propagation();
  cx.notify();
}

function handlePopupKey(event, ordered, state, ctx, actions, cx) {
  if (event.key === "escape") return handleEscape(state, actions, cx);
  if (state.creating || state.confirm || state.confirmCleanMerged || !ordered.length) return;
  if (event.key === "down") return moveCursor(state, 1, ordered.length, cx);
  if (event.key === "up") return moveCursor(state, -1, ordered.length, cx);
  if (event.key !== "enter") return;
  const item = ordered[state.cursor];
  if (!item) return;
  const isCurrent = Boolean(ctx.currentPath && pathsEqual(item.path, ctx.currentPath));
  const openSpace = ctx.spaceByPath.get(item.path) ?? null;
  cx.stop_propagation();
  openWorktreeSpace(item, openSpace, isCurrent, state.machine);
}

export function renderWorktreesPopup(state, actions) {
  const t = theme();
  const current = findCurrentWorktree(state.cwd ?? "", state.active);
  const userHome = state.machine ? "" : home();
  const spaceList = spaces();
  const paneList = panes();
  const spaceByPath = new Map();
  for (const item of state.active) {
    const sp = findSpaceForWorktree(item.path, state.active, state.machine, spaceList, paneList);
    if (sp) spaceByPath.set(item.path, sp);
  }
  const ordered = sortWorktreesByAttention(state.active, spaceByPath);
  const cleanableMerged = findCleanableMergedWorktrees(ordered, current?.path ?? "");
  const ctx = {
    currentPath: current?.path ?? "",
    spaceByPath,
    userHome,
    now: Date.now(),
  };
  return v_flex()
    .id("statusline-worktrees-popup")
    .size_full()
    .p(8)
    .gap(6)
    .rounded(10)
    .border(1)
    .border_color(t.border)
    .bg(t.popover)
    .shadow_md()
    .text_size(12.5)
    .text_color(t.foreground)
    .track_focus(state.focus)
    .on_key_down((event, cx) => handlePopupKey(event, ordered, state, ctx, actions, cx))
    .child(renderHeader(state, actions, t))
    .when(state.creating && Boolean(state.input), (el) => el.child(renderCreateBar(state, actions, t)))
    .when(Boolean(state.error), (el) => el.child(div().pl(32).pr(8).text_size(11.5).text_color(t.blocked).child(state.error)))
    .child(
      v_flex()
        .id("wt-list")
        .flex_1()
        .min_h(0)
        .gap(2)
        .overflow_y_scrollbar()
        .when(ordered.length === 0, (el) =>
          el.child(
            v_flex()
              .flex_1()
              .py(18)
              .items_center()
              .justify_center()
              .child(
                div()
                  .text_size(12)
                  .text_color(t.muted)
                  .child(state.loading ? "Loading…" : "No worktrees"),
              ),
          ),
        )
        .children(ordered.map((item, index) => renderWorktreeRow(item, index, ctx, state, actions, t)))
        .child(div().h(12).flex_none()),
    )
    .when(cleanableMerged.length > 0, (el) => el.child(renderMergedFooter(cleanableMerged, ctx, state, actions, t)))
    .when(state.prunable.length > 0, (el) => el.child(renderPrunableFooter(state.prunable, state, actions, userHome, t)));
}
