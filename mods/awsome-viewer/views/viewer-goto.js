import { gotoSelection } from "../files/goto.js";

export const viewerGotoMethods = {
  gotoWaiting() {
    const entry = this.viewerEntry();
    const g = entry?.goto;
    if (!g || g.n <= (entry.gotoDone ?? 0)) return false;
    if ((entry.file ?? this.viewerFile)?.path !== g.path) return true;
    if (this.file?.path !== g.path) return false;
    return this.showsPreview() || Boolean(this.code && this.text !== undefined);
  },

  gotoStep() {
    const entry = this.viewerEntry();
    const g = entry?.goto;
    if (!g || g.n <= (entry.gotoDone ?? 0)) return;
    const shown = (entry.file ?? this.viewerFile)?.path === g.path && this.file?.path === g.path;
    if (shown && g.line && !this.showsPreview() && this.code && this.text !== undefined) {
      const sel = gotoSelection(this.code.value(), g.line, g.range);
      if (sel) this.code.set_selected_range(sel);
    }
    this.setViewer(this.viewerId, { gotoDone: g.n });
  },
};
