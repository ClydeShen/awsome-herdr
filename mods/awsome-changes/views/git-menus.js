// The More actions menu (docs/REQUIREMENTS.md §4.11 section 2), the confirmations of the Git
// operations, and where a choice made in a popup or dialog copy runs: the sidebar copy, which
// holds the repository (as the row menu does, row-actions.js).
import { div } from "gpui-kit";
import { setShared, openOverlay, closeOverlay, props } from "herdr";
import { menuView, menuFrame, menuNav } from "../menu.js";
import { confirmView, confirmHeight, confirmKey, CONFIRM } from "../confirm.js"; // shared awsome-* confirmation (identical copies in each mod)
import { codeFont } from "./ui.js";

const BUSY = "Another Git operation is running";
const NO_REMOTES = "This repository has no remotes";
const NO_UPSTREAM = "Publish the branch first";
const NO_STASHES = "There are no stashes";

// The menu's entries from a snapshot of the panel (taken when it opens). act(id) hands the choice back.
// s: { busy, remotes, upstream, hasHead, changes, stashes }
export function moreEntries(s, act) {
  const item = (id, label, reason = null) => ({ id, label, disabled: Boolean(reason), reason, run: () => act(id) });
  const busy = s.busy ? BUSY : null;
  const remote = busy ?? (s.remotes ? null : NO_REMOTES);
  const upstream = remote ?? (s.upstream ? null : NO_UPSTREAM);
  const stash = busy ?? (s.stashes ? null : NO_STASHES);
  return [
    item("pull", "Pull", upstream),
    item("push", "Push", remote),
    item("checkout", "Checkout to…", busy),
    item("fetch", "Fetch", remote),
    "-",
    {
      id: "commit",
      label: "Commit",
      submenu: [
        item("commit", "Commit", busy),
        item("amend", "Commit (amend)", busy ?? (s.hasHead ? null : "There is no commit to amend")),
        item("undo", "Undo last commit", busy ?? (s.hasHead ? null : "There is no commit to undo")),
      ],
    },
    {
      id: "pullpush",
      label: "Pull, push",
      submenu: [item("sync", "Sync", upstream), "-", item("pull", "Pull", upstream), "-", item("push", "Push", remote), "-", item("fetch", "Fetch", remote)],
    },
    {
      id: "branch",
      label: "Branch",
      submenu: [
        item("create-branch", "Create branch…", busy),
        item("create-branch-from", "Create branch from…", busy),
        "-",
        item("publish", "Publish branch…", remote ?? (s.upstream ? "The branch is already published" : null)),
      ],
    },
    {
      id: "stash",
      label: "Stash",
      submenu: [
        item("stash", "Stash", busy ?? (s.changes ? null : "There are no changes to stash")),
        item("stash-untracked", "Stash (include untracked)", busy ?? (s.changes ? null : "There are no changes to stash")),
        "-",
        item("apply-latest", "Apply latest stash", stash),
        item("apply", "Apply stash…", stash),
        "-",
        item("pop-latest", "Pop latest stash", stash),
        item("pop", "Pop stash…", stash),
        "-",
        item("drop", "Drop stash…", stash),
        "-",
        item("view", "View stash…", s.stashes ? null : NO_STASHES),
      ],
    },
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
        stashes: stashes.code === 0 ? stashes.stdout.split("\n").filter(Boolean).length : 0,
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
      push: () => this.pushNow(cx),
      fetch: () => this.fetchNow(cx),
      sync: () => this.askSync(cx),
      publish: () => this.askPublish(cx),
      commit: () => this.setCommitMode("commit", cx),
      amend: () => this.setCommitMode("amend", cx),
      undo: () => this.askUndo(cx),
      "undo-confirmed": () => this.undoLastCommit(cx),
      checkout: () => this.openCheckoutPicker(cx),
      "create-branch": () => this.openBranchInput(null, "", cx),
      "create-branch-from": () => this.openRefPicker(cx),
      stash: () => this.openStashInput(false, cx),
      "stash-untracked": () => this.openStashInput(true, cx),
      "apply-latest": () => this.stashApply(false, "stash@{0}", cx),
      "pop-latest": () => this.stashApply(true, "stash@{0}", cx),
      apply: () => this.openStashPicker("apply", cx),
      pop: () => this.openStashPicker("pop", cx),
      drop: () => this.openStashPicker("drop", cx),
      view: () => this.openStashPicker("view", cx),
      pick: () => this.picked(a.value, a.extra, cx),
      input: () => this.inputDone(a.value, a.extra, cx),
      "drop-confirmed": () => this.stashDrop(a.paths, cx),
      "checkout-stash": () => this.checkoutDirty("checkout-stash", a.paths, cx),
      "checkout-migrate": () => this.checkoutDirty("checkout-migrate", a.paths, cx),
      "checkout-force": () => this.checkoutDirty("checkout-force", a.paths, cx),
      "stage-all": () => this.stageAllAnswered(false, cx),
      "stage-all-always": () => this.stageAllAnswered(true, cx),
      "abort-confirmed": () => this.abortInProgress(cx),
    };
    handlers[action.slice("git:".length)]?.();
  },
};
