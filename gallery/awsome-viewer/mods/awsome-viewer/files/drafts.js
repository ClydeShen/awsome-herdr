import { appHome } from "herdr";
import { exists, mkdir, readFile, readdir, unlink, writeFile } from "fs/promises";

const DRAFT_DAYS = 30;

const folder = () => `${appHome()}/data/awsome-viewer/drafts`;

export function draftPath(file) {
  const text = `${file.on ?? ""}\0${file.path}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `${folder()}/${(hash >>> 0).toString(16)}.json`;
}

export async function readDraft(file) {
  const path = draftPath(file);
  if (!(await exists(path))) return null;
  let draft;
  try {
    draft = JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
  return draft.path === file.path && (draft.on ?? null) === (file.on ?? null) ? draft : null;
}

export async function writeDraft(file, { raw, text, eol }) {
  await mkdir(folder(), { recursive: true });
  await writeFile(draftPath(file), JSON.stringify({ path: file.path, on: file.on ?? null, raw, text, eol, at: Date.now() }));
}

export async function deleteDraft(file) {
  const path = draftPath(file);
  if (await exists(path)) await unlink(path);
}

export async function pruneDrafts() {
  if (!(await exists(folder()))) return;
  for (const name of await readdir(folder())) {
    if (!name.endsWith(".json")) continue;
    const path = `${folder()}/${name}`;
    let at = 0;
    try {
      at = JSON.parse(await readFile(path, "utf8")).at ?? 0;
    } catch {}
    if (Date.now() - at > DRAFT_DAYS * 86400000) await unlink(path);
  }
}
