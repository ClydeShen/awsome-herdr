const SHORT_NAMES = {
  antigravity: "AGY",
  claude: "Claude",
  codex: "Codex",
};

export function clampPct(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function remainingFromUsed(usedPct) {
  const used = clampPct(usedPct);
  return used === null ? null : 100 - used;
}

export function remainingFromFraction(fraction) {
  const num = Number(fraction);
  if (!Number.isFinite(num)) return null;
  return clampPct(num * 100);
}

export function parseResetMs(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    return value > 1e12 ? value : value * 1000;
  }
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function formatResetCountdown(resetMs, now = Date.now()) {
  if (!resetMs || !Number.isFinite(resetMs)) return "";
  const diffSec = Math.max(0, Math.round((resetMs - now) / 1000));
  if (diffSec < 60) return "<1m";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins ? `${hours}h ${remMins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours ? `${days}d ${remHours}h` : `${days}d`;
}

export function computePace(meter, now = Date.now()) {
  const rem = clampPct(meter?.remainingPct);
  const winSec = Number(meter?.windowSeconds);
  const resetMs = meter?.resetMs;
  if (rem === null || !Number.isFinite(winSec) || winSec <= 0 || !resetMs) return null;
  const usedPct = 100 - rem;
  if (usedPct <= 0) return null;
  const remainingMs = resetMs - now;
  const totalMs = winSec * 1000;
  if (remainingMs <= 0 || remainingMs >= totalMs) return null;
  const elapsedPct = ((totalMs - remainingMs) / totalMs) * 100;
  const delta = usedPct - elapsedPct;
  if (delta >= 20) return "fast";
  if (delta >= 10) return "warm";
  return null;
}

export function meterToneKey(remainingPct) {
  const rem = clampPct(remainingPct);
  if (rem === null) return "dim";
  if (rem < 15) return "ansi1";
  if (rem < 35) return "ansi3";
  return "ansi2";
}

export function chipToneKey(remainingPct) {
  const rem = clampPct(remainingPct);
  if (rem === null) return null;
  if (rem < 15) return "blocked";
  if (rem < 30) return "working";
  return null;
}

export function normalizePinned(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id) => typeof id === "string" && id.length > 0))];
}

export function togglePinned(list, id) {
  const base = normalizePinned(list);
  return base.includes(id) ? base.filter((k) => k !== id) : [...base, id];
}

function lowestMeter(meters) {
  let lowest = null;
  for (const meter of meters ?? []) {
    const rem = clampPct(meter?.remainingPct);
    if (rem === null) continue;
    if (!lowest || rem < lowest.remainingPct) {
      lowest = { remainingPct: rem, resetMs: meter.resetMs ?? null, label: meter.label };
    }
  }
  return lowest;
}

function shortGroupAlias(groupName) {
  const text = String(groupName ?? "").trim();
  if (/gemini/i.test(text)) return "Gem";
  if (/claude/i.test(text)) return "Cld";
  return text.split(/\s+/)[0] || "Quota";
}

function summarizeReport(report) {
  const lowest = lowestMeter(report?.meters);
  if (!lowest) return null;
  return {
    id: report.id,
    name: report.name,
    shortName: report.shortName ?? SHORT_NAMES[report.id] ?? report.name,
    remainingPct: lowest.remainingPct,
    resetMs: lowest.resetMs,
    cacheHitPct: report.cacheHitPct ?? null,
  };
}

function summarizeReportGroups(report) {
  const groups = new Map();
  for (const meter of report?.meters ?? []) {
    const key = typeof meter?.group === "string" ? meter.group.trim() : "";
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(meter);
  }
  if (groups.size < 2) {
    const single = summarizeReport(report);
    return single ? [single] : [];
  }
  const baseShort = report.shortName ?? SHORT_NAMES[report.id] ?? report.name;
  const items = [];
  for (const [groupName, meters] of groups.entries()) {
    const lowest = lowestMeter(meters);
    if (!lowest) continue;
    const alias = shortGroupAlias(groupName);
    items.push({
      id: `${report.id}:${alias}`,
      reportId: report.id,
      name: `${report.name} · ${alias}`,
      shortName: `${baseShort} ${alias}`,
      alias,
      remainingPct: lowest.remainingPct,
      resetMs: lowest.resetMs,
      cacheHitPct: report.cacheHitPct ?? null,
    });
  }
  return items.length ? items : [summarizeReport(report)].filter(Boolean);
}

export function selectBarUsageItems(reports, pinnedIds = []) {
  const validReports = (reports ?? []).filter((r) => summarizeReport(r));
  if (!validReports.length) return { items: [], explicit: false };
  const pinnedSet = new Set(normalizePinned(pinnedIds));
  const pickedReports = validReports.filter((r) => pinnedSet.has(r.id));
  if (pickedReports.length) {
    return { items: pickedReports.flatMap(summarizeReportGroups), explicit: true };
  }
  const summarized = validReports.map(summarizeReport).filter(Boolean);
  const tightest = summarized.reduce((best, cur) => (cur.remainingPct < best.remainingPct ? cur : best), summarized[0]);
  return { items: [tightest], explicit: false };
}

function estimateBarWidth(items, explicit, style) {
  const iconW = 13 + 6;
  if (style === "compact") return iconW + 28;
  if (style === "percent") {
    const label = explicit ? items.map((i) => `${i.shortName} ${i.remainingPct}%`).join(" · ") : `${items[0].remainingPct}%`;
    return Math.round(iconW + label.length * 6.6);
  }
  const perItem = items.reduce((sum, item) => {
    const nameW = explicit ? item.shortName.length * 6.4 + 5 : 0;
    const barW = explicit ? 36 : 44;
    return sum + nameW + barW + 5 + 26;
  }, 0);
  return Math.round(iconW + perItem + Math.max(0, items.length - 1) * 10);
}

export function formatUsageChip(reports, options = {}) {
  const style = ["bar", "percent", "compact"].includes(options.style) ? options.style : "bar";
  const { items, explicit } = selectBarUsageItems(reports, options.pinned);
  if (!items.length) {
    return { items: [], explicit: false, style, text: "", active: false, pin: false, tone: null, tip: "Agent usage", customWidth: null };
  }
  const lowestPct = Math.min(...items.map((i) => i.remainingPct));
  const tip = (reports ?? [])
    .map((r) => {
      const sum = summarizeReport(r);
      if (!sum) return "";
      const groups = summarizeReportGroups(r);
      const groupText = groups.map((g) => `${g.alias} ${g.remainingPct}%`).join(" · ");
      const val = groups.length > 1 ? `${r.name} (${groupText})` : `${r.name} ${sum.remainingPct}%`;
      return sum.cacheHitPct === null ? val : `${val} (Cache ${sum.cacheHitPct}%)`;
    })
    .filter(Boolean)
    .join(" · ");
  let text = `${lowestPct}%`;
  if (style === "percent" && explicit) {
    text = items.map((i) => `${i.shortName} ${i.remainingPct}%`).join(" · ");
  }
  return {
    items,
    explicit,
    style,
    text,
    active: true,
    pin: lowestPct < 20,
    tone: chipToneKey(lowestPct),
    tip,
    customWidth: estimateBarWidth(items, explicit, style),
  };
}
