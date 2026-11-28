// The agent menu's items (docs/REQUIREMENTS.md §4.2.7), built from plain facts. No Herdr calls here:
// main.js reads agents(), terminals() and panes() once per render and passes what it found, so this
// file runs under Node's test runner (tests/menu/). Each item names what it does by `act`; main.js
// turns that into the Herdr command. The groups are Focus | Rename pane | Pin, Send back | Copy | Close.
//
//   agentItems({ pane, parent, parentName, pinned, cwd, status })
//     pane        the agent's pane id, or null (a sub-agent without a pane)
//     parent      the parent agent's address, or null (a top-level agent)
//     parentName  the parent's name, shown in "Send back to <name>"
//     pinned      whether it is pinned (Pin or Unpin)
//     cwd         its working folder, or null
//     status      "working" | "blocked" | "idle" | "done" | null
// Returns entries: "-" (a separator) or { id, label, icon?, act, danger?, disabled?, reason?, ask? }.
// ask is true when closing needs the confirmation (the agent is working or blocked).

const BUSY = ["working", "blocked"];
// Pin and Unpin use the sidebar's own pin pictures, so the menu and the row's pin button show one shape
// for one meaning. The other icons are names in awsome-icons/ui (design/icons.json gives each its meaning).
const PIN = "mods/awsome-sidebar/icons/pin.svg";
const UNPIN = "mods/awsome-sidebar/icons/pin-off.svg";

export function agentItems({ pane = null, parent = null, parentName = "", pinned = false, cwd = null, status = null }) {
  const hasPane = Boolean(pane);
  const sub = Boolean(parent);
  const groups = [
    [
      { id: "focus", label: "Focus", icon: "crosshair-simple", act: "focus" },
      !hasPane && sub ? { id: "keep", label: "Open in its own tab", icon: "tabs", act: "keep" } : null,
    ],
    [
      { id: "rename", label: "Rename pane", icon: "pencil-simple", act: "rename", disabled: !hasPane, reason: "It has no pane to rename" },
    ],
    [
      { id: "pin", label: pinned ? "Unpin" : "Pin", icon: pinned ? UNPIN : PIN, act: "pin", pinned },
      hasPane && sub ? { id: "park", label: `Send back to ${parentName}`, icon: "arrow-u-up-left", act: "park" } : null,
    ],
    [
      cwd ? { id: "copy", label: "Copy working directory", icon: "copy", act: "copy" } : null,
    ],
    [
      { id: "close", label: "Close agent…", icon: "x", danger: true, act: "close", ask: BUSY.includes(status) },
    ],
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
