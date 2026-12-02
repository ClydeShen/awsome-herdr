import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, window } from "herdr";
import { prPlaceKey, prAppearance } from "../git/pr-status.js";
import { checkoutFacts } from "../git/checkouts.js";
import { TEXT, Icon, Badge } from "./ui.js";

const USUAL_BRANCHES = new Set(["main", "master"]);

export const prMethods = {
  branchName(g, name, t) {
    const branch = g?.branch === "(detached)" ? "detached" : (g?.branch ?? "detached");
    const shown = g && !USUAL_BRANCHES.has(branch) && branch !== name;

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

  checkoutStatus(w, facts = checkoutFacts([w], panes())) {
    const { folder, branch: own } = facts.get(w.id);
    const branch = own ?? this.git[prPlaceKey(w.machine, folder)]?.branch;
    const status = this.prObserver.entries.get(prPlaceKey(w.machine, folder));
    return status?.branch === branch ? status : null;
  },

  checkoutPRs(w, facts) {
    return this.checkoutStatus(w, facts)?.prs ?? [];
  },

  isPRLinkClick(event) {
    return window()?.platform === "macos" ? Boolean(event.modifiers?.platform) : Boolean(event.modifiers?.control || event.modifiers?.platform);
  },

  prNumber(w, pr, status) {
    const url = pr.url || `https://github.com/${pr.repository}/pull/${pr.number}`;
    const shortcut = window()?.platform === "macos" ? "Cmd" : "Ctrl";
    return div()
      .id(`space-pr-link-${w.id}-${pr.repository}-${pr.number}`)
      .text_size(TEXT.caption)
      .cursor_pointer()
      .tooltip(`${pr.repository}#${pr.number} · ${status.label}\n${pr.title}\n${url}\n${shortcut}-click to open`)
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
