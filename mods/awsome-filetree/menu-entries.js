// The Files tree's context menu entries and the helpers they share with the keys and the drawing: copy, send to agent, open and reveal, and the confirmation texts.
// Plain functions, not mixins: each takes what it needs as arguments.
import { window, shared, setShared, notify, exec, run, focused, panes, agents, openOverlay } from "herdr";
import { keyFor, tidy } from "./menu.js"; // shared awsome-* menu (identical copies in each mod)
import { CONFIRM, confirmHeight } from "./confirm.js"; // shared awsome-* confirmation (identical copies in each mod)
import { MESSAGES, psQuote } from "./fileops.js";
import { baseOf, join, relTo } from "./util.js";
import { NAME, UI } from "./look.js";

// Why Move to Trash can't run here, or null (docs/REQUIREMENTS.md §4.3c 5): another machine.
export const trashBlock = (local) => (local ? null : MESSAGES.remoteDisabled);

// The file tree's context menu (docs/REQUIREMENTS.md §4.3c 1, §2.6): a folder's new items first, then
// open, organise, copy, and Rename and Move to Trash last. `self` is null when only sizing it.
// New, rename and trash run in the tree itself, which is asked through shared state (`ask`).
export function menuEntries(m, _self) {
  const platform = window()?.platform,
    mac = platform === "macos";
  const reveal = mac ? "Reveal in Finder" : platform === "windows" ? "Reveal in File Explorer" : "Open in file manager";
  const say = (title) => (e) => notify({ title, body: String(e?.message ?? e), level: "error" });
  const ask = (kind, extra) => setShared(`${NAME}.op`, { kind, root: m.root, n: Date.now(), ...extra });
  const trash = trashBlock(m.local),
    trashName = platform === "windows" ? "Recycle Bin" : "Trash";
  // A dangerous action carries the ellipsis (docs/REQUIREMENTS.md §2.6).
  const dots = "…";
  // Several rows selected (docs/REQUIREMENTS.md section 4.3b): only what holds for all of them.
  // `copyOnly` is the selection bar's "Copy path" menu.
  if (m.paths) {
    const abs = m.paths.map((p) => join(m.root, p));
    return tidy([
      !m.copyOnly && { id: "send", label: "Send to agent", icon: UI("paper-plane-right"), keys: "A", run: (cx) => askSend(cx, abs) },
      !m.copyOnly && "-",
      { id: "rel", label: "Copy relative path", icon: UI("copy"), keys: "Y", run: (cx) => copy(cx, m.paths.join("\n")) },
      { id: "abs", label: "Copy absolute path", icon: UI("copy"), keys: mac ? "⇧Y" : "Shift+Y", run: (cx) => copy(cx, abs.join("\n")) },
      !m.copyOnly && "-",
      !m.copyOnly && {
        id: "trash",
        label: `Move ${m.paths.length} items to ${trashName}${dots}`,
        icon: UI("trash"),
        danger: true,
        keys: keyFor(`${NAME}.trash`, mac),
        disabled: Boolean(trash),
        reason: trash,
        run: () => ask("trash", { paths: m.paths }),
      },
    ]);
  }
  // Blank space in the tree (right-click below the last row): new items in the root, nothing else.
  if (m.blank) {
    return tidy([
      { id: "newFile", label: "New file…", icon: UI("file-plus"), run: () => ask("newFile", { rel: "" }) },
      { id: "newFolder", label: "New folder…", icon: UI("folder-plus"), run: () => ask("newFolder", { rel: "" }) },
    ]);
  }
  return tidy([
    m.dir && { id: "newFile", label: "New file…", icon: UI("file-plus"), run: () => ask("newFile", { rel: m.rel }) },
    m.dir && { id: "newFolder", label: "New folder…", icon: UI("folder-plus"), run: () => ask("newFolder", { rel: m.rel }) },
    m.dir && "-",
    // Space and Enter as in VS Code's explorer: Space previews, Enter opens a tab (§4.4a).
    !m.dir && {
      id: "preview",
      label: "Preview",
      icon: UI("eye"),
      keys: "Space",
      run: () => setShared(`${NAME}.preview`, { root: m.root, rel: m.rel, n: Date.now() }),
    },
    !m.dir &&
      m.tab && {
        id: "tab",
        label: "Open in tab",
        icon: UI("tabs"),
        keys: "Enter",
        run: () => setShared(`${NAME}.open`, { root: m.root, rel: m.rel, n: Date.now() }),
      },
    !m.dir &&
      m.diff && {
        id: "diff",
        label: "Open diff",
        icon: UI("git-diff"),
        run: () =>
          setShared("awsome-changes.requests", {
            ...shared("awsome-changes.requests"),
            "awsome-filetree": { kind: "openDiff", root: m.gitTop, path: m.gitPath, on: m.on ?? null, n: Date.now() },
          }),
      },
    !m.dir && {
      id: "open",
      label: "Open in default app",
      icon: UI("arrow-square-out"),
      disabled: !m.local,
      reason: "The file is on another machine",
      run: () => openExternal(m.abs).catch(say("Could not open the file")),
    },
    m.dir && {
      id: "root",
      label: "Open as root",
      icon: UI("tree-structure"),
      keys: keyFor(`${NAME}.into`, mac),
      run: () => setShared(`${NAME}.goto`, { root: m.root, rel: m.rel, n: Date.now() }),
    },
    {
      id: "reveal",
      label: reveal,
      icon: UI("folder-open"),
      disabled: !m.local,
      reason: "The folder is on another machine",
      run: () => revealExternal(m.abs).catch(say("Could not open the folder")),
    },
    "-",
    { id: "send", label: "Send to agent", icon: UI("paper-plane-right"), keys: "A", run: (cx) => sendToAgent(cx, m.abs) },
    "-",
    { id: "rel", label: "Copy relative path", icon: UI("copy"), keys: "Y", run: (cx) => copy(cx, m.rel) },
    { id: "abs", label: "Copy absolute path", icon: UI("copy"), keys: mac ? "⇧Y" : "Shift+Y", run: (cx) => copy(cx, m.abs) },
    "-",
    { id: "rename", label: "Rename…", icon: UI("pencil-simple"), keys: keyFor(`${NAME}.rename`, mac), run: () => ask("rename", { rel: m.rel }) },
    {
      id: "trash",
      label: `Move to ${trashName}${dots}`,
      icon: UI("trash"),
      danger: true,
      keys: keyFor(`${NAME}.trash`, mac),
      disabled: Boolean(trash),
      reason: trash,
      run: () => ask("trash", { paths: [m.rel] }),
    },
  ]);
}

// ── opening files ──────────────────────────────────────────────────────────────────────
export async function openExternal(abs) {
  const platform = window()?.platform;
  const r =
    platform === "macos"
      ? await exec("open", ["--", abs], { timeout: 10000 })
      : platform === "windows"
        ? await exec("powershell", ["-NoProfile", "-Command", `Invoke-Item -LiteralPath ${psQuote(abs)}`], { timeout: 10000 })
        : await exec("xdg-open", [abs], { timeout: 10000 });
  if (r.code !== 0) throw new Error(r.stderr.trim() || "No app opens this file");
}
async function revealExternal(abs) {
  const platform = window()?.platform;
  if (platform === "macos") await exec("open", ["-R", "--", abs], { timeout: 10000 });
  else if (platform === "windows") await exec("explorer.exe", [`/select,${abs.replace(/\//g, "\\")}`], { timeout: 10000 });
  else await exec("xdg-open", [abs.replace(/\/[^/]*$/, "") || "/"], { timeout: 10000 });
}

export function copy(cx, text) {
  cx.write_to_clipboard(text);
  notify({ title: "Copied", body: text, level: "info", timeout: 2000 });
}

// Types "@path " into the agent of the shown tab, through the clipboard, then puts the
// clipboard back. The agent's pane takes the keyboard so the question can follow.
// `abs` is one path or a list; the paths go in one message, separated by spaces.
export function sendToAgent(cx, abs) {
  const list = [].concat(abs);
  const f = focused(),
    fp = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const inTab = agents().filter((a) => a.tab === f?.tab);
  const address = (fp?.status && fp.terminal) || (inTab.find((a) => a.focused) ?? inTab[0])?.address || agents().find((a) => a.focused)?.address;
  if (!address) {
    notify({ title: "No agent in this tab", body: "Start one, then send the path again", level: "warning", timeout: 3000 });
    return;
  }
  const cwd = panes().find((p) => p.terminal === address)?.cwd;
  const text =
    list
      .map((a) => {
        const path = relTo(cwd, a) || a;
        return `@${/\s/.test(path) ? `"${path}"` : path}`;
      })
      .join(" ") + " ";
  const before = cx.read_from_clipboard();
  cx.write_to_clipboard(text);
  run("pane.focus", { terminal: address });
  run("terminal.paste");
  cx.timer.after(600, (cx) => {
    if (before !== undefined) cx.write_to_clipboard(before);
  });
}

// The Move to Trash confirmation (docs/REQUIREMENTS.md §2.6, §4.3c 5), in confirm.js's terms.
export const trashAsk = (rels) => {
  const names = rels.map(baseOf);
  return {
    title: names.length === 1 ? `Move “${names[0]}” to the Trash?` : `Move ${names.length} items to the Trash?`,
    names,
    note: "Restore it from the Trash.",
    action: "Move to Trash",
    danger: true,
    dontAsk: false,
  };
};

// More than this many paths in one message asks first (docs/REQUIREMENTS.md section 4.4a).
const SEND_LIMIT = 100;
export const sendAsk = (abs) => ({ title: `Send ${abs.length} paths to the agent?`, names: abs.map(baseOf), action: "Send paths", danger: false });
export function askSend(cx, abs) {
  if (abs.length <= SEND_LIMIT) {
    sendToAgent(cx, abs);
    return;
  }
  const text = sendAsk(abs);
  openOverlay({ mod: NAME, kind: "dialog", width: CONFIRM.width, height: confirmHeight(text), props: { ask: { abs } } });
}
