import { exec, home, window } from "herdr";
import { fetchAntigravityUsage } from "./antigravity.js";
import { fetchClaudeUsage } from "./claude.js";
import { fetchCodexUsage } from "./codex.js";
import { fetchLocalUsageFiles } from "./local-files.js";

async function resolveHome(machine) {
  if (!machine) return home();
  const res = await exec("sh", ["-c", 'printf %s "$HOME"'], { on: machine, timeout: 5000 }).catch(() => null);
  return res?.code === 0 && res.stdout?.trim() ? res.stdout.trim() : "";
}

export function mergeUsageReports(previous, incoming) {
  const prevById = new Map((previous ?? []).map((r) => [r.id, r]));
  const merged = [];
  for (const next of incoming ?? []) {
    if (!next) continue;
    const prev = prevById.get(next.id);
    if (next.meters.length === 0 && prev?.meters?.length) {
      merged.push({ ...prev, cacheHitPct: next.cacheHitPct ?? prev.cacheHitPct ?? null, note: next.note ?? prev.note });
      continue;
    }
    merged.push(next);
  }
  return merged;
}

export async function fetchAllUsage({ machine = null, previous = [] } = {}) {
  const platform = machine ? "linux" : (window()?.platform ?? "linux");
  const homeDir = await resolveHome(machine);
  const ctx = { homeDir, platform, machine };
  const [agy, claude, codex, custom] = await Promise.all([
    fetchAntigravityUsage(ctx).catch(() => null),
    fetchClaudeUsage(ctx).catch(() => null),
    fetchCodexUsage(ctx).catch(() => null),
    machine ? Promise.resolve([]) : fetchLocalUsageFiles().catch(() => []),
  ]);
  const claudeList = [claude].flat().filter(Boolean);
  const incoming = [...claudeList, codex, agy, ...(custom ?? [])].filter(Boolean);
  return mergeUsageReports(previous, incoming);
}
