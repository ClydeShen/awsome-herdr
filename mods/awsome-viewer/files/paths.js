const norm = (path) => {
  let p = String(path).replace(/\\/g, "/");
  if (p.startsWith("//?/")) p = p.slice(4);
  return p.replace(/^([A-Za-z]):/, (_, drive) => `${drive.toLowerCase()}:`);
};

export const samePath = (a, b) => norm(a) === norm(b);

export const folderOf = (path) => {
  const s = String(path);
  const i = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\"));
  if (i < 0) return "";
  if (i === 0) return "/";
  const folder = s.slice(0, i);
  return /^[A-Za-z]:$/.test(folder) ? `${folder}/` : folder;
};

export function fileCacheKey(file) {
  return `${file?.on ?? ""}\0${file?.path ?? ""}`;
}
