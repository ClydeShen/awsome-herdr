import { readdir } from "fs/promises";
import { appHome, readTextFile } from "herdr";
import { clampPct, parseResetMs, remainingFromUsed } from "./model.js";

function cleanText(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseCustomMeter(item, index) {
  if (!item || typeof item !== "object") return null;
  const rem = item.remainingPct !== undefined ? clampPct(item.remainingPct) : remainingFromUsed(item.usedPct);
  if (rem === null) return null;
  const win = Number(item.windowSeconds);
  return {
    id: String(item.id ?? `m-${index}`),
    label: String(item.label ?? "Quota"),
    remainingPct: rem,
    resetMs: parseResetMs(item.resetAt ?? item.resetMs),
    windowSeconds: win > 0 ? win : null,
  };
}

export function parseCustomUsageFile(raw, fallbackId) {
  let data;
  try {
    data = JSON.parse(String(raw ?? ""));
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || !Array.isArray(data.meters)) return null;
  const meters = data.meters.map((item, i) => parseCustomMeter(item, i)).filter(Boolean);
  if (!meters.length) return null;
  return {
    id: String(data.id ?? fallbackId),
    name: String(data.name ?? fallbackId),
    plan: cleanText(data.plan),
    cacheHitPct: data.cacheHitPct !== undefined ? clampPct(data.cacheHitPct) : null,
    meters,
    note: cleanText(data.note),
  };
}

export async function fetchLocalUsageFiles() {
  const dir = `${appHome()}/data/awsome-statusline/usage`;
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const files = entries.filter((e) => e.isFile() && e.name.endsWith(".json")).map((e) => e.name);
  if (!files.length) return [];
  const loaded = await Promise.all(
    files.map(async (name) => {
      const raw = await readTextFile(`${dir}/${name}`).catch(() => null);
      return raw ? parseCustomUsageFile(raw, name.slice(0, -5)) : null;
    }),
  );
  return loaded.filter(Boolean);
}
