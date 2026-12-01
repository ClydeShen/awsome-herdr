import { div } from "gpui-kit";
import { setShared, notify, openOverlay, closeOverlay, props, window, exec } from "herdr";
import { menuView, menuHeight, menuWidth, menuKey } from "../menu.js";
import { sameRenderedProbe } from "./sidebar-shared.js";

const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;

// The file manager's name on this system (§2.5), as Files' menu writes it.
export function revealLabel() {
  const platform = window()?.platform;
  return platform === "macos" ? "Reveal in Finder" : platform === "windows" ? "Reveal in File Explorer" : "Open in file manager";
}

// Shows a file in the system's file manager (the same commands as Files' menu).
export async function revealExternal(abs) {
  const platform = window()?.platform;
  if (platform === "macos") await exec("open", ["-R", "--", abs]);
  else if (platform === "windows") await exec("explorer.exe", [`/select,${abs.split("/").join(String.fromCharCode(92))}`]);
  else await exec("xdg-open", [abs.replace(/[/][^/]*$/, "") || "/"]);
}

// A changed file's right-click menu (§4.5b B2, VS Code's Source Control order; danger last, §2.6).
// m: { path, scope, conflict, fresh, local }; act(action) runs one in the panel copy.
function rowMenuEntries(m, act) {
  const stage = m.scope === "staged" ? "unstage" : m.scope === "unstaged" || m.scope === "conflict" ? "stage" : null;
  const discard = m.scope === "unstaged" && !m.conflict;
  return [
    { id: "diff", label: "Open diff", icon: UI("git-diff"), keys: "Enter", run: () => act("diff") },
    { id: "preview", label: "Preview", icon: UI("eye"), run: () => act("preview") },
    ...(m.inHead ? [{ id: "open-head", label: "Open file (HEAD)", run: () => act("open-head") }] : []),
    ...(m.conflict
      ? [
          "-",
          { id: "accept-current", label: "Accept current", run: () => act("accept-current") },
          { id: "accept-incoming", label: "Accept incoming", run: () => act("accept-incoming") },
        ]
      : []),
    ...(stage
      ? [
          "-",
          {
            id: stage,
            label: stage === "stage" ? "Stage changes" : "Unstage changes",
            icon: UI(stage === "stage" ? "plus" : "minus"),
            keys: "Space",
            run: () => act(stage),
          },
        ]
      : []),
    "-",
    { id: "reveal", label: revealLabel(), icon: UI("folder-open"), disabled: !m.local, reason: "The file is on another machine", run: () => act("reveal") },
    { id: "rel", label: "Copy relative path", icon: UI("copy"), run: () => act("copy-rel") },
    { id: "abs", label: "Copy absolute path", icon: UI("copy"), run: () => act("copy-abs") },
    ...(m.fresh ? [{ id: "ignore", label: "Add to .gitignore", icon: UI("prohibit"), run: () => act("ignore") }] : []),
    ...(discard ? ["-", { id: "discard", label: "Discard changes…", icon: UI("arrow-counter-clockwise"), danger: true, run: () => act("discard") }] : []),
  ];
}

const liveScope = (file, scope) => (scope !== "head" ? scope : file.unstaged ? "unstaged" : "staged");

export const rowActionMethods = {
  openRowMenu(file, scope, key, cx) {
    this.point(key);
    const m = {
      path: file.path,
      scope,
      conflict: Boolean(file.conflict),
      fresh: Boolean(file.fresh),
      inHead: !file.fresh && file.stagedStatus !== "A" && file.conflictCode !== "AA",
      local: !this.on,
      context: this.context,
    };
    const entries = rowMenuEntries(m, () => {});
    openOverlay({ mod: "awsome-changes", kind: "popup", frame: "none", width: menuWidth(entries), height: menuHeight(entries), props: { menu: m } });
    cx.notify();
  },

  // The popup copy: the shared menu (menu.js); a choice is handed to the panel copy.
  renderRowMenu() {
    const close = () => closeOverlay(props().overlay);
    const act = (action) => setShared("awsome-changes.row-action", { ...this.menu, action, at: Date.now() });
    const entries = rowMenuEntries(this.menu, act);
    const runEntry = (e, cx) => {
      close();
      e.run(cx);
    };
    return div()
      .size_full()
      .track_focus(this.menuHandle)
      .on_key_down((ev, cx) => {
        const next = menuKey(entries, this.at, ev.key, (e) => runEntry(e, cx), close);
        if (next === null) return;
        this.at = next;
        cx.stop_propagation();
        cx.notify();
      })
      .child(
        menuView({
          id: "changes-menu",
          entries,
          at: this.at,
          run: runEntry,
          // scripts/ui-open-check.py reads the size it was really laid out at (L7).
          onSize: (size) => {
            const report = {
              scope: "row",
              width: Math.round(size.width),
              height: Math.round(size.height),
              expected: { width: menuWidth(entries), height: menuHeight(entries) },
            };
            if (sameRenderedProbe(this.lastRendered, report)) return;
            this.lastRendered = report;
            setShared("awsome-changes.rendered", { ...report, at: Date.now() });
          },
        }),
      );
  },

  rowAction({ action, path, paths, scope, dontAsk, value, extra }, cx) {
    // The Git operations: the More actions menu, their dialogs and the status bar (§4.11).
    if (action.startsWith("git:")) {
      this.gitAction(action, { dontAsk, value, extra, paths }, cx);
      return;
    }
    // The confirmation dialog's yes: discard exactly the files it listed.
    if (action === "discard-confirmed") {
      this.discard(paths ?? [], cx);
      return;
    }
    const file = this.files.find((f) => f.path === path);
    if (!file) return;
    const abs = `${this.root}/${path}`;
    if (action === "diff") this.pick(file, liveScope(file, scope), cx);
    if (action === "preview") this.openFile(path, cx);
    if (action === "open-head") this.pick(file, "head", cx);
    if (action === "accept-current") this.resolveWholeFile(path, "current", cx);
    if (action === "accept-incoming") this.resolveWholeFile(path, "incoming", cx);
    if (action === "stage" || action === "unstage") this.indexAction(action, path, cx);
    if (action === "discard") this.askDiscard(path, cx);
    if (action === "reveal") revealExternal(abs).catch((e) => notify({ title: "Could not open the folder", body: String(e?.message ?? e), level: "error" }));
    if (action === "copy-rel" || action === "copy-abs") {
      const text = action === "copy-rel" ? path : abs;
      cx.write_to_clipboard(text);
      notify({ title: "Copied", body: text, level: "info", timeout: 2000 });
    }
    if (action === "ignore") this.ignoreFile(path, cx);
  },

  // Add to .gitignore (VS Code's, for a new file): one line, the file's path from the repository root.
  ignoreFile(path, cx) {
    const root = this.root;
    const on = this.on;
    const line = `/${path}`;
    // Herdr's fs writes only inside its own folder, so the system appends the line: PowerShell
    // on Windows (no byte-order mark), sh elsewhere and on remote machines. A file that doesn't
    // end in a newline gets one first, so the new line never joins the last one.
    const windows = !on && window()?.platform === "windows";
    const quote = (s) => `'${s.replace(/['\u2018-\u201B]/g, (c) => c + c)}'`;
    const [command, args] = windows
      ? [
          "powershell",
          [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            `$f = Join-Path ${quote(root)} '.gitignore'; $nl = [string][char]10; $pre = ''; ` +
              `if ((Test-Path -LiteralPath $f) -and ((Get-Item -LiteralPath $f).Length -gt 0)) { $old = [IO.File]::ReadAllText($f); if (-not $old.EndsWith($nl)) { $pre = $nl } }; ` +
              `[IO.File]::AppendAllText($f, $pre + ${quote(line)} + $nl)`,
          ],
        ]
      : ["sh", ["-c", 'f="$1/.gitignore"; if [ -s "$f" ] && [ "$(tail -c1 "$f" | wc -l)" -eq 0 ]; then echo >> "$f"; fi; echo "$2" >> "$f"', "sh", root, line]];
    cx.spawn(async (cx) => {
      const add = await exec(command, args, { cwd: root, on }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
      if (add.code !== 0) this.note = `Could not add ${path} to .gitignore: ${(add.stderr || "").trim()}`;
      this.refresh(cx, { force: true });
      cx.notify();
    });
  },

  // The confirmation (§2.6, the shared confirm.js), as a dialog copy of this mod (git-menus.js openAsk).
  openDiscardDialog(files) {
    this.openAsk({ reply: "discard-confirmed", text: this.discardText(files), paths: files.map((f) => f.path) });
  },

  // The toast after a discard (§2.6: a short note for work done in the background).
  notifyDone(files) {
    const name = files.length === 1 ? files[0].path.split("/").pop() : `${files.length} files`;
    const onlyNew = files.every((f) => f.fresh);
    notify({
      title: onlyNew ? `Moved ${name} to the ${this.binName()}` : `Discarded changes in ${name}`,
      level: "info",
      timeout: 3000,
    });
  },
};
