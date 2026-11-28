// Changing this mod's own settings in place (docs/REQUIREMENTS.md §4.11, Boundary): the same file and
// the same way Awsome Config writes it. One key at a time; a value equal to its default is removed,
// so the file keeps only what was changed. Pure, so node can test it.

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function setPath(obj, keys, value) {
  let at = obj;
  for (const key of keys.slice(0, -1)) {
    if (!isObject(at[key])) at[key] = {};
    at = at[key];
  }
  at[keys.at(-1)] = value;
}

// Removes a.b.c and any object the removal leaves empty.
function deletePath(obj, keys) {
  const trail = [obj];
  for (const key of keys.slice(0, -1)) {
    const next = trail.at(-1)[key];
    if (!isObject(next)) return;
    trail.push(next);
  }
  delete trail.at(-1)[keys.at(-1)];
  for (let i = trail.length - 1; i > 0; i--) if (!Object.keys(trail[i]).length) delete trail[i - 1][keys[i - 1]];
}

// The mod.json text with each edit applied. `edits`: [[ "sync.confirm", false, true ], …] as
// [dotted key, value, default].
export function editSettings(raw, edits) {
  const manifest = JSON.parse(raw);
  if (!isObject(manifest.settings)) manifest.settings = {};
  for (const [key, value, fallback] of edits) {
    const keys = key.split(".");
    if (value === undefined || same(value, fallback)) deletePath(manifest.settings, keys);
    else setPath(manifest.settings, keys, value);
  }
  if (!Object.keys(manifest.settings).length) delete manifest.settings;
  return `${JSON.stringify(manifest, null, 2)}\n`;
}
