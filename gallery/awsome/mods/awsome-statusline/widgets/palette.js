import { run, window } from "herdr";
import { keyFor } from "../key-caption.js";

export const paletteWidget = {
  id: "palette",
  name: "Command hint",
  read() {
    const key = keyFor("app.palette", window()?.platform === "macos", { section: "global" });
    return {
      text: key ? `${key}  commands` : "commands",
      tone: "dim",
      tip: "Open command palette",
      onClick: () => run("app.palette"),
    };
  },
};
