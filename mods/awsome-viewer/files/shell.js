// Platform seam for every shell-out in this mod. Each platform's commands live in
// files/shell/<platform>.js as one object with the same methods (cleanupListing, copyImage,
// fetchImage, removeCopies, openInEditor, detectEditors); this file only picks the object.
// To support a platform, add its file and its entry below.
// Herdr only says what this computer runs, so anything else gets macOS's commands.
import { BUSY } from "./shell/posix.js";
import { macos } from "./shell/macos.js";
import { windows } from "./shell/windows.js";
import { linux } from "./shell/linux.js";

export { BUSY };

const PLATFORMS = { macos, windows, linux };
const shellFor = (platform) => PLATFORMS[platform] ?? macos;

export const pickCleanupListing = (path, offset, platform) => shellFor(platform).cleanupListing(path, offset);
export const pickCopyImage = (src, cacheDir, start, ext, old, platform, retain = false) => shellFor(platform).copyImage(src, cacheDir, start, ext, old, retain);
export const pickFetchImage = (url, base, platform) => shellFor(platform).fetchImage(url, base);
export const pickRm = (paths, platform) => shellFor(platform).removeCopies(paths);
export const pickOpenInEditor = (editor, path, platform) => shellFor(platform).openInEditor(editor, path);
export const pickDetectEditors = (baseEditors, extra, platform) => shellFor(platform).detectEditors([...baseEditors, ...extra]);
