// A space's branch and pull-request line: the checkout's status, the PR badge and its link, and the branch name.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, window } from "herdr";
import { prPlaceKey, prAppearance } from "../git/pr-status.js";
import { checkoutFacts } from "../git/checkouts.js";
import { TEXT, Icon, Badge } from "./ui.js";

const USUAL_BRANCHES = new Set(["main", "master"]);

export const prMethods = {
  // ── Branch and PR descriptions ───────────────────────────────────────────

  // The right end of a name row: the branch unless it's the usual one or repeats the
  // name, and on the selected space how far it is from its remote.
  // The branch, quietly beside the name. main, master and the space's own name go without saying.
  branchName(g, name, t) {
    const branch = g?.branch === "(detached)" ? "detached" : (g?.branch ?? "detached");
    const shown = g && !USUAL_BRANCHES.has(branch) && branch !== name;
    // The name keeps its room; the branch takes what is left, at the right, and gives way first.
    // Its tooltip only when it's cut off: the row less the insets, icon, gaps and the name (L20).
    const room = (this.width ?? 260) - 32 - 16 - 16 - Math.min(150, String(name ?? "").length * 7.8);
    return div()
      .flex_1()
      .min_w(0)
      .truncate()
      .text_right()
      .text_size(11)
      .font_family("JetBrains Mono")
      .text_color(t.muted)
      .when(shown, (el) => el.when(branch.length * 6.6 > room, (el) => el.tooltip(branch)).child(branch));
  },

  // At the right: the checkout's pull request, and ahead/behind on the selected space.
  gitTail(g, active, t, w, facts) {
    const pr = w ? this.prBadge(w, t, false, facts) : null;
    return h_flex()
      .flex_none()
      .gap(4)
      .items_center()
      .text_size(11)
      .text_color(t.muted)
      .when(Boolean(pr), (el) => el.child(pr))
      .when(active && g?.ahead > 0, (el) => el.child(Badge(`\u2191${g.ahead}`)))
      .when(active && g?.behind > 0, (el) => el.child(Badge(`\u2193${g.behind}`)));
  },

  // The branch and PR must describe the same checkout: the space's first
  // terminal, matching Herdr's space naming and worktree grouping semantics.
  // `facts` is a render pass's checkoutFacts; a caller outside render reads its own.
  checkoutStatus(w, facts = checkoutFacts([w], panes())) {
    const { folder, branch: own } = facts.get(w.id);
    const branch = own ?? this.git[prPlaceKey(w.machine, folder)]?.branch;
    const status = this.prObserver.entries.get(prPlaceKey(w.machine, folder));
    return status?.branch === branch ? status : null;
  },

  checkoutPRs(w, facts) {
    return this.checkoutStatus(w, facts)?.prs ?? [];
  },

  // Keep ordinary clicks available to the enclosing space row. Modified link
  // presses must stop both mouse events: the row selects on mouse-up, not click.
  isPRLinkClick(event) {
    return window()?.platform === "macos"
      ? Boolean(event.modifiers?.platform)
      : Boolean(event.modifiers?.control || event.modifiers?.platform);
  },

  prNumber(w, pr, status) {
    const url = pr.url || `https://github.com/${pr.repository}/pull/${pr.number}`;
    const shortcut = window()?.platform === "macos" ? "Cmd" : "Ctrl";
    return div()
      .id(`space-pr-link-${w.id}-${pr.repository}-${pr.number}`)
      .text_size(TEXT.caption)
      .cursor_pointer()
      .tooltip(
        `${pr.repository}#${pr.number} · ${status.label}\n${pr.title}\n${url}\n${shortcut}-click to open`,
      )
      .on_mouse_down("left", (event, cx) => {
        if (!this.isPRLinkClick(event)) return;
        cx.stop_propagation();
        this.pressed = null;
        this.drag = null;
      })
      .on_mouse_up("left", (event, cx) => {
        if (this.isPRLinkClick(event)) cx.stop_propagation();
      })
      .on_click((event, cx) => {
        if (!this.isPRLinkClick(event)) return;
        cx.stop_propagation();
        cx.open_url(url);
      })
      .child(status.ready ? `#${pr.number} ✓` : `#${pr.number}`);
  },

  prBadge(w, t, compact = false, facts) {
    const prs = this.checkoutPRs(w, facts);
    if (!prs.length) return null;
    const badge = h_flex().gap(5).flex_none().items_center();
    // Keep the sidebar width bounded when a branch targets several base repos.
    for (const pr of prs.slice(0, 1)) {
      const status = prAppearance(pr, t);
      badge.child(
        h_flex()
          .id(`space-pr-${w.id}-${pr.repository}-${pr.number}`)
          .gap(3)
          .items_center()
          .text_color(status.color)
          .tooltip(`${pr.repository}#${pr.number} · ${status.label}\n${pr.title}`)
          .child(Icon(`${status.icon}`).size(13).flex_none())
          .when(!compact, (el) => el.child(this.prNumber(w, pr, status))),
      );
    }
    if (!compact && prs.length > 1)
      badge.child(
        div()
          .text_size(TEXT.caption)
          .text_color(t.dim)
          .tooltip(
            prs
              .slice(1)
              .map((pr) => `${pr.repository}#${pr.number} · ${pr.title}`)
              .join("\n"),
          )
          .child(`+${prs.length - 1}`),
      );
    return badge;
  },

  // Under the row only when the PR lookup failed; the PR itself sits at the row's right.
  prLine(w, t, tree, facts) {
    const status = this.checkoutStatus(w, facts);
    return h_flex()
      .id(`space-pr-line-${w.id}`)
      .h(20)
      .pl(tree ? 44 : 27)
      .items_center()
      .tooltip(`PR refresh failed: ${status.error}`)
      .child(
        div()
          .text_size(TEXT.caption)
          .text_color(t.dim)
          .child(status.prs.length ? "PR may be stale" : "PR unavailable"),
      );
  },
};
