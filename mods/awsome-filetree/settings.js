import { readTextFile, appHome } from "herdr";

const UNITS = { ms: 1, s: 1000, m: 60000, h: 3600000 };

export function duration(value, fallback, { allowZero = false } = {}) {
  const valid = (n) => (allowZero ? n >= 0 : n > 0);
  if (typeof value === "number") return valid(value) ? value : fallback;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h)\s*$/.exec(String(value ?? ""));
  const ms = match ? Math.round(Number(match[1]) * UNITS[match[2]]) : null;
  return ms !== null && valid(ms) ? ms : fallback;
}

const SIZES = { B: 1, KB: 1024, MB: 1024 * 1024 };

export function size(value, fallback) {
  if (typeof value === "number" && value >= 0) return value;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(B|KB|MB)\s*$/i.exec(String(value ?? ""));
  return match ? Math.round(Number(match[1]) * SIZES[match[2].toUpperCase()]) : fallback;
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function mergeField(current, value, problems, name) {
  if (Array.isArray(current)) {
    if (Array.isArray(value)) return value;
    problems.push(`${name} should be an array`);
    return current;
  }
  if (isObject(current)) return mergeSettings(current, value, problems, name);
  if (typeof value === typeof current || (typeof current === "string" && typeof value === "number")) return value;
  problems.push(`${name} should be a ${typeof current}`);
  return current;
}

export function mergeSettings(defaults, given, problems = [], path = "") {
  const result = { ...defaults };
  if (!isObject(given)) {
    if (given !== undefined) problems.push(`${path || "settings"} must be an object`);
    return result;
  }
  for (const [key, value] of Object.entries(given)) {
    const name = path ? `${path}.${key}` : key;
    if (key in defaults) result[key] = mergeField(defaults[key], value, problems, name);
    else problems.push(`${name} is not a setting`);
  }
  return result;
}

export async function loadSettings(name, defaults) {
  const problems = [];
  let given = {};
  try {
    const raw = await readTextFile(`${appHome()}/mods/${name}/mod.json`);
    given = JSON.parse(raw ?? "{}").settings ?? {};
  } catch (e) {
    problems.push(`mod.json could not be read: ${e.message}`);
  }
  return { settings: mergeSettings(defaults, given, problems), problems };
}
