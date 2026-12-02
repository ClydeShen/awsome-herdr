import { window } from "herdr";

export const platformOf = (tree) => (tree.on ? "linux" : window()?.platform);
