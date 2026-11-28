import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { theme } from "herdr";
import { PANEL as P, Menu, MenuOption, TextBox, SplitButton, SplitTrigger } from "./ui.js";

export const commitBoxMethods = {
  renderCommitBox() {
    const t = theme();
    const hint = this.commitBoxHint();
    return v_flex()
      .id("commit-box")
      .flex_none()
      .px(P.px)
      .pt(2)
      .pb(8)
      .gap(8)
      .when(Boolean(this.note), (el) =>
        el.child(
          div()
            .text_size(P.text)
            .text_color(t.ansi1)
            .whitespace_normal()
            .child(this.note ?? ""),
        ),
      )
      .child(TextBox({ id: "commit-message", state: this.input, focused: this.typing, label: "Commit message" }))
      .child(this.renderCommitButton())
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

  commitBoxHint() {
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

  renderCommitButton() {
    const amend = this.commitMode === "amend";
    return SplitButton({
      id: "commit",
      icon: amend ? "pencil-simple" : "check",
      label: this.commitButtonLabel(),
      enabled: this.canCommit(),
      reason: this.commitBlocker(),
      onClick: (cx) => this.commit(cx),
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
