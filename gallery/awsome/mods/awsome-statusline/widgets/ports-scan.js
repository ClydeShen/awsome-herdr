import { exec } from "herdr";

const PROCS_MARK = "===PROCS===";
const EPHEMERAL_PORT = 49152;

const SYSTEM_PROCS = new Set([
  "system",
  "idle",
  "registry",
  "svchost",
  "lsass",
  "services",
  "wininit",
  "spoolsv",
  "smss",
  "csrss",
  "winlogon",
  "sshd",
  "msdtc",
  "dashost",
  "searchindexer",
  "controlcenter",
  "rapportd",
  "airplayxpchelper",
  "mdnsresponder",
  "cupsd",
  "avahi-daemon",
  "systemd-resolved",
  "systemd",
  "herdr-app",
  "herdr-core",
]);

const DEV_PROCS = new Set([
  "node",
  "bun",
  "deno",
  "python",
  "python3",
  "py",
  "uvicorn",
  "gunicorn",
  "ruby",
  "java",
  "go",
  "cargo",
  "php",
  "dotnet",
  "vite",
  "esbuild",
  "nginx",
  "caddy",
  "postgres",
  "mysqld",
  "redis-server",
  "mongod",
  "docker-proxy",
  "com.docker.backend",
  "wslrelay",
]);

function baseProcName(raw) {
  return String(raw ?? "")
    .trim()
    .replace(/\.exe$/i, "")
    .toLowerCase();
}

function parseAddressPort(raw) {
  const value = String(raw ?? "").trim();
  const idx = value.lastIndexOf(":");
  if (idx < 0) return null;
  const port = Number(value.slice(idx + 1));
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  const address = value.slice(0, idx).replace(/^\[|\]$/g, "");
  return { address, port };
}

function parseTasklistCsv(text) {
  const map = new Map();
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('"')) continue;
    const match = /^"([^"]+)","(\d+)"/.exec(trimmed);
    if (!match) continue;
    map.set(Number(match[2]), match[1]);
  }
  return map;
}

export function parseWindowsNetstat(output) {
  const [netPart = "", procPart = ""] = String(output ?? "").split(PROCS_MARK);
  const procs = parseTasklistCsv(procPart);
  const out = [];
  for (const line of netPart.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 5 || cols[0].toUpperCase() !== "TCP") continue;
    const foreign = cols[2];
    if (foreign !== "0.0.0.0:0" && foreign !== "[::]:0") continue;
    const parsed = parseAddressPort(cols[1]);
    const pid = Number(cols[cols.length - 1]);
    if (!parsed || !Number.isInteger(pid) || pid <= 0) continue;
    out.push({
      port: parsed.port,
      pid,
      name: procs.get(pid) ?? `pid-${pid}`,
      address: parsed.address,
    });
  }
  return out;
}

export function parseLsofPorts(output) {
  const out = [];
  let pid = null;
  let name = "";
  for (const line of String(output ?? "").split(/\r?\n/)) {
    if (!line) continue;
    const tag = line[0];
    const rest = line.slice(1);
    if (tag === "p") {
      pid = Number(rest);
      name = "";
    } else if (tag === "c") {
      name = rest.trim();
    } else if (tag === "n" && pid) {
      const parsed = parseAddressPort(rest);
      if (parsed) out.push({ port: parsed.port, pid, name: name || `pid-${pid}`, address: parsed.address });
    }
  }
  return out;
}

export function parseSsPorts(output) {
  const out = [];
  for (const line of String(output ?? "").split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 5 || cols[0] !== "LISTEN") continue;
    const parsed = parseAddressPort(cols[3]);
    if (!parsed) continue;
    const tail = cols.slice(5).join(" ");
    const procMatch = /\(\("([^"]+)",pid=(\d+)/.exec(tail);
    const pid = procMatch ? Number(procMatch[2]) : 0;
    const name = procMatch ? procMatch[1] : "unknown";
    if (pid > 0) out.push({ port: parsed.port, pid, name, address: parsed.address });
  }
  return out;
}

export function filterDevPorts(entries) {
  const byKey = new Map();
  for (const item of entries ?? []) {
    if (!item || item.pid <= 4 || item.port <= 0) continue;
    const lower = baseProcName(item.name);
    if (SYSTEM_PROCS.has(lower)) continue;
    if (item.port >= EPHEMERAL_PORT && !DEV_PROCS.has(lower)) continue;
    const key = `${item.port}:${item.pid}`;
    const prev = byKey.get(key);
    if (!prev || (prev.address === "::" && item.address !== "::")) {
      byKey.set(key, {
        port: item.port,
        pid: item.pid,
        name: String(item.name).replace(/\.exe$/i, ""),
        address: item.address,
        url: `http://localhost:${item.port}`,
      });
    }
  }
  return [...byKey.values()].sort((a, b) => a.port - b.port || a.pid - b.pid);
}

export function portScanCommand(platform) {
  if (platform === "windows") {
    return {
      program: "cmd",
      args: ["/c", `netstat -ano -p tcp & netstat -ano -p tcpv6 & echo ${PROCS_MARK} & tasklist /fo csv /nh`],
    };
  }
  if (platform === "macos") {
    return { program: "sh", args: ["-c", "lsof -nP -iTCP -sTCP:LISTEN -F pcn 2>/dev/null || true"] };
  }
  return {
    program: "sh",
    args: ["-c", "ss -H -ltnp 2>/dev/null || lsof -nP -iTCP -sTCP:LISTEN -F pcn 2>/dev/null || true"],
  };
}

export function killPortCommand(pid, platform) {
  const safePid = Number(pid);
  if (!Number.isInteger(safePid) || safePid <= 4) return null;
  if (platform === "windows") {
    return { program: "taskkill", args: ["/PID", String(safePid), "/T", "/F"] };
  }
  return {
    program: "sh",
    args: ["-c", 'kill -TERM "$1" 2>/dev/null; sleep 0.3; kill -0 "$1" 2>/dev/null && kill -KILL "$1" 2>/dev/null; exit 0', "_", String(safePid)],
  };
}

export function openUrlCommand(url, platform) {
  if (platform === "windows") return { program: "cmd", args: ["/c", "start", "", url] };
  if (platform === "macos") return { program: "open", args: [url] };
  return { program: "xdg-open", args: [url] };
}

export function parsePortOutput(output, platform) {
  if (platform === "windows") return filterDevPorts(parseWindowsNetstat(output));
  if (platform === "macos") return filterDevPorts(parseLsofPorts(output));
  const ss = parseSsPorts(output);
  return filterDevPorts(ss.length ? ss : parseLsofPorts(output));
}

export async function scanListeningPorts(platform, on = null) {
  const cmd = portScanCommand(platform);
  const res = await exec(cmd.program, cmd.args, { on, timeout: 10000 }).catch(() => null);
  if (!res || res.code !== 0) return [];
  return parsePortOutput(res.stdout, platform);
}

export async function killListeningPort(pid, platform, on = null) {
  const cmd = killPortCommand(pid, platform);
  if (!cmd) return { ok: false, error: "Invalid process id" };
  const res = await exec(cmd.program, cmd.args, { on, timeout: 10000 }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
  if (res.code === 0) return { ok: true, error: null };
  return { ok: false, error: (res.stderr || res.stdout || "Process could not be stopped").trim() };
}

export function formatPortsChip(ports) {
  const list = Array.isArray(ports) ? ports : [];
  if (list.length === 0) {
    return { text: "", tip: "No listening ports" };
  }
  if (list.length === 1) {
    const p = list[0];
    return { text: `:${p.port}`, tip: `:${p.port} (${p.name})` };
  }
  const summary = list
    .slice(0, 5)
    .map((p) => `:${p.port} (${p.name})`)
    .join(", ");
  const extra = list.length > 5 ? ` +${list.length - 5} more` : "";
  return { text: `${list.length} ports`, tip: `${summary}${extra}` };
}
