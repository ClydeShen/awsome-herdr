import { appHome, checking, exec, layout, notify, readTextFile, run, shared, window } from "herdr";
import { cwdMenuChoices } from "../focus.js";

const ICON = (name) => `mods/awsome-statusline/icons/${name}.svg`;
const EDITORS_KEY = "awsome-viewer.editors";

function revealMod(mod) {
  const path = [];
  const walk = (node) => {
    if (!node) return false;
    path.push(node);
    if (node.content?.mod === mod) return true;
    for (const child of node.children ?? []) {
      if (walk(child)) return true;
    }
    path.pop();
    return false;
  };
  if (!walk(layout())) return;
  path.forEach((node, index) => {
    if (node.type === "stack" && path[index + 1]?.id) run("layout.select", { stack: node.id, child: path[index + 1].id });
    if (index > 0 && node.id && node.hidden) run("layout.show", { id: node.id });
  });
}

function revealInOs(cwd, platform) {
  if (platform === "macos") return exec("open", [cwd], {});
  if (platform === "windows") return exec("explorer.exe", [cwd], {});
  return exec("xdg-open", [cwd], {});
}

function openInEditor(editor, cwd, platform) {
  if (platform === "macos" && editor.bundle) return exec("open", ["-b", editor.bundle, cwd], {});
  return exec(editor.exe, [cwd], {});
}

export const cwdWidget = {
  id: "cwd",
  name: "Folder",
  init(state, cx) {
    state.hasFiles = false;
    state.last = null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      state.hasFiles = Boolean(await readTextFile(`${appHome()}/mods/awsome-filetree/mod.json`).catch(() => null));
      cx.notify();
    });
  },
  read({ focus, state }) {
    if (!focus.cwd || !focus.folder) return null;
    const platform = window()?.platform ?? "linux";
    const editors = focus.machine ? [] : (shared(EDITORS_KEY) ?? []);
    state.last = { cwd: focus.cwd, machine: focus.machine, editors, platform };
    const tip = focus.machine ? `${focus.machine} · ${focus.cwd}` : focus.cwd;
    return {
      icon: ICON("folder"),
      text: focus.folder,
      tip,
      choices: cwdMenuChoices({
        cwd: focus.cwd,
        machine: focus.machine,
        hasFiles: state.hasFiles,
        editors,
        platform,
      }),
    };
  },
  onChoice(choice, state, cx) {
    const cur = state.last;
    if (!cur?.cwd) return;
    if (choice === "copy") {
      cx.write_to_clipboard(cur.cwd);
      notify({ title: "Copied path", body: cur.cwd, timeout: 1500 });
      return;
    }
    if (choice === "files") {
      revealMod("awsome-filetree");
      return;
    }
    if (choice === "terminal") {
      run("terminal.open", { folder: cur.cwd, place: "down" });
      return;
    }
    if (choice === "reveal" && !cur.machine) {
      revealInOs(cur.cwd, cur.platform).catch((e) =>
        notify({ title: "Could not reveal folder", body: String(e?.message ?? e), level: "warning", timeout: 4000 }),
      );
      return;
    }
    if (choice.startsWith("editor:") && !cur.machine) {
      const targetId = choice.slice("editor:".length);
      const editor = cur.editors.find((e) => (e.bundle ?? e.exe) === targetId);
      if (!editor) return;
      openInEditor(editor, cur.cwd, cur.platform).catch((e) =>
        notify({ title: `Could not open in ${editor.name}`, body: String(e?.message ?? e), level: "warning", timeout: 4000 }),
      );
    }
  },
};
