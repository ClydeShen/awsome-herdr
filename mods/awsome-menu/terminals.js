import { panes, run, openOverlay, window, exec, notify } from "herdr";
import { keyFor, tidy } from "./menu.js";
import { filesPlatform, inWsl, wslExplorer } from "./host-os.js";

const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;
const SHELL = "icons/shell.svg";
const BACKSLASH = String.fromCharCode(92);

export function place(s) {
  const tabs = new Set((s?.tabs ?? []).map((t) => t.id));
  return panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s?.folder || "";
}

export const slimAgents = (list) => list.map(({ key, name, icon, tint, run: argv, installed }) => ({ key, name, icon, tint, run: argv, installed }));

async function discoverWindowsTerminals(opt) {
  const out = [];
  const [r, w] = await Promise.all([
    exec("where.exe", ["pwsh", "powershell", "cmd", "bash"], opt).catch(() => null),
    exec("wsl.exe", ["-l", "-q"], opt).catch(() => null),
  ]);
  const found = String(r?.stdout ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const has = (exe) => found.find((p) => p.toLowerCase().endsWith(BACKSLASH + exe));
  if (has("pwsh.exe")) out.push({ id: "pwsh", label: "PowerShell 7", argv: ["pwsh"] });
  if (has("powershell.exe")) out.push({ id: "powershell", label: "Windows PowerShell", argv: ["powershell"] });
  if (has("cmd.exe")) out.push({ id: "cmd", label: "Command Prompt", argv: ["cmd"] });
  const gitBash = found.find((p) => /git/i.test(p) && p.toLowerCase().endsWith(BACKSLASH + "bash.exe"));
  if (gitBash) out.push({ id: "gitbash", label: "Git Bash", argv: [gitBash, "--login", "-i"] });
  const distros = String(w?.stdout ?? "")
    // oxlint-disable-next-line no-control-regex -- wsl.exe's distro list can carry NUL bytes, which this strips
    .replace(/\u0000/g, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((d) => d && !/^docker-desktop/i.test(d));
  for (const d of distros) out.push({ id: `wsl-${d}`, label: d, argv: ["wsl.exe", "-d", d], tag: "WSL" });
  if (out[0]) out[0].default = true;
  return out;
}

async function discoverPosixTerminals(opt) {
  const out = [];
  const [r, sh] = await Promise.all([exec("cat", ["/etc/shells"], opt).catch(() => null), exec("sh", ["-c", 'printf %s "$SHELL"'], opt).catch(() => null)]);
  const mine = String(sh?.stdout ?? "").trim();
  const seen = new Set();
  for (const path of String(r?.stdout ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())) {
    if (!path.startsWith("/")) continue;
    const base = path.split("/").pop();
    if (seen.has(base)) continue;
    seen.add(base);
    out.push({ id: base, label: base, argv: [path], default: path === mine });
  }
  out.sort((a, b) => Number(Boolean(b.default)) - Number(Boolean(a.default)));
  if (!out.length) out.push({ id: "default", label: "Default terminal", default: true });
  return out;
}

export function discoverTerminals(on, cwd) {
  const opt = { on, cwd: cwd || undefined, timeout: 10000 };
  if (filesPlatform(on) === "windows") return discoverWindowsTerminals(opt);
  return discoverPosixTerminals(opt);
}

export async function discoverTemplates(on) {
  const r = await exec("hc", ["templates", "--json"], { on, timeout: 5000 }).catch(() => null);
  if (!r || r.code !== 0) return [];
  try {
    const parsed = JSON.parse(String(r.stdout ?? "{}"));
    if (!Array.isArray(parsed?.templates)) return [];
    return parsed.templates
      .filter((t) => typeof t?.name === "string" && t.name.trim())
      .map((t) => ({ name: t.name.trim(), description: String(t.description ?? "").trim() }));
  } catch {
    return [];
  }
}

export async function revealFolder(abs) {
  const platform = window()?.platform;
  const opt = { cwd: abs, timeout: 10000 };
  if (inWsl()) {
    const plan = wslExplorer(abs);
    await exec(plan.program, plan.args, opt);
  } else if (platform === "macos") await exec("open", ["--", abs], opt);
  else if (platform === "windows") await exec("explorer.exe", [abs.split("/").join(BACKSLASH)], opt);
  else await exec("xdg-open", [abs], opt);
}

function revealLabel(platform) {
  if (platform === "macos") return "Reveal in Finder";
  if (platform === "windows") return "Reveal in File Explorer";
  return "Open in file manager";
}

function localId(id, machine) {
  const raw = String(id ?? "");
  if (!machine) return raw;
  const prefix = `${machine}/`;
  return raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
}

function splitAgentMenu(installed) {
  if (!installed.length) return [];
  return [
    {
      id: "a-split",
      label: "Split with agent",
      icon: UI("columns"),
      submenu: [
        { title: "Split right" },
        ...installed.map((a) => ({
          id: `as-${a.key}`,
          label: a.name,
          image: a.icon && !a.tint ? a.icon : undefined,
          icon: a.icon && a.tint ? a.icon : undefined,
          run: () => run("terminal.open", { name: a.name, place: "right", argv: a.run }),
        })),
      ],
    },
  ];
}

function templateMenuSection(templates, s, folder, say) {
  if (!templates?.length) return [];
  const machine = s?.machine ?? undefined;
  const activeTab = s?.tabs?.find((t) => t.active)?.id ?? "";
  const localSid = localId(s?.id, machine);
  const localTid = localId(activeTab, machine);
  return [
    "-",
    { title: "Templates" },
    ...templates.map((tpl) => ({
      id: `tpl-${tpl.name}`,
      label: tpl.name,
      icon: SHELL,
      run: () => {
        const args = ["run", "--bg", "--keep"];
        if (localSid) args.push("--label", `herdr.space=${localSid}`);
        if (localTid) args.push("--label", `herdr.tab=${localTid}`);
        if (folder) args.push("--cwd", folder);
        args.push(tpl.name);
        exec("hc", args, { on: machine, timeout: 10000 }).catch(say(`Could not run template ${tpl.name}`));
      },
    })),
  ];
}

export function buildPlusEntries(view, { openLooks, groupEntry }) {
  const s = view.space();
  const sid = s?.id;
  const scope = view.scope();
  const platform = window()?.platform;
  const mac = platform === "macos";
  const reveal = revealLabel(platform);
  const hide = new Set((view.settings.terminals.hide ?? []).map((n) => String(n).toLowerCase()));
  const extra = (view.settings.terminals.extra ?? [])
    .map((line, i) => {
      const at = String(line).indexOf(":");
      const label = at > 0 ? String(line).slice(0, at).trim() : String(line).trim();
      const argv = (at > 0 ? String(line).slice(at + 1) : String(line)).trim().split(/\s+/).filter(Boolean);
      return { id: `extra-${i}`, label, argv };
    })
    .filter((t) => t.label && t.argv.length);
  const terms = [...(view.terminals ?? []), ...extra].filter((t) => !hide.has(t.label.toLowerCase()));
  const agents = view.agents ?? [];
  const folder = place(s);
  const say = (title) => (e) => notify({ title, body: String(e?.message ?? e), level: "error" });
  let n = 0;
  const agentEntry = (a) => {
    const digit = a.installed && n < 9 ? String(++n) : null;
    return {
      id: `a-${a.key}`,
      label: a.name,
      digit,
      image: a.icon && !a.tint ? a.icon : undefined,
      icon: a.icon && a.tint ? a.icon : undefined,
      keys: a.installed ? digit : "Not installed",
      disabled: !a.installed,
      reason: a.installed ? null : `${a.name} is not installed`,
      run: () => run("tab.new", { name: a.name, space: sid, argv: a.run }),
    };
  };
  const installed = agents.filter((a) => a.installed);
  return tidy([
    { title: "Terminals" },
    ...(view.terminals === null ? [{ id: "t-wait", label: "Looking for shells…", icon: SHELL, disabled: true }] : []),
    ...terms.map((t) => ({
      id: `t-${t.id}`,
      label: t.label,
      icon: SHELL,
      keys: t.default ? "Default" : t.tag,
      run: () => run("tab.new", t.default ? { space: sid } : { name: t.label, space: sid, argv: t.argv }),
    })),
    "-",
    { title: "Agents" },
    ...(view.agents === null ? [{ id: "a-wait", label: "Checking installed agents…", disabled: true }] : []),
    ...installed.map(agentEntry),
    ...(scope === "plus" ? splitAgentMenu(installed) : []),
    ...(agents.some((a) => !a.installed)
      ? [
          {
            id: "a-more",
            label: "More agents",
            icon: UI("dots-three"),
            submenu: [{ title: "Not installed" }, ...agents.filter((a) => !a.installed).map(agentEntry)],
          },
        ]
      : []),
    ...templateMenuSection(view.templates, s, folder, say),
    "-",
    {
      id: "wt-new",
      label: "New worktree…",
      icon: UI("git-branch"),
      disabled: view.git !== true,
      reason: view.git === false ? "Not a Git repository" : "Checking Git…",
      run: () => openOverlay({ mod: "worktree", kind: "dialog", width: 460, height: 280, props: { space: sid, folder, action: "new" } }),
    },
    {
      id: "wt-open",
      label: "Open worktree…",
      icon: UI("tree-structure"),
      disabled: view.git !== true,
      reason: view.git === false ? "Not a Git repository" : "Checking Git…",
      run: () => openOverlay({ mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: sid, folder, action: "open" } }),
    },
    ...(scope === "space"
      ? [
          "-",
          { id: "rename", label: "Rename", icon: UI("pencil-simple"), keys: keyFor("space.rename", mac), run: () => run("space.rename", { id: sid }) },
          { id: "looks", label: "Appearance\u2026", icon: UI("paint-brush"), run: () => openLooks([s]) },
          groupEntry([s]),
          {
            id: "reveal",
            label: reveal,
            icon: UI("folder-open"),
            disabled: !folder || Boolean(s?.machine),
            reason: s?.machine ? "The space is on another machine" : "The space has no folder",
            run: () => revealFolder(folder).catch(say("Could not open the folder")),
          },
          {
            id: "copy",
            label: "Copy path",
            icon: UI("copy"),
            disabled: !folder,
            reason: "The space has no folder",
            run: (cx) => {
              cx.write_to_clipboard(folder);
              notify({ title: "Copied", body: folder, level: "info", timeout: 2000 });
            },
          },
          "-",
          { id: "close", label: "Close space…", icon: UI("x"), danger: true, run: () => run("space.close", { id: sid }) },
        ]
      : []),
  ]);
}
