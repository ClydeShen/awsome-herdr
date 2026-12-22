import { machineWidget } from "./machine.js";
import { cwdWidget } from "./cwd.js";
import { branchWidget } from "./branch.js";
import { worktreesWidget } from "./worktrees.js";
import { scrollbackWidget } from "./scrollback.js";
import { sessionsWidget } from "./sessions.js";
import { usageWidget } from "./usage.js";
import { portsWidget } from "./ports.js";
import { zoomWidget } from "./zoom.js";
import { paletteWidget } from "./palette.js";

export const BUILTIN_WIDGETS = [
  machineWidget,
  cwdWidget,
  branchWidget,
  worktreesWidget,
  scrollbackWidget,
  sessionsWidget,
  usageWidget,
  portsWidget,
  zoomWidget,
  paletteWidget,
];
