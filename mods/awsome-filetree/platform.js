// The platform a Files tree acts on: "linux" for a tree on a remote (WSL) side, else the window's platform.
import { window } from "herdr";

export const platformOf = (tree) => (tree.on ? "linux" : window()?.platform);
