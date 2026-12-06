import { exec, notify, window } from "herdr";
import { tidy } from "./menu.js";
import { inWsl } from "./host-os.js";
import { machineCommand, machineRows, parseMachine } from "./machine-info.js";

export async function lookUpMachine() {
  const { program, args } = machineCommand(window()?.platform, inWsl());
  const r = await exec(program, args, { timeout: 8000 });
  return parseMachine(r.stdout);
}

const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;

const copyEntry = (r) => ({
  id: r.id,
  label: r.label,
  icon: UI(r.icon),
  mono: r.mono,
  keys: r.caption,
  hoverKeys: "Copy",
  run: (cx) => {
    cx.write_to_clipboard(r.value);
    notify({ title: "Copied", body: r.value, level: "info", timeout: 2000 });
  },
});

const staticEntry = (r) => ({ static: true, label: r.label, icon: UI(r.icon), keys: r.caption, danger: r.danger });

const entryOf = (r) => {
  if (r === "-" || r.title) return r;
  return r.static ? staticEntry(r) : copyEntry(r);
};

export const machineEntries = (info, platform) => tidy(machineRows(info, platform).map(entryOf));
