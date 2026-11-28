// A line request ("preview" or "show", with a line and a range) moves the caret of the file it names,
// once. The entry (the slot or the tab) keeps the request as `goto: { n, path, line, range }`, and the
// copy records the n it applied as `gotoDone`, so a request is applied once, also after a restart.
import { gotoSelection } from "../files/goto.js";

export const viewerGotoMethods = {
  // Whether a request is still to be applied now. A request for a file the copy no longer shows is
  // dropped (gotoStep). Otherwise it waits until the file's text is in the editor, or Markdown is
  // rendered (no caret there; the line is ignored).
  gotoWaiting() {
    const entry = this.viewerEntry();
    const g = entry?.goto;
    if (!g || g.n <= (entry.gotoDone ?? 0)) return false;
    if ((entry.file ?? this.viewerFile)?.path !== g.path) return true;
    if (this.file?.path !== g.path) return false;
    return this.showsPreview() || Boolean(this.code && this.text !== undefined);
  },

  // Runs as a task (never in render). Moves the caret when the request is for the shown file, then
  // records it as done. A line-less request only records it.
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
