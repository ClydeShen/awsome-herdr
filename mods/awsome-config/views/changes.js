import { mkdir } from "fs/promises";
import { appHome, pickFiles, readTextFile, window, writeTextFile } from "herdr";
import { changedValues, equal, fieldsOf, editManifest, editFileList, getPath, rebind } from "../model.js";

export const changesMethods = {
  // Writes the copy of this mod's changed values, when it differs.
  async keep(mod) {
    const next = { version: mod.manifest.version ?? null, values: changedValues(mod.fields, mod.manifest.settings) };
    if (mod.kept && equal(mod.kept, next)) return;
    const text = `${JSON.stringify(next, null, 2)}\n`;
    try {
      if (mod.keptRaw === null) await mkdir(this.keptFolder(), { recursive: true });
      await writeTextFile(mod.keptPath, text, mod.keptRaw);
      mod.kept = next;
      mod.keptRaw = text;
    } catch {}
  },

  async applyChange(name, mod, edits, fileEdit) {
    let resolved = edits;
    if (fileEdit) {
      const field = mod.fields.find((f) => f.key === fileEdit.key);
      const result = editFileList(getPath(mod.manifest.settings, fileEdit.key) ?? field?.default, fileEdit.edit);
      if (result.error) return result.error;
      resolved = [[fileEdit.key, result.value]];
    }
    const isKey = (key) => mod.fields.find((f) => f.key === key)?.type === "key";
    const keyEdits = resolved.filter(([key]) => isKey(key));
    const manifestEdits = resolved.filter(([key]) => !isKey(key));
    if (fileEdit || manifestEdits.length) {
      let text = mod.raw;
      for (const [key, value] of manifestEdits) text = editManifest(text, mod.fields.find((f) => f.key === key) ?? { key }, value);
      await writeTextFile(mod.path, text, mod.raw);
      // The copy follows at once, so a reset never reads as a loss.
      mod.raw = text;
      mod.manifest = JSON.parse(text);
      mod.fields = fieldsOf(mod.schema, mod.manifest.settings, window()?.platform);
      await this.keep(mod);
    }
    if (keyEdits.length) await this.bindEditedKeys(name, mod, keyEdits);
    return null;
  },

  // Changes one setting in a mod's mod.json, the way Herdr's Settings changes its own file:
  // only if nobody changed it meanwhile, else read again and redo.
  change(name, edits, cx, fileEdit = null) {
    cx.spawn(async (cx) => {
      let failed = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const mod = this.mods.find((m) => m.name === name);
        if (!mod || mod.error) break;
        try {
          failed = await this.applyChange(name, mod, edits, fileEdit);
          break;
        } catch (e) {
          failed = e?.message ?? String(e);
          await this.load();
        }
      }
      if (failed) this.notes[`${name}:*`] = `Couldn't save: ${failed}`;
      else delete this.notes[`${name}:*`];
      await this.load();
      cx.notify();
    });
  },

  async bindEditedKeys(name, mod, edits) {
    for (const [key, value] of edits) {
      const field = mod.fields.find((f) => f.key === key);
      if (field?.type === "key") await this.bindKey(name, field, value ?? field.default);
    }
  },

  changeFileList(name, key, edit, cx) {
    this.change(name, [], cx, { key, edit });
  },

  browseFileList(name, key, entry, cx) {
    cx.spawn(async (cx) => {
      try {
        const paths = await pickFiles({ prompt: "Select", multiple: entry === null });
        if (!paths?.length) return;
        const edit = entry === null ? { kind: "add", paths } : { kind: "replace", ...entry, path: paths[0] };
        this.changeFileList(name, key, edit, cx);
      } catch (error) {
        this.notes[`${name}:${key}`] = `Couldn't choose file: ${error.message}`;
        cx.notify();
      }
    });
  },

  // A key setting changes keys.json too: its action moves to the new key. What the key did
  // before is kept in displaced-keys.json beside the copies, and comes back when the action moves off it.
  async bindKey(name, field, key) {
    const path = `${appHome()}/keys.json`;
    const keptPath = `${this.keptFolder()}/displaced-keys.json`;
    const note = `${name}:${field.key}`;
    try {
      const [raw, keptRaw] = await Promise.all([readTextFile(path), readTextFile(keptPath)]);
      const next = rebind(JSON.parse(raw ?? "{}"), JSON.parse(keptRaw ?? "{}"), field.action, key, field.section);
      await writeTextFile(path, `${JSON.stringify(next.keys, null, 2)}\n`, raw);
      const kept = `${JSON.stringify(next.displaced, null, 2)}\n`;
      if (kept !== (keptRaw ?? "{}\n")) {
        if (keptRaw === null) await mkdir(this.keptFolder(), { recursive: true });
        await writeTextFile(keptPath, kept, keptRaw);
      }
      delete this.notes[note];
    } catch (e) {
      this.notes[note] = `Saved, but keys.json wasn't changed: ${e?.message ?? e}`;
    }
  },

  // Back to what the mod ships with: its described default, or nothing.
  reset(mod, field, cx) {
    delete this.notes[`${mod.name}:${field.key}`];
    delete this.fileDrafts[`${mod.name}:${field.key}`];
    this.change(mod.name, [[field.key, field.default]], cx);
  },

  // Puts back the lost values still ticked; the rest stay as they are now, and the copy
  // forgets them once the write updates it.
  restore(mod, cx) {
    const picked = Object.entries(mod.lost).filter(([key]) => !this.unticked.has(`${mod.name}:${key}`));
    for (const key of Object.keys(mod.lost)) this.unticked.delete(`${mod.name}:${key}`);
    if (picked.length) this.change(mod.name, picked, cx);
    else this.forget(mod, cx);
  },

  // The values aren't wanted back: the copy starts again from the file.
  forget(mod, cx) {
    cx.spawn(async (cx) => {
      mod.kept = null;
      mod.lost = {};
      await this.keep(mod);
      await this.load();
      cx.notify();
    });
  },
};
