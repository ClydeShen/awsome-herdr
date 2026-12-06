import { window, shared, setShared, notify, exec, run, focused, panes, agents, openOverlay } from "herdr";
import { keyFor, tidy } from "./menu.js";
import { CONFIRM, confirmHeight } from "./confirm.js";
import { MESSAGES, psQuote } from "./fileops.js";
import { baseOf, dirOf, join, relTo } from "./util.js";
import { NAME, UI } from "./look.js";
import { withRequest } from "./request-queue.js";
import { filesPlatform, inWsl, wslExplorer, wslOpen } from "./host-os.js";

export const trashBlock = (local) => (local ? null : MESSAGES.remoteDisabled);

export function menuEntries(m, _self) {
  const platform = window()?.platform,
    mac = platform === "macos";
  const reveal = mac ? "Reveal in Finder" : platform === "windows" ? "Reveal in File Explorer" : "Open in file manager";
  const say = (title) => (e) => notify({ title, body: String(e?.message ?? e), level: "error" });
  const ask = (kind, extra) => setShared(`${NAME}.op`, { kind, root: m.root, n: Date.now(), ...extra });
  const trash = trashBlock(m.local),
    trashName = filesPlatform(null) === "windows" ? "Recycle Bin" : "Trash";

  const dots = "…";
  const pasteEntry = (rel) => ({
    id: "paste",
    label: "Paste",
    icon: UI("clipboard-text"),
    keys: keyFor(`${NAME}.paste`, mac),
    disabled: Boolean(trash),
    reason: trash,
    run: () => ask("paste", { rel }),
  });

  if (m.paths) {
    const abs = m.paths.map((p) => join(m.root, p));
    return tidy([
      !m.copyOnly && { id: "send", label: "Send to agent", icon: UI("paper-plane-right"), keys: "A", run: (cx) => askSend(cx, abs) },
      !m.copyOnly && "-",
      !m.copyOnly && {
        id: "copy",
        label: "Copy",
        icon: UI("copy"),
        keys: keyFor(`${NAME}.copy`, mac),
        disabled: Boolean(trash),
        reason: trash,
        run: () => ask("copy", { paths: m.paths }),
      },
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

  if (m.blank) {
    return tidy([
      { id: "newFile", label: "New file…", icon: UI("file-plus"), run: () => ask("newFile", { rel: "" }) },
      { id: "newFolder", label: "New folder…", icon: UI("folder-plus"), run: () => ask("newFolder", { rel: "" }) },
      "-",
      pasteEntry(""),
    ]);
  }
  return tidy([
    m.dir && { id: "newFile", label: "New file…", icon: UI("file-plus"), run: () => ask("newFile", { rel: m.rel }) },
    m.dir && { id: "newFolder", label: "New folder…", icon: UI("folder-plus"), run: () => ask("newFolder", { rel: m.rel }) },
    m.dir && "-",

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
          setShared(
            "awsome-changes.requests",
            withRequest(shared("awsome-changes.requests"), NAME, { kind: "openDiff", root: m.gitTop, path: m.gitPath, on: m.on ?? null }),
          ),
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
    {
      id: "copy",
      label: "Copy",
      icon: UI("copy"),
      keys: keyFor(`${NAME}.copy`, mac),
      disabled: Boolean(trash),
      reason: trash,
      run: () => ask("copy", { paths: [m.rel] }),
    },
    pasteEntry(m.dir ? m.rel : dirOf(m.rel)),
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

export async function openExternal(abs) {
  const platform = window()?.platform;
  let plan = { program: "xdg-open", args: [abs] };
  if (inWsl()) plan = wslOpen(abs);
  else if (platform === "macos") plan = { program: "open", args: ["--", abs] };
  else if (platform === "windows") plan = { program: "powershell", args: ["-NoProfile", "-Command", `Invoke-Item -LiteralPath ${psQuote(abs)}`] };
  const r = await exec(plan.program, plan.args, { timeout: 10000 });
  if (r.code !== 0) throw new Error(r.stderr.trim() || "No app opens this file");
}
async function revealExternal(abs) {
  const platform = window()?.platform;
  if (inWsl()) {
    const plan = wslExplorer(abs, true);
    await exec(plan.program, plan.args, { timeout: 10000 });
  } else if (platform === "macos") await exec("open", ["-R", "--", abs], { timeout: 10000 });
  else if (platform === "windows") await exec("explorer.exe", [`/select,${abs.replace(/\//g, "\\")}`], { timeout: 10000 });
  else await exec("xdg-open", [abs.replace(/\/[^/]*$/, "") || "/"], { timeout: 10000 });
}

export function copy(cx, text) {
  cx.write_to_clipboard(text);
  notify({ title: "Copied", body: text, level: "info", timeout: 2000 });
}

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
