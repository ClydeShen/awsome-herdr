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

const SWAP_WINDOWS = [
  ["fiveHour", "session", "5h", H5],
  ["sevenDay", "weekly", "7d", D7],
  ["sevenDaySonnet", "weekly_sonnet", "7d · Sonnet", D7],
  ["sevenDayOpus", "weekly_opus", "7d · Opus", D7],
];

function swapTag(account) {
  const alias = typeof account?.alias === "string" ? account.alias.trim() : "";
  if (alias) return alias;
  const email = typeof account?.email === "string" ? account.email.trim() : "";
  const local = email.includes("@") ? email.split("@")[0] : email;
  return local || `#${account?.number ?? "?"}`;
}

function swapMeters(usage) {
  const meters = [];
  for (const [key, id, label, windowSeconds] of SWAP_WINDOWS) {
    const win = usage?.[key];
    if (!win || typeof win !== "object") continue;
    const remainingPct = remainingFromUsed(win.pct);
    if (remainingPct === null) continue;
    meters.push({ id, label, remainingPct, resetMs: parseResetMs(win.resetsAt), windowSeconds });
  }
  return meters;
}

export function parseClaudeSwapOutput(raw, cacheHitPct = null) {
  let json;
  try {
    json = JSON.parse(String(raw ?? ""));
  } catch {
    return [];
  }
  const accounts = json?.accounts;
  if (!Array.isArray(accounts) || !accounts.length) return [];
  const multi = accounts.length > 1;
  return accounts.map((acc) => {
    const tag = swapTag(acc);
    const num = acc?.number ?? tag;
    const planLabel = prettyPlan(acc?.plan?.label);
    const plan = acc?.active && multi ? [planLabel, "Active"].filter(Boolean).join(" · ") : planLabel;
    const meters = swapMeters(acc?.usage);
    const note = !meters.length && acc?.usageStatus && acc.usageStatus !== "ok" ? String(acc.usageStatus) : null;
    const shortTag = acc?.alias ? tag : `#${num}`;
    return {
      id: multi ? `claude-${num}` : "claude",
      name: multi ? `Claude · ${tag}` : "Claude",
      shortName: multi ? `Cld ${shortTag}` : "Claude",
      plan,
      meters,
      cacheHitPct: acc?.active ? cacheHitPct : null,
      note,
    };
  });
}

async function fetchClaudeSingle({ homeDir, platform, machine, cacheHitPct }) {
  let raw = homeDir ? await readTextFile(`${homeDir}/.claude/.credentials.json`, { on: machine }).catch(() => null) : null;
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

export async function fetchClaudeUsage({ homeDir, platform = "linux", machine = null }) {
  const [swapRes, cacheHitPct] = await Promise.all([
    exec("claude-swap", ["list", "--json"], { on: machine, timeout: 15000 }).catch(() => null),
    readClaudeCacheHit({ platform, machine }).catch(() => null),
  ]);
  if (swapRes?.code === 0 && swapRes.stdout?.trim()) {
    const reports = parseClaudeSwapOutput(swapRes.stdout, cacheHitPct);
    if (reports.length) return reports;
  }
  return fetchClaudeSingle({ homeDir, platform, machine, cacheHitPct });
}
