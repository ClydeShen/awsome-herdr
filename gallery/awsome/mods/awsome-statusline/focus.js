const isSlash = (ch) => ch === "/" || ch === "\\";

function stripTrailing(path) {
  if (!path) return "";
  let end = path.length;
  while (end > 0 && isSlash(path[end - 1])) end -= 1;
  if (end === 0) return "/";
  if (end === 2 && path[1] === ":" && /[a-zA-Z]/.test(path[0])) return path.slice(0, Math.min(3, path.length));
  return path.slice(0, end);
}

function normPath(path) {
  return stripTrailing(path).replaceAll("\\", "/");
}

export function folderLabel(cwd, homeDir = "") {
  const clean = stripTrailing(cwd);
  if (!clean) return null;
  if (homeDir) {
    const a = normPath(clean);
    const b = normPath(homeDir);
    const same = /^[a-zA-Z]:\//.test(a) ? a.toLowerCase() === b.toLowerCase() : a === b;
    if (same) return "~";
  }
  if (/^[a-zA-Z]:[\\/]?$/.test(clean) || clean === "/") return clean;
  const parts = clean.split(/[\\/]/).filter(Boolean);
  return parts.at(-1) ?? clean;
}

function findFocusedPane(focused, panes) {
  const id = focused?.pane;
  return id ? (panes.find((p) => p.pane === id) ?? null) : null;
}

export function resolveFocusedContext(input) {
  const { focused, panes, spaces, home } = input;
  const space = (spaces ?? []).find((s) => s.active) ?? null;
  const pane = findFocusedPane(focused, panes ?? []);
  const cwd = pane?.cwd ?? focused?.cwd ?? space?.folder ?? null;
  const branch = pane?.branch ?? space?.branch ?? null;
  const machine = space?.machine ?? null;
  return {
    space,
    pane,
    cwd,
    folder: folderLabel(cwd, home ?? ""),
    branch,
    machine,
  };
}

export function cwdMenuChoices({ cwd, machine, hasFiles = false, editors = [], platform = "linux" }) {
  if (!cwd) return [];
  const openGroup = [];
  if (hasFiles) openGroup.push({ id: "files", label: "Show in files" });
  openGroup.push({ id: "terminal", label: "Open terminal here" });
  if (!machine) {
    for (const editor of editors) {
      const id = editor?.bundle ?? editor?.exe;
      if (!id || !editor?.name) continue;
      openGroup.push({ id: `editor:${id}`, label: `Open in ${editor.name}` });
    }
  }
  let revealLabel = "Reveal in file manager";
  if (platform === "windows") revealLabel = "Reveal in Explorer";
  else if (platform === "macos") revealLabel = "Reveal in Finder";
  const copyGroup = [{ id: "copy", label: "Copy path" }, ...(!machine ? [{ id: "reveal", label: revealLabel }] : [])];
  return [...openGroup, "-", ...copyGroup];
}
