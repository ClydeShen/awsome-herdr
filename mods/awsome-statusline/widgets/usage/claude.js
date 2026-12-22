import { exec, readTextFile } from "herdr";
import { parseResetMs, remainingFromUsed } from "./model.js";
import { readClaudeCacheHit } from "./cache-hit.js";

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const H5 = 5 * 3600;
const D7 = 7 * 86400;

const WINDOWS = [
  ["five_hour", "session", "5h", H5],
  ["seven_day", "weekly", "7d", D7],
  ["seven_day_sonnet", "weekly_sonnet", "7d · Sonnet", D7],
  ["seven_day_opus", "weekly_opus", "7d · Opus", D7],
];

function prettyPlan(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  return s[0].toUpperCase() + s.slice(1).toLowerCase();
}

export function parseClaudeCredentials(raw, nowMs = Date.now()) {
  let json;
  try {
    json = JSON.parse(String(raw ?? ""));
  } catch {
    return null;
  }
  const oauth = json?.claudeAiOauth;
  if (!oauth || typeof oauth !== "object") return null;
  const accessToken = typeof oauth.accessToken === "string" ? oauth.accessToken.trim() : "";
  if (!accessToken) return null;
  const expiresAt = Number(oauth.expiresAt);
  const expired = Number.isFinite(expiresAt) && expiresAt > 0 && expiresAt - 60_000 <= nowMs;
  return {
    accessToken,
    expired,
    plan: prettyPlan(oauth.subscriptionType),
  };
}

export function parseClaudeUsage(body, plan = null) {
  if (!body || typeof body !== "object") return null;
  const meters = [];
  for (const [key, id, label, windowSeconds] of WINDOWS) {
    const win = body[key];
    if (!win || typeof win !== "object") continue;
    const remainingPct = remainingFromUsed(win.utilization);
    if (remainingPct === null) continue;
    meters.push({
      id,
      label,
      remainingPct,
      resetMs: parseResetMs(win.resets_at),
      windowSeconds,
    });
  }
  if (!meters.length) return null;
  return { id: "claude", name: "Claude", plan, meters, note: null };
}

async function readMacKeychain() {
  const res = await exec("security", ["find-generic-password", "-s", "Claude Code-credentials", "-w"], { timeout: 5000 }).catch(() => null);
  if (!res || res.code !== 0 || !res.stdout?.trim()) return null;
  return res.stdout.trim();
}

export async function fetchClaudeUsage({ homeDir, platform = "linux", machine = null }) {
  const [credRaw, cacheHitPct] = await Promise.all([
    homeDir ? readTextFile(`${homeDir}/.claude/.credentials.json`, { on: machine }).catch(() => null) : Promise.resolve(null),
    readClaudeCacheHit({ platform, machine }).catch(() => null),
  ]);
  let raw = credRaw;
  if (!raw && !machine && platform === "macos") raw = await readMacKeychain();
  if (!raw) return null;
  const creds = parseClaudeCredentials(raw);
  if (!creds) return null;
  if (creds.expired) {
    return { id: "claude", name: "Claude", plan: creds.plan, meters: [], cacheHitPct, note: "Run claude to refresh" };
  }
  const res = await fetch(USAGE_URL, {
    headers: {
      Authorization: `Bearer ${creds.accessToken}`,
      "anthropic-beta": "oauth-2025-04-20",
      "anthropic-version": "2023-06-01",
      Accept: "application/json",
    },
  }).catch(() => null);
  if (!res) return { id: "claude", name: "Claude", plan: creds.plan, meters: [], cacheHitPct, note: "Offline" };
  if (res.status === 401 || res.status === 403) {
    return { id: "claude", name: "Claude", plan: creds.plan, meters: [], cacheHitPct, note: "Run claude to refresh" };
  }
  if (res.status === 429) {
    return { id: "claude", name: "Claude", plan: creds.plan, meters: [], cacheHitPct, note: "Rate limited" };
  }
  if (!res.ok) return { id: "claude", name: "Claude", plan: creds.plan, meters: [], cacheHitPct, note: `HTTP ${res.status}` };
  const body = await res.json().catch(() => null);
  const report = parseClaudeUsage(body, creds.plan);
  return report ? { ...report, cacheHitPct } : null;
}
