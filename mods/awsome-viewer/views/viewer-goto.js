import { planGoto } from "../files/goto.js";

export const viewerGotoMethods = {
  gotoPlan(text) {
    return planGoto({
      entry: this.viewerEntry(),
      currentPath: this.file?.path,
      viewerPath: this.viewerFile,
      previewing: this.showsPreview(),
      hasCode: Boolean(this.code),
      text,
    });
  },

  gotoWaiting() {
    const { action } = this.gotoPlan(this.text);
    return action !== "idle" && action !== "wait";
  },

  gotoStep() {
    const plan = this.gotoPlan(this.text === undefined ? undefined : (this.code?.value() ?? this.text));
    if (plan.action === "idle" || plan.action === "wait") return;
    if (plan.action === "select" && plan.selection) this.code.set_selected_range(plan.selection);
    this.setViewer(this.viewerId, { gotoDone: plan.done });
  },
};
