import { exec } from "herdr";
import { parseResetMs, remainingFromFraction } from "./model.js";

function windowSecondsOf(text) {
  const lower = String(text ?? "").toLowerCase();
  if (lower.includes("week") || lower.includes("7d") || lower.includes("7 day")) return 7 * 86400;
  if (lower.includes("5h") || lower.includes("5 hour") || lower.includes("session")) return 5 * 3600;
  return null;
}

function shortGroupLabel(group, bucket) {
  const bName = String(bucket?.name ?? "").trim();
  const gName = String(group?.name ?? "").trim();
  const win = String(bucket?.window ?? "").trim();
  const base = gName || bName || "Quota";
  if (win && !base.toLowerCase().includes(win.toLowerCase())) return `${base} · ${win}`;
  return base;
}

function parseBucket(group, bucket, index) {
  const frac = bucket?.remaining_fraction ?? bucket?.remainingFraction;
  const remainingPct = remainingFromFraction(frac);
  if (remainingPct === null) return null;
  const resetRaw = bucket?.reset_time ?? bucket?.resetTime ?? null;
  return {
    id: String(bucket?.id ?? `${group?.name ?? "g"}-${index}`),
    label: shortGroupLabel(group, bucket),
    remainingPct,
    resetMs: parseResetMs(resetRaw),
    windowSeconds: windowSecondsOf(bucket?.window ?? bucket?.name ?? group?.name),
  };
}

export function parseAntigravityOutput(raw) {
  let data;
  try {
    data = JSON.parse(String(raw ?? ""));
  } catch {
    return null;
  }
  const groups = data?.command?.data?.groups ?? data?.groups;
  if (!Array.isArray(groups)) return null;
  const meters = [];
  for (const group of groups) {
    for (const bucket of group?.buckets ?? []) {
      const meter = parseBucket(group, bucket, meters.length);
      if (meter) meters.push(meter);
    }
  }
  if (!meters.length) return null;
  return { id: "antigravity", name: "Antigravity", plan: null, meters, note: null };
}

export async function fetchAntigravityUsage({ machine = null }) {
  const res = await exec("agy", ["usage", "--json"], { on: machine, timeout: 20000 }).catch(() => null);
  if (!res || res.code !== 0 || !res.stdout?.trim()) return null;
  return parseAntigravityOutput(res.stdout);
}
