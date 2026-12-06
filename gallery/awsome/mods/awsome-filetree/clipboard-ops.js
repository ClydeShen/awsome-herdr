import { exec, notify } from "herdr";
import { inWsl } from "./host-os.js";
import { MESSAGES } from "./fileops.js";
import { baseOf, dirOf, join } from "./util.js";
import { CLIPBOARD_MESSAGES, copyFilesPlan, readFilesPlan, dirsPlan, parseClipboard, parsePathLines, missingToolMessage } from "./clipboard-files.js";

const firstLine = (r) =>
  (r.stderr || "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean)
    ?.slice(0, 60);

export const clipboardMethods = {
  clipboardEnv() {
    return { platform: this.platform(), wsl: inWsl() };
  },

  clipboardBlocked() {
    if (!this.root || this.edit || this.file || this.view === "search") return true;
    if (!this.on) return false;
    notify({ title: MESSAGES.remoteDisabled, level: "warning", timeout: 3000 });
    return true;
  },

  pasteTarget() {
    const cur = this.rows().find((r) => r.rel === this.cursor);
    if (!cur) return "";
    return cur.e?.dir ? cur.rel : dirOf(cur.rel);
  },

  copyFilesRequest(rels, cx) {
    if (!rels.length || this.clipboardBlocked()) return;
    cx.spawn(async (cx) => {
      try {
        await this.copyToClipboard(rels);
      } catch (err) {
        notify({ title: "Could not copy the items", body: String(err?.message ?? err), level: "error" });
      }
      cx.notify();
    });
  },

  async copyToClipboard(rels) {
    const plan = copyFilesPlan(
      this.clipboardEnv(),
      rels.map((rel) => join(this.root, rel)),
    );
    const r = await exec(plan.program, plan.args, { timeout: 20000 });
    if (r.code !== 0) {
      notify({ title: missingToolMessage(r.code) ?? "Could not copy the items", body: missingToolMessage(r.code) ? "" : firstLine(r) || "", level: "error" });
      return;
    }
    const title = rels.length === 1 ? `Copied “${baseOf(rels[0])}”` : `Copied ${rels.length} items`;
    notify({ title, level: "info", timeout: 2000 });
  },

  pasteFilesRequest(target, cx) {
    if (this.clipboardBlocked()) return;
    cx.spawn(async (cx) => {
      try {
        await this.pasteFromClipboard(cx, target);
      } catch (err) {
        notify({ title: "Could not paste the items", body: String(err?.message ?? err), level: "error" });
      }
      cx.notify();
    });
  },

  async pasteFromClipboard(cx, target) {
    const env = this.clipboardEnv();
    const plan = readFilesPlan(env);
    const r = await exec(plan.program, plan.args, { timeout: 20000 });
    if (r.code !== 0) {
      const missing = missingToolMessage(r.code);
      notify({ title: missing ?? "Could not read the clipboard", body: missing ? "" : firstLine(r) || "", level: "error" });
      return;
    }
    const paths = parseClipboard(env, r.stdout);
    if (!paths.length) {
      notify({ title: CLIPBOARD_MESSAGES.none, level: "info", timeout: 3000 });
      return;
    }
    const kinds = dirsPlan(env.platform, paths);
    const d = await exec(kinds.program, kinds.args, { timeout: 20000 });
    await this.copyNow(cx, paths, target, { clash: "rename", dirs: new Set(parsePathLines(d.stdout)) });
  },
};
