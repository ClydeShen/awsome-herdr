import { exec, hc, home, knownAgents, readTextFile, window } from "herdr";

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function validTemplateName(name) {
  const s = String(name ?? "").trim();
  if (!NAME_RE.test(s) || s.includes("..")) return null;
  return s;
}

function unquoteYaml(raw) {
  const s = String(raw ?? "").trim();
  if (s.length >= 2 && ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))) {
    return s.slice(1, -1).replaceAll('\\"', '"').replaceAll("\\\\", "\\");
  }
  return s;
}

function quoteYamlIfNeeded(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return '""';
  if (/[:#"'{}[\],&*?|<>=!%@`]|^\s|\s$/.test(s)) {
    return `"${s.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
  }
  return s;
}

export function parseTemplateMarkdown(raw, fallbackName = "") {
  const text = String(raw ?? "")
    .replace(/^\uFEFF/, "")
    .replaceAll("\r\n", "\n");
  if (!text.startsWith("---\n")) {
    return { name: fallbackName, description: "", command: "", body: text.trim() };
  }
  const end = text.indexOf("\n---", 4);
  if (end < 0) {
    return { name: fallbackName, description: "", command: "", body: text.trim() };
  }
  const head = text.slice(4, end);
  let rest = text.slice(end + 4);
  if (rest.startsWith("\n")) rest = rest.slice(1);
  if (rest.startsWith("\n")) rest = rest.slice(1);
  const meta = { name: fallbackName, description: "", command: "" };
  for (const line of head.split("\n")) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim();
    const val = unquoteYaml(line.slice(colon + 1));
    if (key === "name" || key === "description" || key === "command") meta[key] = val;
  }
  return { ...meta, body: rest.trimEnd() };
}

export function formatTemplateMarkdown({ name, description = "", command, body = "" }) {
  const lines = ["---", `name: ${quoteYamlIfNeeded(name)}`];
  if (String(description).trim()) lines.push(`description: ${quoteYamlIfNeeded(description)}`);
  lines.push(`command: ${quoteYamlIfNeeded(command)}`, "---");
  const cleanBody = String(body ?? "")
    .replaceAll("\r\n", "\n")
    .trim();
  if (cleanBody) lines.push("", cleanBody);
  return `${lines.join("\n")}\n`;
}

export function mergeAgentsList(agents) {
  return [...(agents ?? [])]
    .map((a) => ({
      key: a.key,
      name: a.name || a.key,
      command: Array.isArray(a.run) ? a.run.join(" ") : "",
      installed: Boolean(a.installed),
      icon: a.icon ?? null,
      tint: Boolean(a.tint),
    }))
    .sort((a, b) => Number(b.installed) - Number(a.installed) || a.name.localeCompare(b.name));
}

export async function resolveTemplatesDir(platform = window()?.platform) {
  if (platform === "windows") {
    const res = await exec("powershell", ["-NoProfile", "-Command", "[Environment]::GetFolderPath('ApplicationData')"], { timeout: 5000 }).catch(() => null);
    const detected = String(res?.stdout ?? "")
      .trim()
      .replaceAll("\\", "/");
    const fallback = `${home().replaceAll("\\", "/")}/AppData/Roaming`;
    return `${detected || fallback}/herdr-core/templates`;
  }
  const res = await exec("sh", ["-c", 'printf %s "${XDG_CONFIG_HOME:-$HOME/.config}"'], { timeout: 5000 }).catch(() => null);
  const detected = String(res?.stdout ?? "").trim();
  const fallback = `${home()}/.config`;
  return `${detected || fallback}/herdr-core/templates`;
}

export async function loadAgentsAndTemplates() {
  const platform = window()?.platform;
  const [agentsRaw, tplRes, dir] = await Promise.all([
    knownAgents().catch(() => []),
    hc(["templates", "--json"]).catch(() => null),
    resolveTemplatesDir(platform),
  ]);
  let parsed = [];
  try {
    const json = JSON.parse(String(tplRes?.stdout ?? "{}"));
    if (Array.isArray(json?.templates)) parsed = json.templates;
  } catch {}
  const templates = await Promise.all(
    parsed.map(async (item) => {
      const name = String(item?.name ?? "").trim();
      const filePath = `${dir}/${name}.md`;
      const raw = name ? await readTextFile(filePath).catch(() => null) : null;
      const doc = raw !== null ? parseTemplateMarkdown(raw, name) : { name, description: item.description ?? "", command: item.command ?? "", body: "" };
      return {
        name,
        description: doc.description || String(item?.description ?? ""),
        command: doc.command || String(item?.command ?? ""),
        body: doc.body,
        error: item?.error ? String(item.error) : null,
      };
    }),
  );
  templates.sort((a, b) => a.name.localeCompare(b.name));
  return { dir, agents: mergeAgentsList(agentsRaw), templates };
}

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function utf8Bytes(text) {
  const out = [];
  for (let i = 0; i < text.length; i += 1) {
    let cp = text.codePointAt(i);
    if (cp > 0xffff) i += 1;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return out;
}

function toBase64Utf8(text) {
  const bytes = utf8Bytes(text);
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64_CHARS[(n >> 18) & 63] + B64_CHARS[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64_CHARS[(n >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? B64_CHARS[n & 63] : "=";
  }
  return out;
}

export function saveTemplateFile(dir, name, content, platform = window()?.platform) {
  const b64 = toBase64Utf8(content);
  const target = `${dir}/${name}.md`;
  if (platform === "windows") {
    const winTarget = target.replaceAll("/", "\\").replaceAll("'", "''");
    const script = [
      `$p = '${winTarget}';`,
      "$d = Split-Path -Parent $p;",
      "md $d -Force | Out-Null;",
      `[IO.File]::WriteAllBytes($p, [Convert]::FromBase64String('${b64}'))`,
    ].join(" ");
    return exec("powershell", ["-NoProfile", "-Command", script], { timeout: 8000 });
  }
  const flag = platform === "macos" ? "-D" : "-d";
  return exec("sh", ["-c", `mkdir -p "$1" && printf %s "$2" | base64 ${flag} > "$3"`, "sh", dir, b64, target], { timeout: 8000 });
}

export function deleteTemplateFile(dir, name, platform = window()?.platform) {
  const target = `${dir}/${name}.md`;
  if (platform === "windows") {
    const winTarget = target.replaceAll("/", "\\");
    return exec("powershell", ["-NoProfile", "-Command", `Remove-Item -LiteralPath '${winTarget.replaceAll("'", "''")}' -Force`], { timeout: 5000 });
  }
  return exec("sh", ["-c", 'rm -f "$1"', "sh", target], { timeout: 5000 });
}
