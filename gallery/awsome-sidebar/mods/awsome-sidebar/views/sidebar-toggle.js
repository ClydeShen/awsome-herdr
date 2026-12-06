import { layout, layoutOptions, run, setShared, shared, window } from "herdr";
import { findLayoutNode as findNode } from "../layout.js";

const railWidth = () => (window()?.platform === "macos" ? 76 : 44);

export const narrow = () => (findNode(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

export function toggleSidebar() {
  const width = findNode(layout(), "sidebar")?.size?.px;
  const wasNarrow = narrow();
  if (!wasNarrow && shared("sidebar.width") !== width) setShared("sidebar.width", width);
  if (!wasNarrow && layoutOptions().sidebar_button === "hide") {
    run("layout.hide", { id: "sidebar" });
    return;
  }

  if (shared("sidebar.collapsed") !== !wasNarrow) setShared("sidebar.collapsed", !wasNarrow);
  run("layout.resize", {
    id: "sidebar",
    px: wasNarrow ? (shared("sidebar.width") ?? 268) : railWidth(),
  });
}
