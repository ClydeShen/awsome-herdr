import { readTextFile } from "herdr";
import { parseResetMs, remainingFromUsed } from "./model.js";
import { readCodexCacheHit } from "./cache-hit.js";

const DEFAULT_BASE = "https://chatgpt.com/backend-api";

export function parseCodexBaseUrl(tomlText) {
  for (const rawLine of String(tomlText ?? "").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = /^chatgpt_base_url\s*=\s*"([^"]+)"/.exec(trimmed);
    if (!match) continue;
    let url = match[1].trim();
    while (url.endsWith("/")) url = url.slice(0, -1);
    if (url.startsWith("https://")) return url;
  }
  return DEFAULT_BASE;
}

export function parseCodexAuth(raw) {
  let json;
  try {
    json = JSON.parse(String(raw ?? ""));
  } catch {
    return null;
  }
  const tokens = json?.tokens;
  if (!tokens || typeof tokens !== "object") return null;
  const accessToken = typeof tokens.access_token === "string" ? tokens.access_token.trim() : "";
  if (!accessToken) return null;
  const accountId = typeof tokens.account_id === "string" && tokens.account_id.trim() ? tokens.account_id.trim() : null;
  return { accessToken, accountId };
}

function windowLabel(secs, fallback) {
  if (secs > 0 && secs <= 6 * 3600) return `${Math.round(secs / 3600)}h`;
  if (secs >= 6 * 86400 && secs <= 8 * 86400) return "7d";
  if (secs > 0 && secs % 86400 === 0) return `${Math.round(secs / 86400)}d`;
  return fallback;
}

function toMeter(id, win, fallbackLabel) {
  if (!win || typeof win !== "object") return null;
  const remainingPct = remainingFromUsed(win.used_percent);
  if (remainingPct === null) return null;
  const secs = Number(win.limit_window_seconds) || null;
  return {
    id,
    label: windowLabel(secs ?? 0, fallbackLabel),
    remainingPct,
    resetMs: parseResetMs(win.reset_at),
    windowSeconds: secs && secs > 0 ? secs : null,
  };
}

export function parseCodexUsage(body) {
  if (!body || typeof body !== "object") return null;
  const rawPlan = typeof body.plan_type === "string" ? body.plan_type.trim() : "";
  const plan = rawPlan ? rawPlan[0].toUpperCase() + rawPlan.slice(1) : null;
  const meters = [];
  const rl = body.rate_limit;
  if (rl && typeof rl === "object") {
    const primary = toMeter("session", rl.primary_window, "5h");
    const secondary = toMeter("weekly", rl.secondary_window, "7d");
    if (primary) meters.push(primary);
    if (secondary) meters.push(secondary);
  }
  if (!meters.length) return null;
  return { id: "codex", name: "Codex", plan, meters, note: null };
}

export async function fetchCodexUsage({ homeDir, platform = "linux", machine = null }) {
  if (!homeDir) return null;
  const [authRaw, cfgRaw, cacheHitPct] = await Promise.all([
    readTextFile(`${homeDir}/.codex/auth.json`, { on: machine }).catch(() => null),
    readTextFile(`${homeDir}/.codex/config.toml`, { on: machine }).catch(() => null),
    readCodexCacheHit({ platform, machine }).catch(() => null),
  ]);
  if (!authRaw) return null;
  const auth = parseCodexAuth(authRaw);
  if (!auth) return null;
  const base = parseCodexBaseUrl(cfgRaw);
  const headers = { Authorization: `Bearer ${auth.accessToken}`, Accept: "application/json" };
  if (auth.accountId) headers["chatgpt-account-id"] = auth.accountId;
  const res = await fetch(`${base}/wham/usage`, { headers }).catch(() => null);
  if (!res) return { id: "codex", name: "Codex", plan: null, meters: [], cacheHitPct, note: "Offline" };
  if (res.status === 401 || res.status === 403) {
    return { id: "codex", name: "Codex", plan: null, meters: [], cacheHitPct, note: "Run codex to sign in" };
  }
  if (!res.ok) return { id: "codex", name: "Codex", plan: null, meters: [], cacheHitPct, note: `HTTP ${res.status}` };
  const body = await res.json().catch(() => null);
  const report = parseCodexUsage(body);
  return report ? { ...report, cacheHitPct } : null;
}
