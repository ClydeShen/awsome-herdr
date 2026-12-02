import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const STUB_SOURCE = [
  "export const herdrMock = {",
  '  appHome: () => "/app-home",',
  "  readTextFile: async () => null,",
  "};",
  "export const appHome = () => herdrMock.appHome();",
  "export const readTextFile = (path) => herdrMock.readTextFile(path);",
].join("\n");

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: "herdr:stub", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "herdr:stub") return { format: "module", source: STUB_SOURCE, shortCircuit: true };
    return next(url, context);
  },
});

const { herdrMock } = await import("herdr");
const { duration, size, mergeSettings, loadSettings } = await import("../../mods/awsome-viewer/settings.js");

test("duration parses units, numbers, allowZero, and invalid fallbacks", () => {
  assert.equal(duration("0ms", 500), 500);
  assert.equal(duration("0ms", 500, { allowZero: true }), 0);
  assert.equal(duration(0, 500), 500);
  assert.equal(duration(0, 500, { allowZero: true }), 0);
  assert.equal(duration("250ms", 100), 250);
  assert.equal(duration("2.5s", 100), 2500);
  assert.equal(duration("1m", 100), 60000);
  assert.equal(duration("2h", 100), 7200000);
  assert.equal(duration(125, 100), 125);
  assert.equal(duration(-10, 100), 100);
  assert.equal(duration("invalid", 100), 100);
  assert.equal(duration(null, 100), 100);
});

test("size parses B, KB, MB, numeric values, and invalid fallbacks", () => {
  assert.equal(size("512B", 64), 512);
  assert.equal(size("2kb", 64), 2048);
  assert.equal(size("1.5MB", 64), 1572864);
  assert.equal(size(0, 64), 0);
  assert.equal(size(4096, 64), 4096);
  assert.equal(size(-1, 64), 64);
  assert.equal(size("10GB", 64), 64);
  assert.equal(size("bad", 64), 64);
  assert.equal(size(undefined, 64), 64);
});

test("mergeSettings merges nested objects, validates types and arrays, and reports unknown keys", () => {
  const defaults = {
    delay: "200ms",
    enabled: true,
    items: ["a"],
    nested: { count: 1, label: "x" },
  };
  const problems = [];
  const merged = mergeSettings(
    defaults,
    {
      delay: 300,
      enabled: "yes",
      items: ["b", "c"],
      nested: { count: 5, extra: true },
      unknown: 42,
    },
    problems,
  );

  assert.deepEqual(merged, {
    delay: 300,
    enabled: true,
    items: ["b", "c"],
    nested: { count: 5, label: "x" },
  });
  assert.deepEqual(problems, ["enabled should be a boolean", "nested.extra is not a setting", "unknown is not a setting"]);

  for (const badArray of [null, {}, "str", 123, true]) {
    const arrProblems = [];
    const res = mergeSettings({ items: ["a"] }, { items: badArray }, arrProblems);
    assert.deepEqual(res.items, ["a"]);
    assert.deepEqual(arrProblems, ["items should be an array"]);
  }

  const nonObjectProblems = [];
  assert.deepEqual(mergeSettings({ a: 1 }, "nope", nonObjectProblems), { a: 1 });
  assert.deepEqual(nonObjectProblems, ["settings must be an object"]);
});

test("loadSettings reads valid mod.json, handles missing file, and reports malformed JSON", async () => {
  const defaults = { delay: "100ms", nested: { limit: 10 } };
  let requestedPath = null;

  herdrMock.appHome = () => "/custom-home";
  herdrMock.readTextFile = async (path) => {
    requestedPath = path;
    return JSON.stringify({ settings: { delay: "250ms", nested: { limit: 20 } } });
  };

  const valid = await loadSettings("awsome-viewer", defaults);
  assert.equal(requestedPath, "/custom-home/mods/awsome-viewer/mod.json");
  assert.deepEqual(valid, {
    settings: { delay: "250ms", nested: { limit: 20 } },
    problems: [],
  });

  herdrMock.readTextFile = async () => null;
  const missing = await loadSettings("awsome-viewer", defaults);
  assert.deepEqual(missing, { settings: defaults, problems: [] });

  herdrMock.readTextFile = async () => "{ not valid json";
  const malformed = await loadSettings("awsome-viewer", defaults);
  assert.deepEqual(malformed.settings, defaults);
  assert.equal(malformed.problems.length, 1);
  assert.match(malformed.problems[0], /^mod\.json could not be read:/);
});
