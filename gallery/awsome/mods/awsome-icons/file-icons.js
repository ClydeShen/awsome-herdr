import { appHome, readTextFile, watchFolder, checking, window } from "herdr";

const PACK = "mods/awsome-icons";
const POLL_MS = 10000;
const RULE_PARTS = 2;

export async function loadFileIcons(view, reread = false) {
  if (!view.fileIconTable || reread) view.fileIconTable = await readTable();
  return view.fileIconTable;
}

export function stopFileIcons(view) {
  view.fileIconStopped = true;
  view.fileIconWatch?.cancel();
  view.fileIconWatch = null;
}

export function followFileIcons(view, cx, { watch = true } = {}) {
  view.fileIcons ??= null;
  view.fileIconStopped = false;
  if (checking()) return;
  const show = async (cx, reread) => {
    const next = await loadFileIcons(view, reread);
    if (next === view.fileIcons) return;
    view.fileIcons = next;
    cx.notify();
  };
  cx.spawn(async (cx) => {
    await show(cx, false);
    if (!watch || view.fileIconStopped) return;
    for (;;) {
      try {
        const pending = watchFolder(`${appHome()}/${PACK}`);
        view.fileIconWatch = pending;
        await pending;
      } catch {
        await new Promise((done) => cx.timer.after(POLL_MS, done));
      } finally {
        view.fileIconWatch = null;
      }
      if (view.fileIconStopped) return;
      if (window()?.active === false) continue;
      await show(cx, true);
    }
  });
}

async function readTable() {
  try {
    const text = await readTextFile(`${appHome()}/${PACK}/icons.json`);
    const read = text ? JSON.parse(text) : null;
    return read?.file && read?.folder && read?.fileNames && read?.folderNames && read?.fileExtensions ? read : null;
  } catch {
    return null;
  }
}

export function isLight(background) {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(background ?? "")?.[1];
  if (!hex) return false;
  const [r, g, b] = hex.length === 3 ? [...hex].map((c) => parseInt(c + c, 16)) : [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 128;
}

export function fileIcon(table, path, { dir = false, open = false, light = false } = {}) {
  if (!table) return null;
  const parts = path.toLowerCase().split("/").filter(Boolean);
  const name = parts.at(-1) ?? "";
  const find = (kind, key) => (light && table.light?.[kind]?.[key]) || table[kind]?.[key];
  const names = dir ? "folderNames" : "fileNames";
  let icon;
  for (let i = Math.max(0, parts.length - RULE_PARTS); i < parts.length - 1 && !icon; i++) icon = find(names, parts.slice(i).join("/"));
  icon ??= find(names, name);
  if (!dir) for (let dot = name.indexOf("."); !icon && dot !== -1; dot = name.indexOf(".", dot + 1)) icon = find("fileExtensions", name.slice(dot + 1));
  icon ??= dir ? table.folder : table.file;
  if (dir && open) icon = table.open?.[icon] ?? icon;
  return `${PACK}/icons/${icon}.svg`;
}
