import { exec } from "herdr";

export function parseClaudeCacheHit(jsonlText) {
  let read = 0;
  let total = 0;
  for (const line of String(jsonlText ?? "").split(/\r?\n/)) {
    if (!line.includes("cache_read_input_tokens") && !line.includes("input_tokens")) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    const u = obj?.message?.usage;
    if (!u || typeof u !== "object") continue;
    const inp = Number(u.input_tokens) || 0;
    const cr = Number(u.cache_read_input_tokens) || 0;
    const cc = Number(u.cache_creation_input_tokens) || 0;
    const sum = inp + cr + cc;
    if (sum <= 0) continue;
    read += cr;
    total += sum;
  }
  if (total <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((read / total) * 100)));
}

export function parseCodexCacheHit(jsonlText) {
  let lastRead = 0;
  let lastTotal = 0;
  for (const line of String(jsonlText ?? "").split(/\r?\n/)) {
    if (!line.includes("token_count")) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    const payload = obj?.payload;
    if (payload?.type !== "token_count") continue;
    const tu = payload?.info?.total_token_usage ?? payload?.info?.last_token_usage;
    if (!tu || typeof tu !== "object") continue;
    const inp = Number(tu.input_tokens) || 0;
    const cached = Number(tu.cached_input_tokens) || 0;
    if (inp <= 0) continue;
    lastTotal = inp;
    lastRead = Math.min(cached, inp);
  }
  if (lastTotal <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((lastRead / lastTotal) * 100)));
}

export function cacheToneKey(pct) {
  if (pct === null || pct === undefined) return "dim";
  if (pct < 40) return "ansi1";
  if (pct < 70) return "ansi3";
  return "ansi2";
}

async function readWindowsTail(subpath) {
  const script = `$root = Join-Path $HOME '${subpath}'; if (Test-Path -LiteralPath $root) { $cut = (Get-Date).AddHours(-24); Get-ChildItem -LiteralPath $root -Recurse -Filter '*.jsonl' -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -ge $cut } | Sort-Object LastWriteTime -Descending | Select-Object -First 2 | ForEach-Object { Get-Content -LiteralPath $_.FullName -Tail 120 -ErrorAction SilentlyContinue } }`;
  const res = await exec("powershell", ["-NoProfile", "-Command", script], { timeout: 8000 }).catch(() => null);
  return res?.code === 0 ? res.stdout : "";
}

async function readPosixTail(pattern, machine) {
  const cmd = `for f in $(ls -t ${pattern} 2>/dev/null | head -n 2); do tail -n 120 "$f" 2>/dev/null; done`;
  const res = await exec("sh", ["-c", cmd], { on: machine, timeout: 6000 }).catch(() => null);
  return res?.code === 0 ? res.stdout : "";
}

export async function readClaudeCacheHit({ platform = "linux", machine = null }) {
  const text =
    !machine && platform === "windows" ? await readWindowsTail(".claude\\projects") : await readPosixTail('"$HOME"/.claude/projects/*/*.jsonl', machine);
  return parseClaudeCacheHit(text);
}

export async function readCodexCacheHit({ platform = "linux", machine = null }) {
  const text =
    !machine && platform === "windows"
      ? await readWindowsTail(".codex\\sessions")
      : await readPosixTail('"$HOME"/.codex/sessions/*/*/*/*.jsonl "$HOME"/.codex/sessions/*.jsonl', machine);
  return parseCodexCacheHit(text);
}
