// Commits the inline name edit of the Files tree: creates the file or folder, or renames the item
// (docs/REQUIREMENTS.md §4.3c 3, 4). Every command comes from fileops.js.

import { exec, notify, setShared } from "herdr";
import { validateName, createPlan, renamePlan } from "./fileops.js";
import { baseOf, join } from "./util.js";
import { platformOf } from "./platform.js";

const firstLine = (r) =>
  (r.stderr || r.stdout || "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean)
    ?.slice(0, 60);

async function runPlans(tree, plans, fallback) {
  for (const plan of plans) {
    let r;
    try {
      r = await exec(plan.program, plan.args, { on: tree.on, timeout: 20000 });
    } catch (e) {
      r = { code: 1, stdout: "", stderr: String(e?.message ?? e) };
    }
    if (r.code !== 0) return firstLine(r) || fallback;
  }
  return null;
}

// The work awaits Herdr's exec, and an event's `cx` is no longer valid afterwards ("cx is no longer
// valid": the refresh after a create never ran), so it runs inside a spawn that has a `cx` of its own.
export function commitEdit(tree, cx) {
  return new Promise((resolve) =>
    cx.spawn(async (cx) => {
      await commitEditNow(tree, cx);
      resolve();
    }),
  );
}

async function commitEditNow(tree, cx) {
  const edit = tree.edit;
  if (!edit || edit.busy) return;
  try {
    const platform = platformOf(tree);
    const isRename = edit.kind === "rename";
    const typed = edit.input.value();
    const isDir = edit.kind === "newFolder" || (!isRename && typed.endsWith("/"));
    const name = edit.kind === "newFolder" ? typed.replace(/\/+$/, "") : typed;
    const base = isRename ? baseOf(edit.orig) : null;
    const taken = (tree.entries.get(edit.folder) ?? []).map((e) => e.name).filter((n) => n !== base);
    const v = validateName(name, { platform, taken });
    if (v.error) {
      edit.touched = true;
      edit.error = v.error;
      cx.notify();
      return;
    }
    if (isRename) {
      if (name === base) {
        tree.edit = null;
        tree.handle.focus();
        cx.notify();
        return;
      }
      const from = join(tree.root, edit.orig);
      const newRel = edit.folder ? `${edit.folder}/${name}` : name;
      const to = join(tree.root, newRel);
      // The row takes its new name now, with the folders open under it; the disk catches up behind it.
      const old = tree.dropEntry(edit.folder, base);
      const kept = old ? { ...old, name } : null;
      const holds = [tree.hold({ kind: "del", folder: edit.folder, name: base })];
      if (kept) {
        tree.putEntry(edit.folder, kept);
        holds.push(tree.hold({ kind: "add", folder: edit.folder, name, entry: kept }));
      }
      const moved = [];
      // oxlint-disable-next-line unicorn/no-useless-spread -- the loop adds new names to tree.folders; a live iterator would visit them
      for (const f of [...tree.folders]) {
        if (f === edit.orig || f.startsWith(edit.orig + "/")) {
          const g = newRel + f.slice(edit.orig.length);
          moved.push([f, g]);
          tree.folders.delete(f);
          tree.folders.add(g);
          if (tree.entries.has(f)) {
            tree.entries.set(g, tree.entries.get(f));
            tree.entries.delete(f);
          }
        }
      }
      tree.edit = null;
      tree.cursor = tree.anchor = newRel;
      tree.handle.focus();
      cx.notify();
      const err = await runPlans(tree, renamePlan(platform, from, to, String(Date.now())), "Could not rename it");
      tree.release(...holds);
      if (err) {
        // Back to how it was.
        for (const [f, g] of moved) {
          tree.folders.delete(g);
          tree.folders.add(f);
          if (tree.entries.has(g)) {
            tree.entries.set(f, tree.entries.get(g));
            tree.entries.delete(g);
          }
        }
        tree.dropEntry(edit.folder, name);
        if (old) tree.putEntry(edit.folder, old);
        tree.cursor = tree.anchor = edit.orig;
        notify({ title: `Could not rename “${base}”`, body: err, level: "error" });
        cx.notify();
        return;
      }
      tree.undo.push({ kind: "rename", from, to });
      if (tree.undo.length > 20) tree.undo.shift();
      if (tree.file === edit.orig) {
        tree.closePreview();
        setShared("awsome-filetree.preview", { root: tree.root, rel: newRel, n: Date.now() });
      }
      tree.index = null;
      tree.refresh(cx, [edit.folder, ...moved.map(([, g]) => g)]);
      cx.notify();
      return;
    }
    const clean = name.replace(/\/+$/, "");
    const rel = edit.folder ? `${edit.folder}/${clean}` : clean;
    const abs = join(tree.root, rel);
    const plan = createPlan(platform, isDir ? "folder" : "file", abs);
    // The new row is in the tree now (its first part, when the name is a path); the disk catches up.
    const first = clean.split("/")[0];
    const entry = { name: first, dir: isDir || clean.includes("/"), link: false, size: 0, mtime: Date.now() };
    const added = tree.putEntry(edit.folder, entry);
    const h = added ? tree.hold({ kind: "add", folder: edit.folder, name: first, entry }) : null;
    tree.edit = null;
    tree.cursor = tree.anchor = edit.folder ? `${edit.folder}/${first}` : first;
    tree.handle.focus();
    cx.notify();
    let r;
    try {
      r = await exec(plan.program, plan.args, { on: tree.on, timeout: 20000 });
    } catch (e) {
      r = { code: 1, stdout: "", stderr: String(e?.message ?? e) };
    }
    if (h) tree.release(h);
    if (r.code !== 0) {
      if (added) tree.dropEntry(edit.folder, first);
      notify({ title: `Could not create “${clean}”`, body: firstLine(r) || "", level: "error" });
      cx.notify();
      return;
    }
    tree.undo.push({ kind: "create", what: isDir ? "folder" : "file", abs });
    if (tree.undo.length > 20) tree.undo.shift();
    if (!isDir && !name.includes("/")) setShared("awsome-filetree.preview", { root: tree.root, rel, n: Date.now() });
    tree.index = null;
    tree.refresh(cx, [edit.folder]);
    cx.notify();
  } catch (e) {
    edit.busy = false;
    edit.error = String(e?.message ?? e).slice(0, 60);
    cx.notify();
  }
}
