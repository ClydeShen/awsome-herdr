import { posix } from "./posix.js";

export const macos = {
  ...posix,
  openInEditor: (editor, path) => ({ program: "open", args: ["-b", editor.bundle, path] }),

  detectEditors: (editors) => ({
    kind: "perEditor",
    probes: editors.map((e) => ({
      editor: e,
      program: "mdfind",
      args: [`kMDItemCFBundleIdentifier == '${String(e.bundle).replace(/'/g, "")}'`],
    })),
  }),
};
