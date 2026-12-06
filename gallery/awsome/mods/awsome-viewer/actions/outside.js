import { exec, notify, setShared, shared } from "herdr";
import { EDITORS } from "../files/model.js";
import { pickDetectEditors, pickOpenInEditor, shellPlatform } from "../files/shell.js";

const FOUND = "awsome-viewer.editors";

export const foundEditors = () => shared(FOUND) ?? [];

export const editorId = (e) => e.bundle ?? e.exe;

export const outsideMethods = {
  findEditors(cx, extra = []) {
    const pick = pickDetectEditors(EDITORS, extra, shellPlatform());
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

  async outside(cmd, what) {
    const r = await exec(cmd.program, cmd.args, {}).catch((e) => ({ code: 1, stderr: String(e) }));
    if (r.code !== 0) notify({ title: `Could not ${what}`, body: r.stderr?.trim() || "It failed.", level: "warning" });
  },

  openInEditor(editor, path) {
    return this.outside(pickOpenInEditor(editor, path, shellPlatform()), `open it in ${editor.name}`);
  },
};
