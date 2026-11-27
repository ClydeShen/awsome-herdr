// The world outside Herdr: code editors, opened on this computer only: a path on another machine
// means nothing to an app here.
import { exec, notify, setShared, shared, window } from "herdr";
import { EDITORS } from "../files/model.js";
import { pickDetectEditors, pickOpenInEditor } from "../files/shell.js";

const FOUND = "awsome-viewer.editors";

export const foundEditors = () => shared(FOUND) ?? [];

// macOS entries are known by app ID, Windows and Linux ones by their program's path.
export const editorId = (e) => e.bundle ?? e.exe;

export const outsideMethods = {
  // macOS: one lookup per app ID, done once: Spotlight knows apps wherever they're
  // installed. Windows: one PowerShell process probes App Paths, PATH, and well-known
  // dirs for every candidate; first hit wins. Linux: one sh process looks each editor's
  // commands up on PATH. They store { name, bundle } or { name, exe } entries in shared
  // state.
  findEditors(cx, extra = []) {
    const pick = pickDetectEditors(EDITORS, extra, window()?.platform);
    cx.spawn(async (cx) => {
      const found = [];
      if (pick.kind === "single") {
        const r = await exec(pick.program, pick.args, {}).catch(() => null);
        const fields = r?.code === 0 ? r.stdout.split("\0") : [];
        for (let i = 0; i + 1 < fields.length; i += 2) found.push({ name: fields[i], exe: fields[i + 1] });
      } else {
        for (const probe of pick.probes) {
          const r = await exec(probe.program, probe.args, {}).catch(() => null);
          if (r?.code === 0 && r.stdout.trim()) found.push(probe.editor);
        }
      }
      setShared(FOUND, found);
      cx.notify();
    });
  },

  // Runs the platform's open command; a failure is shown as a warning, where the person is looking.
  async outside(cmd, what) {
    const r = await exec(cmd.program, cmd.args, {}).catch((e) => ({ code: 1, stderr: String(e) }));
    if (r.code !== 0) notify({ title: `Could not ${what}`, body: r.stderr?.trim() || "It failed.", level: "warning" });
  },

  openInEditor(editor, path) {
    return this.outside(pickOpenInEditor(editor, path, window()?.platform), `open it in ${editor.name}`);
  },
};
