const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const DURATION = /^\s*\d+(?:\.\d+)?\s*(ms|s|m|h)\s*$/;
const SIZE = /^\s*\d+(?:\.\d+)?\s*(B|KB|MB)\s*$/i;

const KEY = /^\S+$/;

export function flatten(obj, prefix = "", out = {}) {
  for (const [key, value] of Object.entries(isObject(obj) ? obj : {})) {
    const name = prefix ? `${prefix}.${key}` : key;
    if (isObject(value) && Object.keys(value).length) flatten(value, name, out);
    else out[name] = value;
  }
  return out;
}

export function getPath(obj, dotted) {
  return dotted.split(".").reduce((at, key) => (isObject(at) ? at[key] : undefined), obj);
}

export function setPath(obj, dotted, value) {
  const keys = dotted.split(".");
  let at = obj;
  for (const key of keys.slice(0, -1)) {
    if (!isObject(at[key])) at[key] = {};
    at = at[key];
  }
  at[keys.at(-1)] = value;
}

export function deletePath(obj, dotted) {
  const keys = dotted.split(".");
  const trail = [obj];
  for (const key of keys.slice(0, -1)) {
    const next = trail.at(-1)[key];
    if (!isObject(next)) return;
    trail.push(next);
  }
  delete trail.at(-1)[keys.at(-1)];
  for (let i = trail.length - 1; i > 0; i--) if (!Object.keys(trail[i]).length) delete trail[i - 1][keys[i - 1]];
}

export function equal(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function guessType(value) {
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  if (Array.isArray(value)) return "list";
  if (typeof value === "string" && DURATION.test(value)) return "duration";
  if (typeof value === "string" && SIZE.test(value)) return "size";
  return "text";
}

export function humanize(key) {
  const words = key.split(".").at(-1).replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function typeOf(spec) {
  const types = new Set([spec.type].flat());
  if (Array.isArray(spec.enum)) return "choice";
  if (spec.format === "duration" || spec.format === "size") return spec.format;
  if (spec.format === "key" && typeof spec["x-action"] === "string") return "key";
  if (types.has("boolean")) return "boolean";
  if (types.has("integer") || types.has("number")) return "number";
  if (types.has("array")) return "list";
  if (types.has("string")) return "text";
  return guessType(spec.default);
}

function editorOf(spec) {
  if (spec["x-editor"] === "multiline" && typeOf(spec) === "text") return "multiline";
  if (spec["x-editor"] === "file-list" && typeOf(spec) === "list") return "file-list";
  return null;
}

function leaves(node, prefix = "", out = []) {
  for (const [key, spec] of Object.entries(isObject(node?.properties) ? node.properties : {})) {
    const name = prefix ? `${prefix}.${key}` : key;
    if (!isObject(spec)) continue;
    if (spec.type === "object" || isObject(spec.properties)) leaves(spec, name, out);
    else out.push([name, spec]);
  }
  return out;
}

export function fieldsOf(schema, settings, platform) {
  const fields = leaves(schema?.properties?.settings).map(([key, spec]) => {
    const macos = platform === "macos" && typeof spec["x-default-macos"] === "string";
    const choices = Array.isArray(spec.enum)
      ? Object.fromEntries(
          spec.enum.map((v) => [v, isObject(spec["x-labels"]) && typeof spec["x-labels"][v] === "string" ? spec["x-labels"][v] : humanize(String(v))]),
        )
      : null;
    return {
      key,
      described: true,
      title: typeof spec.title === "string" ? spec.title : humanize(key),
      description: typeof spec.description === "string" ? spec.description : "",
      type: typeOf(spec),
      default: macos ? spec["x-default-macos"] : spec.default,
      choices,
      min: typeof spec.minimum === "number" ? spec.minimum : null,
      max: typeof spec.maximum === "number" ? spec.maximum : null,
      step: typeof spec["x-step"] === "number" && spec["x-step"] > 0 ? spec["x-step"] : 1,
      unit: typeof spec["x-unit"] === "string" ? spec["x-unit"] : "",
      action: typeof spec["x-action"] === "string" ? spec["x-action"] : null,
      section: typeof spec["x-section"] === "string" ? spec["x-section"] : "global",
      placeholder: typeof spec["x-placeholder"] === "string" ? spec["x-placeholder"] : null,
      editor: editorOf(spec),
      when: isObject(spec["x-when"]) ? spec["x-when"] : null,
      mono: spec["x-mono"] === true,
    };
  });
  const known = new Set(fields.map((f) => f.key));
  for (const [key, value] of Object.entries(flatten(settings)))
    if (!known.has(key))
      fields.push({
        key,
        described: false,
        title: humanize(key),
        description: "",
        type: guessType(value),
        default: undefined,
        choices: null,
        min: null,
        max: null,
        step: 1,
        unit: "",
        action: null,
        placeholder: null,
        editor: null,
        when: null,
        mono: false,
      });
  return fields;
}

export function isVisible(field, settings, fields) {
  if (!field.when) return true;
  for (const [depKey, expected] of Object.entries(field.when)) {
    const dep = fields.find((f) => f.key === depKey);
    const actual = getPath(settings, depKey);
    const effective = actual === undefined ? dep?.default : actual;
    if (!equal(effective, expected)) return false;
  }
  return true;
}

export function problemWith(field, value) {
  if (value === undefined) return null;
  const { type } = field;
  if (type === "boolean") return typeof value === "boolean" ? null : "Should be on or off.";
  if (type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) return "Should be a number.";
    if (field.min !== null && value < field.min) return `Should be at least ${field.min}.`;
    if (field.max !== null && value > field.max) return `Should be at most ${field.max}.`;
    return null;
  }
  if (type === "choice") return field.choices && !(value in field.choices) ? `Should be one of: ${Object.keys(field.choices).join(", ")}.` : null;
  if (type === "duration")
    return (typeof value === "number" && value >= 0) || (typeof value === "string" && DURATION.test(value))
      ? null
      : 'Should be a time such as "450ms", "10s" or "5m".';
  if (type === "size")
    return (typeof value === "number" && value >= 0) || (typeof value === "string" && SIZE.test(value)) ? null : 'Should be a size such as "60KB" or "2MB".';
  if (type === "key") return typeof value === "string" && (value === "" || KEY.test(value)) ? null : 'Should be a key such as "cmd-alt-p".';
  if (type === "list")
    return Array.isArray(value) && value.every((v) => typeof v === "string" || (isObject(v) && typeof v.name === "string"))
      ? null
      : "Should be a list of words.";
  return typeof value === "string" ? null : "Should be text.";
}

export function parseInput(field, text) {
  const trimmed = text.trim();
  let value = trimmed;
  if (field.type === "number") value = trimmed === "" ? NaN : Number(trimmed);
  else if (field.type === "list")
    value = trimmed
      ? trimmed
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  else if ((field.type === "duration" || field.type === "size") && /^\d+$/.test(trimmed)) value = Number(trimmed);
  else if (field.type === "key") value = trimmed.toLowerCase();
  const error = problemWith(field, value);
  return error ? { error } : { value };
}

export function editFileList(current, edit) {
  const files = Array.isArray(current) ? current.slice() : [];
  if (edit.kind === "add") return { value: [...files, ...edit.paths] };
  if (edit.kind === "remove") {
    const index = files.indexOf(edit.previous);
    if (index < 0 || files.lastIndexOf(edit.previous) !== index) return { error: "File list changed. Try again." };
    files.splice(index, 1);
    return { value: files };
  }
  if (files[edit.index] !== edit.previous) return { error: "File list changed. Try again." };
  files[edit.index] = edit.path;
  return { value: files };
}

export function showValue(value) {
  if (value === undefined || value === null) return "";
  return Array.isArray(value) ? value.join(", ") : String(value);
}

export function isChanged(field, value) {
  if (value === undefined) return false;
  return field.default === undefined ? false : !equal(value, field.default);
}

export function changedValues(fields, settings) {
  const out = {};
  for (const field of fields) {
    const value = getPath(settings, field.key);
    if (isChanged(field, value)) out[field.key] = value;
  }
  return out;
}

export function lostValues(kept, fields, manifest) {
  if (!isObject(kept?.values)) return {};
  fields = new Map(fields.map((f) => [f.key, f]));
  const updated = kept.version !== (manifest?.version ?? null);
  const lost = {};
  for (const [key, value] of Object.entries(kept.values)) {
    const now = getPath(manifest?.settings, key);
    if (equal(now, value)) continue;
    const fallback = fields.get(key)?.default;
    if (now === undefined || (fallback !== undefined && equal(now, fallback)) || updated) lost[key] = value;
  }
  return lost;
}

export function editManifest(raw, field, value) {
  const manifest = JSON.parse(raw);
  if (!isObject(manifest.settings)) manifest.settings = {};
  if (value === undefined || equal(value, field.default)) deletePath(manifest.settings, field.key);
  else setPath(manifest.settings, field.key, value);
  if (!Object.keys(manifest.settings).length) delete manifest.settings;
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

export function modUse(name, layout, keys) {
  const inLayout = (node) => {
    if (!node || typeof node !== "object") return false;
    if (node.mod === name || node.toast === name || node.terminal_menu === name) return true;
    return Object.values(node).some(inLayout);
  };
  if (inLayout(layout)) return "layout";
  const byKey = (value) => {
    if (typeof value === "string") return value === `mod.open:${name}` || value.startsWith(`${name}.`);
    if (!value || typeof value !== "object") return false;
    if (value.command === "mod.open" && value.args?.name === name) return true;
    return Object.values(value).some(byKey);
  };
  return byKey(keys) ? "key" : null;
}

export function shippedMods(installed) {
  return new Set(Object.keys(installed ?? {}).filter((key) => !key.startsWith("layout:")));
}

export function modTitle(name, manifest) {
  const title = manifest?.title;
  return typeof title === "string" && title.trim() ? title : name;
}

export function installedRows(entries, shipped) {
  const rows = entries.map(({ name, manifest, missing = false }) => ({
    name,
    title: modTitle(name, manifest),
    version: typeof manifest?.version === "string" ? manifest.version : null,
    herdr: shipped.has(name),
    missing,
  }));
  return rows.sort((a, b) => a.herdr - b.herdr || a.title.localeCompare(b.title));
}

export function filterInstalled(rows, tab, query) {
  const text = query.trim().toLowerCase();
  return rows.filter((row) => row.herdr === (tab === "herdr") && `${row.title} ${row.name}`.toLowerCase().includes(text));
}

export function rebind(keys, displaced, action, key, section = "global") {
  keys = isObject(keys) ? { ...keys } : {};
  displaced = isObject(displaced) ? { ...displaced } : {};

  const slot = (k) => (section === "global" ? k : `${section} ${k}`);
  const binds = isObject(keys[section]) ? { ...keys[section] } : {};
  for (const old of Object.keys(binds).filter((k) => equal(binds[k], action))) {
    delete binds[old];
    if (slot(old) in displaced) {
      binds[old] = displaced[slot(old)];
      delete displaced[slot(old)];
    }
  }
  let took = null;
  if (key) {
    if (key in binds && !equal(binds[key], action)) took = displaced[slot(key)] = binds[key];
    binds[key] = action;
  }
  keys[section] = binds;
  return { keys, displaced, took };
}

export function boundKeyFor(keysData, action, section = "global", fallback = "") {
  const binds = keysData?.[section];
  if (!isObject(binds)) return fallback;
  const hit = Object.entries(binds).find(([, v]) => equal(v, action) || (isObject(v) && v.command === action));
  return hit ? hit[0] : fallback;
}
