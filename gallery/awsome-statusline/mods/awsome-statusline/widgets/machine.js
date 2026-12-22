const ICON = (name) => `mods/awsome-statusline/icons/${name}.svg`;
const FULL_ROW = { label: "x".repeat(40) };
const FULL_TITLE = { title: "x".repeat(40) };
const MACHINE_ENTRIES = [FULL_TITLE, FULL_ROW, FULL_ROW, FULL_ROW, FULL_ROW, "-", FULL_ROW, FULL_ROW];

export const machineWidget = {
  id: "machine",
  name: "Machine",
  read({ space, host }) {
    const machine = space?.machine ?? null;
    const tip = space?.folder ? `${machine ?? "This computer"} · ${space.folder}` : (machine ?? "This computer");
    return {
      icon: ICON(machine ? "server" : "monitor"),
      text: machine ?? "This computer",
      tip: `${tip}, Connect a phone…`,
      onClick: () => host.openAboveBar(MACHINE_ENTRIES, { scope: "machine" }),
    };
  },
};
