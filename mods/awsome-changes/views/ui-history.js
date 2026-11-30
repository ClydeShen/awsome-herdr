// Commit graph lane and ref label components (docs/REQUIREMENTS.md §4.6a).
import { div, PathBuilder } from "gpui-kit";
import { theme } from "herdr";
import { PANEL as P, HISTORY as H, codeFont } from "./ui.js";

function refColors(kind, t, color) {
  if (kind === "current" || kind === "head") return { current: true, edge: t.accent, fg: t.accent_foreground };
  if (kind === "remote" || kind === "more") return { current: false, edge: t.border, fg: t.muted };
  if (kind === "tag") return { current: false, edge: t.ansi3, fg: t.ansi3 };
  return { current: false, edge: color, fg: t.foreground };
}

// One commit's lanes. row: { lane, segments } from layoutLanes; lanes: the column's lane count;
// color(lane): that lane's color; ring: a hollow ring (HEAD, a merge) instead of a dot.
export function LaneCell({ row, lanes, color, ring }) {
  const x = (lane) => H.lane * lane + H.lane / 2;
  const centre = P.list / 2;
  // A ring is hollow: a line stops at its edge rather than run through it.
  const gap = ring ? H.ring / 2 : 0;
  const y = (lane, v, towards) => {
    if (v !== 0.5 || lane !== row.lane) return v * P.list;
    return centre + (towards > 0.5 ? gap : -gap);
  };
  const paths = new Map();
  for (const [a, ya, b, yb, c] of row.segments) {
    const fill = color(c);
    const top = y(a, ya, yb);
    const bottom = y(b, yb, ya);
    let path = (paths.get(fill) ?? PathBuilder.stroke(H.line)).move_to(x(a), top);
    if (a === b) path = path.line_to(x(b), bottom);
    else {
      const mid = (top + bottom) / 2;
      path = path.cubic_bezier_to(x(b), bottom, x(a), mid, x(b), mid);
    }
    paths.set(fill, path);
  }
  const size = ring ? H.ring : H.dot;
  const own = color(row.lane);
  const dot = div()
    .absolute()
    .left(x(row.lane) - size / 2)
    .top(centre - size / 2)
    .size(size)
    .rounded(size / 2);
  return div()
    .relative()
    .flex_none()
    .w(Math.min(lanes, H.lanes) * H.lane)
    .h(P.list)
    .overflow_hidden()
    .children([...paths].map(([fill, path]) => window.paint_path(path.build(), fill).absolute().top(0).left(0).size_full()))
    .child(ring ? dot.border(H.ringStroke).border_color(own) : dot.bg(own));
}

// A branch or tag on a commit, in Herdr changes' count-chip shape. kind: current, head (a
// detached HEAD), branch, remote, tag, more (the "+3" of the ones left out); color: the
// commit's lane, which outlines a local branch. `full`: the whole name, as a commit's details
// show it (§4.5b B1), where the graph row shortens it.
export function RefLabel({ kind, name, color, full = false }) {
  const t = theme();
  const { current, edge, fg } = refColors(kind, t, color);
  return div()
    .px(H.labelPx)
    .py(1)
    .when(!full, (el) => el.max_w(H.labelMax).min_w(H.labelMin).flex_shrink_1().truncate())
    .when(full, (el) => el.flex_none())
    .rounded(H.labelRadius)
    .border_1()
    .border_color(edge)
    .when(current, (el) => el.bg(t.accent))
    .text_size(H.labelText)
    .font_family(codeFont())
    .text_color(fg)
    .child(name);
}
