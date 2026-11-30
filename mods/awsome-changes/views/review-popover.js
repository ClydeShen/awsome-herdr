// Finish review popover and comment-sending methods for Awsome Changes (docs/REQUIREMENTS.md §4.10).
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex, Popover, TextareaState } from "gpui-base";
import { agents, hc, notify, shared, setShared, theme } from "herdr";
import { formatReview, isLongReview, sendState, summaryText } from "../review.js";
import { commentsForRepo, parseSavedComments, parseSendResult, pickReviewAgent, removeComments, sentToastTitle } from "../review-store.js";
import { TEXT, SIZE, codeFont, UiIcon } from "./ui.js";
import { TextBox } from "./ui-controls.js";

function agentLabel(agent) {
  return agent ? agent.pane_name || agent.program?.name || agent.title || "Agent" : null;
}

function agentStatusColor(t, status) {
  if (status === "working") return t.working;
  if (status === "blocked") return t.blocked;
  if (status === "done") return t.done;
  return t.dim;
}

function agentIcon(program, size, color) {
  if (!program?.icon) return UiIcon("terminal", size).text_color(color);
  if (program.tint) return svg(program.icon).size(size).flex_none().text_color(color);
  return image(program.icon).size(size).flex_none();
}

function submitLabel(sending, anyway) {
  if (sending) return "Sending…";
  return anyway ? "Submit anyway" : "Submit review";
}

export const reviewPopoverMethods = {
  initReviewPopover(cx) {
    this.reviewPopoverOpen = false;
    this.reviewPopoverFocus = cx.focus_handle();
    this.reviewAgentPickerOpen = false;
    this.reviewAgentAddress = null;
    this.reviewSummaryText = "";
    this.reviewSummaryFocused = false;
    this.reviewSummaryInput = null;
    this.reviewSending = false;
    this.reviewSendError = null;
  },

  hydrateComments() {
    if (shared("awsome-changes.comments") !== undefined) return;
    const saved = parseSavedComments(localStorage.getItem("review-comments"));
    if (saved.length > 0) setShared("awsome-changes.comments", saved);
  },

  allComments() {
    return shared("awsome-changes.comments") ?? [];
  },

  saveComments(next) {
    localStorage.setItem("review-comments", JSON.stringify(next));
    setShared("awsome-changes.comments", next);
  },

  ensureSummaryInput() {
    if (this.reviewSummaryInput) return this.reviewSummaryInput;
    const input = TextareaState.new({ placeholder: "Leave a summary (optional)", rows: 2, value: this.reviewSummaryText });
    this.reviewSummaryInput = input;
    input.on("change", (_e, cx) => {
      this.reviewSummaryText = this.reviewSummaryInput.value();
      cx.notify();
    });
    input.on("focus", (_e, cx) => {
      this.reviewSummaryFocused = true;
      cx.notify();
    });
    input.on("blur", (_e, cx) => {
      this.reviewSummaryFocused = false;
      cx.notify();
    });
    return input;
  },

  reviewAgent(spaceId) {
    return pickReviewAgent(agents(), spaceId, this.reviewAgentAddress);
  },

  finishReviewSend(agent, name, comments, cx, onSuccess) {
    const cur = agents().find((a) => a.address === agent.address);
    if (cur && cur.status !== "working") hc(["keys", agent.address, "enter"]);
    const sentIds = comments.map((c) => c.id);
    this.saveComments(removeComments(this.allComments(), sentIds));
    this.reviewSending = false;
    this.reviewSendError = null;
    onSuccess?.(cx);
    notify({ title: sentToastTitle(comments.length, name), level: "success", timeout: 3000 });
    cx.notify();
  },

  sendReviewComments(comments, note, spaceId, cx, onSuccess) {
    const agent = this.reviewAgent(spaceId);
    const name = agentLabel(agent);
    const st = sendState(agent?.status ?? null, name);
    if (!st.can || this.reviewSending || !comments.length) return;
    this.reviewSending = true;
    this.reviewSendError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const result = await hc(["send", "--json", agent.address, formatReview(comments, note)]);
      const parsed = parseSendResult(result);
      if (!parsed.started) {
        this.reviewSending = false;
        this.reviewSendError = parsed.error;
        cx.notify();
        return;
      }
      cx.timer.after(1500, (cx) => this.finishReviewSend(agent, name, comments, cx, onSuccess));
    });
  },

  submitReview(comments, spaceId, cx) {
    this.sendReviewComments(comments, this.reviewSummaryText, spaceId, cx, () => {
      this.reviewPopoverOpen = false;
      this.reviewAgentPickerOpen = false;
      this.reviewSummaryText = "";
      this.reviewSummaryInput?.set_value("");
    });
  },

  renderFinishReview(spaceId, root, on, idPrefix) {
    const repoComments = commentsForRepo(this.allComments(), root, on);
    if (!repoComments.length) return null;
    const t = theme();
    const trigger = h_flex()
      .id(`${idPrefix}-finish-review-trigger`)
      .h(22)
      .flex_none()
      .px(8)
      .gap(6)
      .items_center()
      .rounded(6)
      .bg(t.raised)
      .border_1()
      .border_color(t.input)
      .text_size(TEXT.small)
      .text_color(t.foreground)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .child("Finish review")
      .child(
        div()
          .px(5)
          .rounded(4)
          .border_1()
          .border_color(t.border)
          .text_size(TEXT.badge)
          .font_family(codeFont())
          .text_color(t.muted)
          .child(String(repoComments.length)),
      );
    return Popover.new(`${idPrefix}-finish-review`)
      .open(this.reviewPopoverOpen)
      .anchor("bottom_right")
      .track_focus(this.reviewPopoverFocus)
      .on_open_change((open, cx) => {
        if (open) {
          this.ensureSummaryInput();
          this.reviewAgentPickerOpen = false;
          this.reviewSendError = null;
          this.reviewPopoverFocus.focus();
          this.reviewPopoverOpen = true;
        } else {
          this.reviewPopoverOpen = false;
          this.reviewAgentPickerOpen = false;
        }
        cx.notify();
      })
      .trigger(trigger)
      .when(this.reviewPopoverOpen, (el) => el.content(this.renderFinishReviewBody(repoComments, spaceId, idPrefix)));
  },

  renderReviewAgentRow(t, agent, name, idPrefix) {
    return h_flex()
      .gap(8)
      .items_center()
      .child(div().flex_none().text_size(12).text_color(t.muted).child("To"))
      .child(
        h_flex()
          .id(`${idPrefix}-review-agent`)
          .flex_1()
          .min_w(0)
          .h(28)
          .px(8)
          .gap(6)
          .items_center()
          .rounded(6)
          .bg(t.raised)
          .border_1()
          .border_color(t.input)
          .text_size(12)
          .text_color(name ? t.foreground : t.muted)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.reviewAgentPickerOpen = !this.reviewAgentPickerOpen;
            cx.notify();
          })
          .child(agentIcon(agent?.program, 16, t.muted))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .child(name ?? "No agent"),
          )
          .child(
            div()
              .size(8)
              .flex_none()
              .rounded_full()
              .bg(agentStatusColor(t, agent?.status ?? null)),
          )
          .child(UiIcon("caret-down", 12).text_color(t.muted)),
      );
  },

  renderReviewAgentPicker(t, selectedAgent, spaceId, idPrefix) {
    const spaceAgents = agents().filter((a) => a.space === spaceId);
    if (!spaceAgents.length) {
      return div().px(8).py(6).rounded(6).bg(t.raised).border_1().border_color(t.border).text_size(12).text_color(t.muted).child("No agent in this space");
    }
    return v_flex()
      .p(4)
      .gap(2)
      .rounded(6)
      .bg(t.raised)
      .border_1()
      .border_color(t.border)
      .max_h(160)
      .overflow_y_scroll()
      .children(
        spaceAgents.map((a, i) => {
          const selected = selectedAgent?.address === a.address;
          return h_flex()
            .id(`${idPrefix}-review-agent-${i}`)
            .h(28)
            .flex_none()
            .px(8)
            .gap(6)
            .items_center()
            .rounded(6)
            .cursor_pointer()
            .text_size(12)
            .text_color(t.foreground)
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              this.reviewAgentAddress = a.address;
              this.reviewAgentPickerOpen = false;
              cx.notify();
            })
            .child(agentIcon(a.program, 16, t.muted))
            .child(div().flex_1().min_w(0).truncate().child(agentLabel(a)))
            .child(div().size(8).flex_none().rounded_full().bg(agentStatusColor(t, a.status)))
            .when(selected, (el) => el.child(UiIcon("check", 12).text_color(t.foreground)));
        }),
      );
  },

  renderReviewButtons(t, repoComments, spaceId, idPrefix, canSubmit, anyway) {
    return h_flex()
      .gap(8)
      .justify_end()
      .child(
        h_flex()
          .id(`${idPrefix}-review-cancel`)
          .h(SIZE.button)
          .px(12)
          .items_center()
          .rounded(8)
          .bg(t.raised)
          .border_1()
          .border_color(t.input)
          .text_size(TEXT.small)
          .text_color(t.foreground)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.reviewPopoverOpen = false;
            this.reviewAgentPickerOpen = false;
            cx.notify();
          })
          .child("Cancel"),
      )
      .child(
        h_flex()
          .id(`${idPrefix}-review-submit`)
          .h(SIZE.button)
          .px(12)
          .items_center()
          .rounded(8)
          .bg(t.raised)
          .border_1()
          .border_color(t.input)
          .text_size(TEXT.small)
          .text_color(canSubmit ? t.foreground : t.dim)
          .disabled(!canSubmit)
          .when(canSubmit, (el) =>
            el
              .cursor_pointer()
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                this.submitReview(repoComments, spaceId, cx);
              }),
          )
          .child(submitLabel(this.reviewSending, anyway)),
      );
  },

  renderFinishReviewBody(repoComments, spaceId, idPrefix) {
    const t = theme();
    const agent = this.reviewAgent(spaceId);
    const name = agentLabel(agent);
    const st = sendState(agent?.status ?? null, name);
    const canSubmit = st.can && !this.reviewSending;
    const longReview = isLongReview(formatReview(repoComments, this.reviewSummaryText));
    const noteText = this.reviewSendError ?? st.message;
    return v_flex()
      .id(`${idPrefix}-finish-review-body`)
      .w(360)
      .p(12)
      .gap(10)
      .rounded(8)
      .bg(t.popover)
      .border_1()
      .border_color(t.border)
      .text_color(t.foreground)
      .track_focus(this.reviewPopoverFocus)
      .on_key_down((event, cx) => {
        if (event.key === "escape") {
          cx.stop_propagation();
          this.reviewPopoverOpen = false;
          this.reviewAgentPickerOpen = false;
          cx.notify();
          return;
        }
        const mod = event.modifiers.control || event.modifiers.platform;
        if (event.key === "enter" && (!this.reviewSummaryFocused || mod) && canSubmit) {
          cx.stop_propagation();
          this.submitReview(repoComments, spaceId, cx);
        }
      })
      .child(
        v_flex()
          .gap(2)
          .child(div().text_size(13).font_semibold().child("Finish review"))
          .child(div().text_size(12).text_color(t.muted).child(summaryText(repoComments))),
      )
      .child(this.renderReviewAgentRow(t, agent, name, idPrefix))
      .when(this.reviewAgentPickerOpen, (el) => el.child(this.renderReviewAgentPicker(t, agent, spaceId, idPrefix)))
      .child(
        TextBox({
          id: `${idPrefix}-review-summary`,
          state: this.ensureSummaryInput(),
          focused: this.reviewSummaryFocused,
          label: "Review summary",
          height: 52,
        }),
      )
      .when(longReview, (el) => el.child(div().text_size(11).text_color(t.working).whitespace_normal().child("Long review; may paste slowly.")))
      .when(Boolean(noteText), (el) =>
        el.child(
          div()
            .text_size(11)
            .text_color(this.reviewSendError || st.tone === "blocked" ? t.blocked : t.dim)
            .whitespace_normal()
            .child(noteText),
        ),
      )
      .child(this.renderReviewButtons(t, repoComments, spaceId, idPrefix, canSubmit, st.anyway));
  },
};
