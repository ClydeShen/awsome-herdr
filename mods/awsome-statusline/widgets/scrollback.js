import { run } from "herdr";

const ICON = "mods/awsome-statusline/icons/arrow-down.svg";

export function formatScrollbackChip(pane) {
  if (!pane?.terminal) return null;
  if ((pane.scroll?.from_bottom ?? 0) <= 0) return null;
  return {
    icon: ICON,
    text: "Bottom",
    active: true,
    pin: true,
    tone: "accent",
    tip: "Scrolled up · Jump to bottom",
  };
}

export const scrollbackWidget = {
  id: "scrollback",
  name: "Scroll to bottom",

  read({ focus }) {
    const chip = formatScrollbackChip(focus.pane);
    if (!chip) return null;
    const terminal = focus.pane.terminal;
    return {
      ...chip,
      onClick: () => run("terminal.scroll", { to: "bottom", terminal }),
    };
  },
};
