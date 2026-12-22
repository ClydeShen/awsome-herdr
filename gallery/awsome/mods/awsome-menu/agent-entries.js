const BUSY = new Set(["working", "blocked"]);

const PIN = "mods/awsome-sidebar/icons/pin.svg";
const UNPIN = "mods/awsome-sidebar/icons/pin-off.svg";

export function agentItems({ pane = null, parent = null, parentName = "", pinned = false, cwd = null, status = null }) {
  const hasPane = Boolean(pane);
  const sub = Boolean(parent);
  const groups = [
    [
      { id: "focus", label: "Focus", icon: "crosshair-simple", act: "focus" },
      !hasPane && sub ? { id: "split", label: "Open in split pane", icon: "columns", act: "split" } : null,
      !hasPane && sub ? { id: "keep", label: "Open in its own tab", icon: "tabs", act: "keep" } : null,
    ],
    [{ id: "rename", label: "Rename pane", icon: "pencil-simple", act: "rename", disabled: !hasPane, reason: "It has no pane to rename" }],
    [
      { id: "pin", label: pinned ? "Unpin" : "Pin", icon: pinned ? UNPIN : PIN, act: "pin", pinned },
      hasPane && sub ? { id: "park", label: `Send back to ${parentName}`, icon: "arrow-u-up-left", act: "park" } : null,
    ],
    [cwd ? { id: "copy", label: "Copy working directory", icon: "copy", act: "copy" } : null],
    [{ id: "close", label: "Close agent…", icon: "x", danger: true, act: "close", ask: BUSY.has(status) }],
  ];
  const out = [];
  for (const group of groups) {
    const items = group.filter(Boolean);
    if (!items.length) continue;
    if (out.length) out.push("-");
    out.push(...items);
  }
  return out;
}
