import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme } from "herdr";
import { PANEL as P, PaneButton } from "./ui.js";
import { Menu, MenuOption, TextBox, SplitButton, SplitTrigger, TextButton } from "./ui-controls.js";
import { inProgressLabel } from "../git/conflict.js";
import { primaryAction, syncLabel, syncTooltip } from "../git/ops.js";

const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;

export const commitBoxMethods = {
  renderCommitBox() {
    const t = theme();
    const hint = this.commitBoxHint();
    return v_flex()
      .id("commit-box")
      .flex_none()
      .px(P.px)
      .pt(P.px)
      .pb(8)
      .gap(8)
      .when(Boolean(this.inProgress), (el) => el.child(this.renderInProgressBanner(t)))
      .when(!this.inProgress && Boolean(this.branchInfo?.detached), (el) => el.child(this.renderDetachedBanner(t)))
      .when(Boolean(this.note), (el) => el.child(this.renderNote(t)))
      .child(
        h_flex()
          .w_full()
          .items_start()
          .rounded(8)
          .border_1()
          .border_color(this.typing ? t.accent : t.border)
          .child(TextBox({ id: "commit-message", state: this.input, focused: this.typing, label: "Commit message", height: 94, embedded: true }))
          .child(div().flex_none().p(4).child(this.generateButton())),
      )
      .child(this.renderCommitButton())
      .when(Boolean(this.generateHint()), (el) => el.child(this.renderGenerateHint(t)))
      .when(Boolean(hint), (el) =>
        el.child(
          div()
            .text_size(P.secondary)
            .text_color(this.commitMode === "amend" ? t.working : t.muted)
            .whitespace_normal()
            .child(hint ?? ""),
        ),
      );
  },

  // In-progress merge / rebase / cherry-pick / revert banner (§4.12).
  renderInProgressBanner(t) {
    const count = this.conflictPaths?.length ?? 0;
    const unit = count === 1 ? "conflict" : "conflicts";
    const status = this.conflicts ? `${count} ${unit}` : "Ready to continue";
    return v_flex()
      .id("in-progress-banner")
      .w_full()
      .px(10)
      .py(8)
      .gap(6)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .child(
        h_flex()
          .w_full()
          .items_center()
          .justify_between()
          .gap(8)
          .child(div().text_size(P.text).font_medium().text_color(t.foreground).child(inProgressLabel(this.inProgress)))
          .child(
            div()
              .text_size(P.secondary)
              .text_color(this.conflicts ? t.ansi5 : t.done)
              .child(status),
          ),
      )
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(
            TextButton({
              id: "in-progress-continue",
              label: "Continue",
              disabled: this.conflicts || Boolean(this.busy),
              primary: !this.conflicts && !this.busy,
              tip: this.conflicts ? "Resolve and stage all conflicts first" : null,
              onClick: (cx) => this.continueInProgress(cx),
            }),
          )
          .child(
            TextButton({
              id: "in-progress-abort",
              label: "Abort…",
              disabled: Boolean(this.busy),
              onClick: (cx) => this.askAbortInProgress(cx),
            }),
          ),
      );
  },

  renderDetachedBanner(t) {
    const busy = Boolean(this.busy);
    return v_flex()
      .id("detached-banner")
      .w_full()
      .px(10)
      .py(8)
      .gap(6)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .child(div().text_size(P.text).font_medium().text_color(t.foreground).child("Detached HEAD"))
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(
            TextButton({
              id: "detached-create-branch",
              label: "Create branch…",
              primary: true,
              disabled: busy,
              onClick: (cx) => this.openBranchInput(null, "", cx),
            }),
          )
          .child(TextButton({ id: "detached-switch-branch", label: "Switch branch…", disabled: busy, onClick: (cx) => this.openCheckoutPicker(cx) })),
      );
  },

  // The error in place (§4.11 section 9): one-click recovery when known, and a ×.
  renderNote(t) {
    const recovery = this.noteRecovery();
    return h_flex()
      .gap(8)
      .items_start()
      .child(
        div()
          .flex_1()
          .min_w(0)
          .text_size(P.text)
          .text_color(t.ansi1)
          .whitespace_normal()
          .child(this.note ?? ""),
      )
      .when(Boolean(recovery), (el) => el.child(TextButton({ id: "note-recovery", label: recovery.label, onClick: (cx) => recovery.run(cx) })))
      .child(PaneButton({ id: "note-close", icon: "x", label: "Dismiss", onClick: (cx) => this.dismissNote(cx) }));
  },

  noteRecovery() {
    if (this.signIn || this.noteKind === "auth") return { label: "Run in terminal", run: () => this.runInTerminal() };
    if (this.noteKind === "rejected") return { label: "Pull", run: (cx) => this.pullNow(cx) };
    if (this.noteKind === "no-upstream") return { label: "Publish branch", run: (cx) => this.askPublish(cx) };
    if (this.noteKind === "dirty") return { label: "Stash…", run: (cx) => this.openStashInput({ untracked: true }, cx) };
    return null;
  },

  // Generating, a fallback's reason, or an instruction file that wasn't found (§4.11 section 7).
  renderGenerateHint(t) {
    const hint = this.generateHint();
    return h_flex()
      .gap(6)
      .items_center()
      .text_size(P.secondary)
      .text_color(hint.warn ? t.working : t.muted)
      .when(Boolean(hint.spin), (el) => el.child(svg("mods/awsome-changes/icons/spinner.svg").size(12).flex_none().spin(900)))
      .child(div().flex_1().min_w(0).whitespace_normal().child(hint.text));
  },

  commitBoxHint() {
    if (this.replaced !== null && this.replaced !== undefined) return "Ctrl+Z restores your previous message.";
    if (this.amendLoading) return "Loading the latest commit…";
    if (this.conflicts) return "Resolve conflicts and stage the files before committing.";
    if (this.commitMode === "amend") {
      return "Amend rewrites the latest commit. Unstaged changes stay untouched.";
    }
    return null;
  },

  commitButtonLabel() {
    if (this.operation === "commit") return "Committing…";
    if (this.operation === "amend") return "Amending…";
    return this.commitMode === "amend" ? "Amend" : "Commit";
  },

  // The main button changes with the state (§4.11 section 1, VS Code's action button): Commit, then
  // Publish branch, then Sync changes; an operation in progress shows its own label, turning.
  renderCommitButton() {
    const amend = this.commitMode === "amend";
    const running = this.runningLabel();
    if (running)
      return SplitButton({
        id: "commit",
        icon: UI("arrows-clockwise"),
        label: running,
        enabled: false,
        spinning: true,
        onClick: () => {},
        menu: this.renderCommitMenu(),
      });
    const b = this.branchInfo ?? {};
    const kind = primaryAction({
      canCommit: amend || this.stagedCount > 0 || this.smartCommit(),
      upstream: b.upstream,
      ahead: b.ahead ?? 0,
      behind: b.behind ?? 0,
      hasRemote: (this.remotes ?? []).length > 0,
    }).kind;
    if (kind === "publish")
      return SplitButton({
        id: "commit",
        icon: UI("cloud-arrow-up"),
        label: "Publish branch",
        enabled: !this.busy,
        tip: `Publish branch "${b.branch}"`,
        onClick: (cx) => this.askPublish(cx),
        menu: this.renderCommitMenu(),
      });
    if (kind === "sync")
      return SplitButton({
        id: "commit",
        icon: UI("arrows-down-up"),
        label: `Sync changes ${syncLabel(b.behind, b.ahead)}`,
        enabled: !this.busy,
        tip: syncTooltip(b),
        onClick: (cx) => this.askSync(cx),
        menu: this.renderCommitMenu(),
      });
    return SplitButton({
      id: "commit",
      icon: amend ? "pencil-simple" : "check",
      label: this.commitButtonLabel(),
      enabled: this.canCommit(),
      reason: this.commitBlocker(),
      onClick: (cx) => this.commitOrAsk(cx),
      menu: this.renderCommitMenu(),
    });
  },

  renderCommitMenu() {
    const amend = this.commitMode === "amend";
    const choose = (mode) => (cx) => this.setCommitMode(mode, cx);
    const options = [MenuOption({ id: "mode-commit", icon: "commit", label: "Commit", selected: !amend, onClick: choose("commit") })];
    if (this.hasHead) {
      options.push(MenuOption({ id: "mode-amend", icon: "amend", label: "Amend", selected: amend, onClick: choose("amend") }));
    }
    // Then the commit runs a push or a sync (VS Code's second group).
    if (!amend) {
      const then = (after) => (cx) => {
        this.commitMenuOpen = false;
        this.commitOrAsk(cx, after);
      };
      options.push(div().h(1).mx(7).my(4).bg(theme().border));
      options.push(MenuOption({ id: "commit-push", icon: UI("arrow-up"), label: "Commit & push", selected: false, onClick: then("push") }));
      options.push(MenuOption({ id: "commit-sync", icon: UI("arrows-down-up"), label: "Commit & sync", selected: false, onClick: then("sync") }));
    }
    return Menu({
      id: "commit-menu",
      open: this.commitMenuOpen,
      focus: this.commitMenuFocus,
      anchor: "bottom_right",
      onOpenChange: (open, cx) => {
        this.commitMenuOpen = open;
        cx.notify();
      },
      trigger: SplitTrigger({ id: "commit-options", label: "Commit options" }),
      children: options,
    });
  },
};
