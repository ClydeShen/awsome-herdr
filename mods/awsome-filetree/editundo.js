// Undo for the Files tree: the last created item (only while it is still empty) or the last rename
// (docs/REQUIREMENTS.md §4.3c 6).
import { exec, notify, setShared } from "herdr";
import { removeEmptyPlan, renamePlan, MESSAGES } from "./fileops.js";
import { dirOf } from "./util.js";
import { platformOf } from "./platform.js";

async function run(tree, plan) {
  try {
    return await exec(plan.program, plan.args, { on: tree.on, timeout: 20000 });
  } catch (e) {
    return { code: 1, stdout: "", stderr: String(e?.message ?? e) };
  }
}

// Awaits exec, after which an event's `cx` is no longer valid: the work runs in a spawn of its own.
export function undoLast(tree, cx) {
  return new Promise((resolve) =>
    cx.spawn(async (cx) => {
      await undoNow(tree, cx);
      resolve();
    }),
  );
}

async function undoNow(tree, cx) {
  if (tree.edit || !tree.undo?.length) return;
  const entry = tree.undo.pop();
  const platform = platformOf(tree);
  const rel = (abs) => abs.slice(tree.root.length).replace(/^[\\/]+/, "");
  const paths = entry.kind === "create" ? [entry.abs] : entry.kind === "move" ? entry.items.flatMap((i) => [i.from, i.to]) : [entry.from, entry.to];
  try {
    if (!paths.every((p) => p.startsWith(tree.root))) {
      notify({ title: "Outside this folder", level: "error", timeout: 3000 });
      return cx.notify();
    }
    if (entry.kind === "create") {
      const r = await run(tree, removeEmptyPlan(platform, entry.what, entry.abs));
      if (r.code !== 0) {
        notify({ title: MESSAGES.notEmpty, level: "info", timeout: 3000 });
        return cx.notify();
      }
      if (tree.file === rel(entry.abs)) tree.closePreview();
      tree.index = null;
      tree.refresh(cx, [dirOf(rel(entry.abs))]);
      tree.cursor = tree.anchor = dirOf(rel(entry.abs));
    } else if (entry.kind === "move") {
      await tree.moveBack(cx, entry.items);
    } else {
      const from = rel(entry.from),
        to = rel(entry.to);
      for (const plan of renamePlan(platform, entry.to, entry.from, String(Date.now()))) {
        const r = await run(tree, plan);
        if (r.code !== 0) {
          notify({ title: "Could not undo the rename", body: String(r.stderr ?? "").split("\n")[0], level: "error" });
          return cx.notify();
        }
      }
      const moved = [];
      // oxlint-disable-next-line unicorn/no-useless-spread -- the loop adds new names to tree.folders; a live iterator would visit them
      for (const f of [...tree.folders]) {
        if (f === to || f.startsWith(to + "/")) {
          moved.push(from + f.slice(to.length));
          tree.folders.add(moved[moved.length - 1]);
          tree.folders.delete(f);
        }
      }
      if (tree.file === to) {
        tree.closePreview();
        setShared("awsome-filetree.preview", { root: tree.root, rel: from, n: Date.now() });
      }
      tree.index = null;
      tree.refresh(cx, [dirOf(from), dirOf(to), ...moved]);
      tree.cursor = tree.anchor = from;
    }
  } catch (e) {
    notify({ title: "Undo failed", body: String(e?.message ?? e), level: "error" });
  }
  cx.notify();
}
