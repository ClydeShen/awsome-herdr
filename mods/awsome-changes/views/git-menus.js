// The More actions menu (docs/REQUIREMENTS.md §4.11 section 2), the confirmations of the Git
// operations, and where a choice made in a popup or dialog copy runs: the sidebar copy, which
// holds the repository (as the row menu does, row-actions.js).
import { div } from "gpui-kit";
import { setShared, openOverlay, closeOverlay, props, notify, window } from "herdr";
import { menuView, menuFrame, menuNav, menuWidth, menuHeight, menuKey, keyFor } from "../menu.js";
import { confirmView, confirmHeight, confirmKey, CONFIRM } from "../confirm.js"; // shared awsome-* confirmation (identical copies in each mod)
import { codeFont } from "./ui.js";

const BUSY = "Another Git operation is running";
const IN_PROGRESS = "Finish the current Git operation first";
const NO_REMOTES = "This repository has no remotes";
const NO_UPSTREAM = "Publish the branch first";
const NO_STASHES = "There are no stashes";
const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;

const guard = (base, ok, msg) => base ?? (ok ? null : msg);

function moreReasons(s) {
  const busy = s.busy ? BUSY : null;
  const remote = guard(busy, s.remotes, NO_REMOTES);
  return {
    busy,
    remote,
    upstream: guard(remote, s.upstream, NO_UPSTREAM),
    stash: guard(busy, s.stashes, NO_STASHES),
    amend: guard(busy, s.hasHead, "There is no commit to amend"),
    undo: guard(busy, s.hasHead, "There is no commit to undo"),
    inProgress: guard(busy, !s.inProgress, IN_PROGRESS),
    rename: guard(busy, s.branch && !s.detached, "Checkout a branch first"),
    publish: guard(remote, !s.upstream, "The branch is already published"),
    changes: guard(busy, s.changes, "There are no changes to stash"),
    staged: guard(busy, s.staged, "No staged changes to stash"),
    viewStash: s.stashes ? null : NO_STASHES,
  };
}

// The menu's entries from a snapshot of the panel (taken when it opens). act(id) hands the choice back.
// s: { busy, remotes, upstream, hasHead, changes, staged, stashes, branch, detached, inProgress }
export function moreEntries(s, act) {
  const item = (id, label, reason = null, keys = null) => ({ id, label, keys, disabled: Boolean(reason), reason, run: () => act(id) });
  const r = moreReasons(s);
  const mac = window()?.platform === "macos";
  return [
    item("pull", "Pull", r.upstream),
    item("push", "Push", r.remote),
    item("checkout", "Checkout to…", r.busy),
    item("fetch", "Fetch", r.remote),
    "-",
    item("next-repo", "Next repository with changes", null, keyFor("awsome-changes.nextRepo", mac)),
    "-",
    {
      id: "commit",
      label: "Commit",
      submenu: [item("commit", "Commit", r.busy), item("amend", "Commit (amend)", r.amend), item("undo", "Undo last commit", r.undo)],
    },
    {
      id: "pullpush",
      label: "Pull, push",
      submenu: [
        item("sync", "Sync", r.upstream),
        "-",
        item("pull", "Pull", r.upstream),
        item("pull-rebase", "Pull (rebase)", r.upstream),
        "-",
        item("push", "Push", r.remote),
        "-",
        item("fetch", "Fetch", r.remote),
        item("fetch-prune", "Fetch (prune)", r.remote),
      ],
    },
    {
      id: "branch",
      label: "Branch",
      submenu: [
        item("merge", "Merge…", r.inProgress),
        item("rebase", "Rebase branch…", r.inProgress),
        "-",
        item("create-branch", "Create branch…", r.busy),
        item("create-branch-from", "Create branch from…", r.busy),
        item("rename-branch", "Rename branch…", r.rename),
        item("delete-branch", "Delete branch…", r.busy),
        "-",
        item("publish", "Publish branch…", r.publish),
      ],
    },
    {
      id: "stash",
      label: "Stash",
      submenu: [
        item("stash", "Stash", r.changes),
        item("stash-untracked", "Stash (include untracked)", r.changes),
        item("stash-staged", "Stash staged", r.staged),
        "-",
        item("apply-latest", "Apply latest stash", r.stash),
        item("apply", "Apply stash…", r.stash),
        "-",
        item("pop-latest", "Pop latest stash", r.stash),
        item("pop", "Pop stash…", r.stash),
        "-",
        item("drop", "Drop stash…", r.stash),
        item("drop-all", "Drop all stashes…", r.stash),
        "-",
        item("view", "View stash…", r.viewStash),
      ],
    },
  ];
}

// A commit's right-click menu in History (docs/REQUIREMENTS.md §4.11b).
export function historyCommitMenuEntries(m, act) {
  const busy = m.busy ? BUSY : null;
  const cherryReason = busy ?? (m.inProgress ? IN_PROGRESS : null);
  return [
    { id: "checkout", label: "Checkout", disabled: Boolean(busy), reason: busy, run: () => act("commit-checkout") },
    { id: "create-branch", label: "Create branch from…", disabled: Boolean(busy), reason: busy, run: () => act("commit-create-branch") },
    { id: "cherry-pick", label: "Cherry pick", disabled: Boolean(cherryReason), reason: cherryReason, run: () => act("commit-cherry-pick") },
    "-",
    { id: "copy-hash", label: "Copy full hash", icon: UI("copy"), run: () => act("commit-copy-hash") },
  ];
}

// A stash row's right-click menu in Changes (docs/REQUIREMENTS.md §4.11b).
export function stashMenuEntries(m, act) {
  const busy = m.busy ? BUSY : null;
  return [
    { id: "view", label: "View stash", run: () => act("stash-view") },
    "-",
    { id: "pop", label: "Pop stash", disabled: Boolean(busy), reason: busy, run: () => act("stash-pop") },
    { id: "apply", label: "Apply stash", disabled: Boolean(busy), reason: busy, run: () => act("stash-apply") },
    "-",
    { id: "drop", label: "Drop stash…", danger: true, disabled: Boolean(busy), reason: busy, run: () => act("stash-drop") },
  ];
}

// A changed file's right-click menu inside Commit Details (docs/REQUIREMENTS.md §4.11b).
export function commitFileMenuEntries(act) {
  return [
    { id: "diff", label: "Open diff", icon: UI("git-diff"), run: () => act("commit-file-diff") },
    { id: "preview", label: "Preview", icon: UI("eye"), run: () => act("commit-file-preview") },
    "-",
    { id: "copy-rel", label: "Copy relative path", icon: UI("copy"), run: () => act("commit-file-copy-rel") },
  ];
}

export const gitMenuMethods = {
  // Opens the menu under the pointer. The stash count is read first: it decides four entries.
  openMoreMenu(cx) {
    if (!this.root) return;
    const { root, on, context } = this;
    cx.spawn(async () => {
      const stashes = await this.git(["stash", "list", "--format=%gd"], root, on);
      const snapshot = {
        context,
        busy: Boolean(this.busy),
        remotes: (this.remotes ?? []).length > 0 || Boolean(this.branchInfo?.upstream),
        upstream: this.branchInfo?.upstream ?? null,
        hasHead: Boolean(this.hasHead),
        changes: (this.allFiles ?? []).length > 0,
        staged: (this.allFiles ?? []).some((f) => f.staged),
        stashes: stashes.code === 0 ? stashes.stdout.split("\n").filter(Boolean).length : 0,
        branch: this.branchInfo?.branch ?? null,
        detached: Boolean(this.branchInfo?.detached),
        inProgress: Boolean(this.inProgress),
      };
      openOverlay({ mod: "awsome-changes", kind: "popup", frame: "none", ...menuFrame(moreEntries(snapshot, () => {})), props: { more: snapshot } });
    });
  },

  // The popup copy. Submenus open on hover and with the arrow keys (menuNav).
  renderMoreMenu() {
    const close = () => closeOverlay(props().overlay);
    const act = (id) => setShared("awsome-changes.row-action", { action: `git:${id}`, context: this.more.context, at: Date.now() });
    const entries = moreEntries(this.more, act);
    const state = this.moreState;
    const runEntry = (e) => {
      close();
      e.run();
    };
    return div()
      .size_full()
      .track_focus(this.menuHandle)
      .on_key_down((ev, cx) => {
        if (!menuNav(state, entries, ev.key, runEntry, close)) return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(
        menuView({
          id: "changes-more",
          entries,
          at: state.at,
          open: state.open,
          subAt: state.subAt,
          run: (e) => runEntry(e),
          onOpen: (id, cx) => {
            state.open = id;
            state.subAt = -1;
            cx.notify();
          },
          onDismiss: () => close(),
        }),
      );
  },

  // Opens the History commit context menu under the pointer.
  openHistoryCommitMenu(commit, cx) {
    if (!this.root || !commit) return;
    const m = {
      hash: commit.hash,
      short: commit.short,
      busy: Boolean(this.busy),
      inProgress: Boolean(this.inProgress),
      context: this.context,
    };
    const entries = historyCommitMenuEntries(m, () => {});
    openOverlay({ mod: "awsome-changes", kind: "popup", frame: "none", width: menuWidth(entries), height: menuHeight(entries), props: { commitMenu: m } });
    cx.notify();
  },

  renderHistoryCommitMenu() {
    const close = () => closeOverlay(props().overlay);
    const m = this.commitMenu;
    const act = (id) =>
      setShared("awsome-changes.row-action", {
        action: `git:${id}`,
        value: m.hash,
        extra: { short: m.short },
        context: m.context,
        at: Date.now(),
      });
    const entries = historyCommitMenuEntries(m, act);
    const runEntry = (e) => {
      close();
      e.run();
    };
    return div()
      .size_full()
      .track_focus(this.menuHandle)
      .on_key_down((ev, cx) => {
        const next = menuKey(entries, this.at, ev.key, runEntry, close);
        if (next === null) return;
        this.at = next;
        cx.stop_propagation();
        cx.notify();
      })
      .child(menuView({ id: "changes-commit-menu", entries, at: this.at, run: runEntry }));
  },

  openStashMenu(stash, cx) {
    if (!this.root || !stash) return;
    const m = { ref: stash.ref, label: `#${stash.index}  ${stash.message}`, busy: Boolean(this.busy), context: this.context };
    const entries = stashMenuEntries(m, () => {});
    openOverlay({ mod: "awsome-changes", kind: "popup", frame: "none", width: menuWidth(entries), height: menuHeight(entries), props: { stashMenu: m } });
    cx.notify();
  },

  renderStashMenu() {
    const close = () => closeOverlay(props().overlay);
    const m = this.stashMenu;
    const act = (id) =>
      setShared("awsome-changes.row-action", {
        action: `git:${id}`,
        value: m.ref,
        extra: { label: m.label },
        context: m.context,
        at: Date.now(),
      });
    const entries = stashMenuEntries(m, act);
    const runEntry = (e) => {
      close();
      e.run();
    };
    return div()
      .size_full()
      .track_focus(this.menuHandle)
      .on_key_down((ev, cx) => {
        const next = menuKey(entries, this.at, ev.key, runEntry, close);
        if (next === null) return;
        this.at = next;
        cx.stop_propagation();
        cx.notify();
      })
      .child(menuView({ id: "changes-stash-menu", entries, at: this.at, run: runEntry }));
  },

  openCommitFileMenu(file, cx) {
    if (!this.root || !file) return;
    const m = { file, path: file.path, context: this.context };
    const entries = commitFileMenuEntries(() => {});
    openOverlay({ mod: "awsome-changes", kind: "popup", frame: "none", width: menuWidth(entries), height: menuHeight(entries), props: { commitFileMenu: m } });
    cx.notify();
  },

  renderCommitFileMenu() {
    const close = () => closeOverlay(props().overlay);
    const m = this.commitFileMenu;
    const act = (id) =>
      setShared("awsome-changes.row-action", {
        action: `git:${id}`,
        value: m.path,
        extra: { file: m.file },
        context: m.context,
        at: Date.now(),
      });
    const entries = commitFileMenuEntries(act);
    const runEntry = (e) => {
      close();
      e.run();
    };
    return div()
      .size_full()
      .track_focus(this.menuHandle)
      .on_key_down((ev, cx) => {
        const next = menuKey(entries, this.at, ev.key, runEntry, close);
        if (next === null) return;
        this.at = next;
        cx.stop_propagation();
        cx.notify();
      })
      .child(menuView({ id: "changes-commit-file-menu", entries, at: this.at, run: runEntry }));
  },

  // A confirmation as a dialog copy (§2.6). `reply` is the action its yes hands back; the dialog's
  // "Don't ask again" and its extra button come back with it.
  openAsk({ reply, text, paths = [], extra = null }) {
    openOverlay({
      mod: "awsome-changes",
      kind: "dialog",
      width: CONFIRM.width + (extra ? 100 : 0),
      height: confirmHeight(text),
      props: { ask: { context: this.context, paths, text, reply, extra } },
    });
  },

  // The dialog copy of any confirmation (the discard one too).
  renderAsk() {
    const close = () => closeOverlay(props().overlay);
    const { context, paths, text, reply, extra } = this.ask;
    const answer = (action) => {
      close();
      setShared("awsome-changes.row-action", { action, context, paths, dontAsk: Boolean(this.askDontAsk), at: Date.now() });
    };
    const yes = () => answer(reply ?? "discard-confirmed");
    return div()
      .size_full()
      .track_focus(this.menuHandle)
      .on_key_down((ev, cx) => {
        if (confirmKey(ev.key, yes, close)) cx.stop_propagation();
      })
      .child(
        confirmView({
          id: "changes-ask",
          ...text,
          dontAsk: text.dontAsk === null || text.dontAsk === undefined ? null : Boolean(this.askDontAsk),
          onToggle: (cx) => {
            this.askDontAsk = !this.askDontAsk;
            cx.notify();
          },
          onConfirm: yes,
          onCancel: close,
          mono: codeFont(),
          other: text.other ? { ...text.other, onClick: () => answer(text.other.reply) } : null,
          extra: extra ? { label: extra.label, onClick: () => answer(extra.reply) } : null,
        }),
      );
  },

  // A choice from the menu, a dialog or the status bar, in the sidebar copy. `a` carries what a
  // dialog handed back: { dontAsk, value, extra, paths }.
  gitAction(action, a = {}, cx) {
    const handlers = {
      "sync-confirmed": () => this.confirmedGit(action, a.dontAsk, cx),
      "publish-confirmed": () => this.confirmedGit(action, a.dontAsk, cx),
      pull: () => this.pullNow(cx),
      "pull-rebase": () => this.pullNow(cx, { rebase: true }),
      push: () => this.pushNow(cx),
      fetch: () => this.fetchNow(cx),
      "fetch-prune": () => this.fetchNow(cx, { prune: true }),
      sync: () => this.askSync(cx),
      publish: () => this.askPublish(cx),
      commit: () => this.setCommitMode("commit", cx),
      amend: () => this.setCommitMode("amend", cx),
      undo: () => this.askUndo(cx),
      "undo-confirmed": () => this.undoLastCommit(cx),
      checkout: () => this.openCheckoutPicker(cx),
      merge: () => this.openMergePicker(cx),
      rebase: () => this.openRebasePicker(cx),
      "create-branch": () => this.openBranchInput(null, "", cx),
      "create-branch-from": () => this.openRefPicker(cx),
      "rename-branch": () => this.openRenameBranchInput(cx),
      "delete-branch": () => this.openDeleteBranchPicker(cx),
      "delete-branch-confirmed": () => this.deleteBranch(a.paths?.[0], false, cx),
      "delete-branch-force": () => this.deleteBranch(a.paths?.[0], true, cx),
      stash: () => this.openStashInput({ untracked: false }, cx),
      "stash-untracked": () => this.openStashInput({ untracked: true }, cx),
      "stash-staged": () => this.openStashInput({ staged: true }, cx),
      "apply-latest": () => this.stashApply(false, "stash@{0}", cx),
      "pop-latest": () => this.stashApply(true, "stash@{0}", cx),
      apply: () => this.openStashPicker("apply", cx),
      pop: () => this.openStashPicker("pop", cx),
      drop: () => this.openStashPicker("drop", cx),
      "drop-all": () => this.askDropAllStashes(cx),
      "drop-all-confirmed": () => this.stashDropAll(cx),
      view: () => this.openStashPicker("view", cx),
      "stash-view": () => this.viewStash(a.value, cx),
      "stash-pop": () => this.stashApply(true, a.value, cx),
      "stash-apply": () => this.stashApply(false, a.value, cx),
      "stash-drop": () => this.askDropStash(a.value, a.extra?.label ?? a.value),
      "commit-checkout": () => this.switchTo({ detach: true, ref: a.value, name: a.extra?.short ?? a.value }, cx),
      "commit-create-branch": () => this.openBranchInput(a.value, "", cx),
      "commit-cherry-pick": () => this.cherryPickCommit(a.value, a.extra?.short ?? a.value, cx),
      "commit-copy-hash": () => {
        cx.write_to_clipboard(a.value);
        notify({ title: "Copied", body: a.value, level: "info", timeout: 2000 });
      },
      "commit-file-diff": () => a.extra?.file && this.selectedCommit && this.pick(a.extra.file, "commit", cx),
      "commit-file-preview": () => this.openFile(a.value, cx),
      "commit-file-copy-rel": () => {
        cx.write_to_clipboard(a.value);
        notify({ title: "Copied", body: a.value, level: "info", timeout: 2000 });
      },
      pick: () => this.picked(a.value, a.extra, cx),
      input: () => this.inputDone(a.value, a.extra, cx),
      "drop-confirmed": () => this.stashDrop(a.paths, cx),
      "checkout-stash": () => this.checkoutDirty("checkout-stash", a.paths, cx),
      "checkout-migrate": () => this.checkoutDirty("checkout-migrate", a.paths, cx),
      "checkout-force": () => this.checkoutDirty("checkout-force", a.paths, cx),
      "stage-all": () => this.stageAllAnswered(false, cx),
      "stage-all-always": () => this.stageAllAnswered(true, cx),
      "abort-confirmed": () => this.abortInProgress(cx),
      "next-repo": () => this.nextRepoWithChanges(cx),
    };
    handlers[action.slice("git:".length)]?.();
  },
};
