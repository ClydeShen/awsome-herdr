import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: "usage-test:herdr", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "usage-test:herdr") {
      return {
        format: "module",
        source: [
          'export const appHome = () => "";',
          'export const home = () => "";',
          'export const window = () => ({ platform: "windows", active: true });',
          "export const readTextFile = async () => null;",
          'export const exec = async () => ({ code: 1, stdout: "", stderr: "" });',
        ].join("\n"),
        shortCircuit: true,
      };
    }
    return next(url, context);
  },
});

const { computePace, formatResetCountdown, formatUsageChip, meterToneKey, selectBarUsageItems, togglePinned } =
  await import("../../mods/awsome-statusline/widgets/usage/model.js");
const { parseAntigravityOutput } = await import("../../mods/awsome-statusline/widgets/usage/antigravity.js");
const { parseCodexAuth, parseCodexBaseUrl, parseCodexUsage } = await import("../../mods/awsome-statusline/widgets/usage/codex.js");
const { parseClaudeCredentials, parseClaudeSwapOutput, parseClaudeUsage } = await import("../../mods/awsome-statusline/widgets/usage/claude.js");
const { parseCustomUsageFile } = await import("../../mods/awsome-statusline/widgets/usage/local-files.js");
const { cacheToneKey, parseClaudeCacheHit, parseCodexCacheHit } = await import("../../mods/awsome-statusline/widgets/usage/cache-hit.js");
const { mergeUsageReports } = await import("../../mods/awsome-statusline/widgets/usage/providers.js");

test("formatResetCountdown and computePace calculate countdowns and burn pace", () => {
  const now = 1_700_000_000_000;
  assert.equal(formatResetCountdown(now + 30_000, now), "<1m");
  assert.equal(formatResetCountdown(now + 45 * 60_000, now), "45m");
  assert.equal(formatResetCountdown(now + (2 * 60 + 14) * 60_000, now), "2h 14m");
  assert.equal(formatResetCountdown(now + (2 * 24 + 5) * 3600_000, now), "2d 5h");

  const fiveH = 5 * 3600;
  assert.equal(computePace({ remainingPct: 40, windowSeconds: fiveH, resetMs: now + 4 * 3600_000 }, now), "fast");
  assert.equal(computePace({ remainingPct: 85, windowSeconds: fiveH, resetMs: now + 4 * 3600_000 }, now), null);
});

test("formatUsageChip picks lowest unpinned bucket, respects pinned checkboxes, and supports bar/percent/compact styles", () => {
  assert.equal(formatUsageChip([]).text, "");
  const reports = [
    { id: "claude", name: "Claude", cacheHitPct: 88, meters: [{ label: "5h", remainingPct: 62 }] },
    { id: "codex", name: "Codex", meters: [{ label: "5h", remainingPct: 88 }] },
  ];
  const healthy = formatUsageChip(reports);
  assert.equal(healthy.style, "bar");
  assert.equal(healthy.explicit, false);
  assert.equal(healthy.items.length, 1);
  assert.equal(healthy.items[0].id, "claude");
  assert.equal(healthy.text, "62%");
  assert.equal(healthy.pin, false);
  assert.equal(healthy.tip, "Claude 62% (Cache 88%) · Codex 88%");

  const pinned = togglePinned([], "codex");
  const pinnedBar = formatUsageChip(reports, { style: "bar", pinned });
  assert.equal(pinnedBar.explicit, true);
  assert.deepEqual(
    pinnedBar.items.map((i) => i.id),
    ["codex"],
  );
  assert.ok(pinnedBar.customWidth > 50);

  const pinnedBoth = togglePinned(pinned, "claude");
  const pinnedPct = formatUsageChip(reports, { style: "percent", pinned: pinnedBoth });
  assert.equal(pinnedPct.text, "Claude 62% · Codex 88%");

  const compact = formatUsageChip(reports, { style: "compact", pinned: pinnedBoth });
  assert.equal(compact.text, "62%");

  const picked = selectBarUsageItems(reports, ["codex"]);
  assert.equal(picked.explicit, true);
  assert.equal(picked.items[0].shortName, "Codex");

  const critical = formatUsageChip([{ id: "claude", name: "Claude", meters: [{ label: "5h", remainingPct: 12 }] }]);
  assert.equal(critical.text, "12%");
  assert.equal(critical.pin, true);
  assert.equal(critical.tone, "blocked");
  assert.equal(meterToneKey(12), "ansi1");
  assert.equal(meterToneKey(25), "ansi3");
  assert.equal(meterToneKey(75), "ansi2");
});

test("parseAntigravityOutput parses official agy usage --json payloads and skips disabled buckets", () => {
  const raw = JSON.stringify({
    command: {
      name: "usage",
      data: {
        groups: [
          {
            name: "Gemini Models",
            buckets: [
              { id: "g1", name: "Weekly", window: "weekly", remaining_fraction: 0.34, reset_time: "2026-12-28T01:37:28Z" },
              { id: "g2", name: "5h", window: "5h", remaining_fraction: 0.88, reset_time: "2026-12-24T04:30:02Z" },
            ],
          },
          {
            name: "Claude and GPT models",
            buckets: [
              { id: "c1", name: "Weekly", window: "weekly", remaining_fraction: 0, reset_time: "2026-12-25T19:55:05Z" },
              { id: "c2", name: "5h", window: "5h", disabled: true, remaining_fraction: 1 },
            ],
          },
        ],
      },
    },
  });
  const report = parseAntigravityOutput(raw);
  assert.equal(report?.id, "antigravity");
  assert.equal(report?.meters.length, 3);
  assert.equal(report?.meters[0].group, "Gemini Models");
  assert.equal(report?.meters[0].remainingPct, 34);
  assert.equal(report?.meters[0].windowSeconds, 7 * 86400);
  assert.equal(report?.meters[1].remainingPct, 88);
  assert.equal(report?.meters[1].windowSeconds, 5 * 3600);
  assert.equal(report?.meters[2].group, "Claude and GPT models");
  assert.equal(report?.meters[2].remainingPct, 0);

  const pinnedBar = formatUsageChip([report], { style: "bar", pinned: ["antigravity"] });
  assert.equal(pinnedBar.explicit, true);
  assert.deepEqual(
    pinnedBar.items.map((i) => ({ shortName: i.shortName, remainingPct: i.remainingPct })),
    [
      { shortName: "AGY Gem", remainingPct: 34 },
      { shortName: "AGY Cld", remainingPct: 0 },
    ],
  );
  const pinnedPct = formatUsageChip([report], { style: "percent", pinned: ["antigravity"] });
  assert.equal(pinnedPct.text, "AGY Gem 34% · AGY Cld 0%");
  assert.equal(pinnedPct.tip, "Antigravity (Gem 34% · Cld 0%)");
});

test("codex parsers handle auth, config.toml base URL, and wham/usage payload", () => {
  assert.deepEqual(parseCodexAuth(JSON.stringify({ tokens: { access_token: "tok", account_id: "acc1" } })), {
    accessToken: "tok",
    accountId: "acc1",
  });
  assert.equal(parseCodexAuth(JSON.stringify({ OPENAI_API_KEY: "sk-1" })), null);

  assert.equal(
    parseCodexBaseUrl('# chatgpt_base_url = "https://ignored.example"\nchatgpt_base_url = "https://proxy.example/api/"'),
    "https://proxy.example/api",
  );
  assert.equal(parseCodexBaseUrl('chatgpt_base_url = "http://insecure.example"'), "https://chatgpt.com/backend-api");

  const report = parseCodexUsage({
    plan_type: "plus",
    rate_limit: {
      primary_window: { used_percent: 22, limit_window_seconds: 18000, reset_at: 1_766_400_000 },
      secondary_window: { used_percent: 15, limit_window_seconds: 604800, reset_at: 1_766_900_000 },
    },
  });
  assert.equal(report?.plan, "Plus");
  assert.equal(report?.meters[0].remainingPct, 78);
  assert.equal(report?.meters[0].label, "5h");
  assert.equal(report?.meters[1].remainingPct, 85);
  assert.equal(report?.meters[1].label, "7d");
});

test("claude parsers validate OAuth credentials expiry and parse 5h/7d utilization", () => {
  const creds = parseClaudeCredentials(
    JSON.stringify({ claudeAiOauth: { accessToken: "oat-1", expiresAt: 2_000_000_000_000, subscriptionType: "max" } }),
    1_900_000_000_000,
  );
  assert.equal(creds?.plan, "Max");
  assert.equal(creds?.expired, false);

  const expired = parseClaudeCredentials(JSON.stringify({ claudeAiOauth: { accessToken: "oat-1", expiresAt: 1_900_000_030_000 } }), 1_900_000_000_000);
  assert.equal(expired?.expired, true);

  const report = parseClaudeUsage(
    {
      five_hour: { utilization: 34.4, resets_at: "2026-12-22T07:00:00Z" },
      seven_day: { utilization: 18.2, resets_at: "2026-12-28T00:00:00Z" },
    },
    "Max",
  );
  assert.equal(report?.plan, "Max");
  assert.equal(report?.meters[0].remainingPct, 66);
  assert.equal(report?.meters[1].remainingPct, 82);
});

test("custom local usage files and mergeUsageReports preserve last known meters on transient errors", () => {
  const custom = parseCustomUsageFile(
    JSON.stringify({ name: "Custom Agent", plan: "Pro", meters: [{ label: "Daily", usedPct: 30, resetAt: "2026-12-23T00:00:00Z" }] }),
    "custom",
  );
  assert.equal(custom?.name, "Custom Agent");
  assert.equal(custom?.meters[0].remainingPct, 70);

  const prev = [{ id: "claude", name: "Claude", plan: "Max", meters: [{ id: "session", label: "5h", remainingPct: 65 }], note: null }];
  const merged = mergeUsageReports(prev, [{ id: "claude", name: "Claude", plan: "Max", meters: [], cacheHitPct: 84, note: "Offline" }]);
  assert.equal(merged[0].meters[0].remainingPct, 65);
  assert.equal(merged[0].cacheHitPct, 84);
  assert.equal(merged[0].note, "Offline");
});

test("cache-hit parsers compute Claude and Codex prompt cache hit rates accurately", () => {
  const claudeLog = [
    JSON.stringify({ message: { usage: { input_tokens: 100, cache_read_input_tokens: 800, cache_creation_input_tokens: 100 } } }),
    JSON.stringify({ message: { usage: { input_tokens: 50, cache_read_input_tokens: 950, cache_creation_input_tokens: 0 } } }),
  ].join("\n");
  assert.equal(parseClaudeCacheHit(claudeLog), 88);

  const codexLog = [
    JSON.stringify({ payload: { type: "token_count", info: { total_token_usage: { input_tokens: 1000, cached_input_tokens: 600 } } } }),
    JSON.stringify({ payload: { type: "token_count", info: { total_token_usage: { input_tokens: 2000, cached_input_tokens: 1500 } } } }),
  ].join("\n");
  assert.equal(parseCodexCacheHit(codexLog), 75);

  assert.equal(cacheToneKey(85), "ansi2");
  assert.equal(cacheToneKey(55), "ansi3");
  assert.equal(cacheToneKey(20), "ansi1");
});

test("parseClaudeSwapOutput produces independent reports per claude-swap account", () => {
  const raw = JSON.stringify({
    accounts: [
      {
        number: 1,
        email: "alice@example.com",
        active: true,
        usageStatus: "ok",
        plan: { label: "Pro" },
        usage: {
          fiveHour: { pct: 0, resetsAt: "2026-12-24T03:10:00Z" },
          sevenDay: { pct: 34, resetsAt: "2026-12-28T19:00:00Z" },
        },
      },
      {
        number: 4,
        email: "bob@example.com",
        active: false,
        usageStatus: "ok",
        plan: { label: "Pro" },
        usage: {
          fiveHour: { pct: 0 },
          sevenDay: { pct: 1, resetsAt: "2026-12-28T12:00:00Z" },
        },
      },
    ],
  });
  const reports = parseClaudeSwapOutput(raw, 88);
  assert.equal(reports.length, 2);
  assert.equal(reports[0].id, "claude-1");
  assert.equal(reports[0].name, "Claude · alice");
  assert.equal(reports[0].shortName, "Cld #1");
  assert.equal(reports[0].plan, "Pro · Active");
  assert.equal(reports[0].cacheHitPct, 88);
  assert.equal(reports[0].meters[1].remainingPct, 66);
  assert.equal(reports[1].id, "claude-4");
  assert.equal(reports[1].name, "Claude · bob");
  assert.equal(reports[1].shortName, "Cld #4");
  assert.equal(reports[1].cacheHitPct, null);
  assert.equal(reports[1].meters[1].remainingPct, 99);

  const chip = formatUsageChip(reports, { style: "percent", pinned: ["claude-1", "claude-4"] });
  assert.equal(chip.text, "Cld #1 66% · Cld #4 99%");
});
