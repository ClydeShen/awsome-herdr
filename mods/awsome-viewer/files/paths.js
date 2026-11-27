// Path helpers for the viewer's file watch. No imports, so the tests can load this file as it is.

// Windows reports a changed path as \\?\D:\x\y, while the viewer keeps D:/x/y. Both name one file.
// Slashes are made forward, the verbatim prefix "//?/" goes, and a drive letter is lower-cased.
const norm = (path) => {
  let p = String(path).replace(/\\/g, "/");
  if (p.startsWith("//?/")) p = p.slice(4);
  return p.replace(/^([A-Za-z]):/, (_, drive) => `${drive.toLowerCase()}:`);
};

export const samePath = (a, b) => norm(a) === norm(b);

// The folder a path is in: everything before its last slash or backslash, with no trailing slash.
// A file at the root keeps its root: "/x" gives "/", and "D:/x.txt" gives "D:/" (the drive alone
// is not a folder you can watch). A bare name has no folder and gives "".
export const folderOf = (path) => {
  const s = String(path);
  const i = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\"));
  if (i < 0) return "";
  if (i === 0) return "/";
  const folder = s.slice(0, i);
  return /^[A-Za-z]:$/.test(folder) ? `${folder}/` : folder;
};
