import { props } from "herdr";
import { tidy } from "./menu.js";

const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;

export function statusEntries(view) {
  const p = props();
  return tidy([
    { title: p.title },
    ...p.choices.map((c) =>
      c === "-"
        ? "-"
        : {
            id: c.id,
            label: c.label,
            icon: c.checked ? UI("check") : undefined,
            run: () => view.request("awsome-statusline", { kind: "click", item: p.item, choice: c.id }),
          },
    ),
  ]);
}
