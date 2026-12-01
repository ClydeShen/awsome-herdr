// What a toolbar button does: run a command, or show and hide a panel.
import { layout, run } from "herdr";
import { findLayoutNode, isButtonShown } from "./toolbar.js";

export { findLayoutNode as find };

export function isActive(action, root = layout()) {
  if (action?.type !== "panel") return false;
  const panel = findLayoutNode(root, action.container);
  const stack = findLayoutNode(root, action.stack);
  return Boolean(panel && !panel.hidden && stack?.active === action.target);
}

// The layout's buttons, skipping malformed ones and repeated IDs.
export function buttons(config, root = layout(), installed = null) {
  const own = Array.isArray(config.buttons) ? config.buttons : [];
  const ids = new Set();
  return own.filter((button) => {
    if (typeof button?.id !== "string" || !button.id || ids.has(button.id)) return false;
    ids.add(button.id);
    return isButtonShown(button, root, installed);
  });
}

function togglePanel(action) {
  const root = layout();
  const panel = findLayoutNode(root, action.container);
  const stack = findLayoutNode(root, action.stack);
  if (!panel || !stack?.children?.some((child) => child.id === action.target)) throw Error("Panel action references a missing container, stack, or child");
  if (isActive(action, root)) return run("layout.hide", { id: action.container });
  run("layout.select", { stack: action.stack, child: action.target });
  return run("layout.show", { id: action.container });
}

export function execute(action) {
  if (action?.type === "panel") return togglePanel(action);
  if (action?.type === "command") {
    if (typeof action.name !== "string" || !action.name) throw Error("Command name is required");
    return run(action.name, action.args ?? {});
  }
  throw Error(`Unknown Awsome Tabs action type: ${action?.type}`);
}
