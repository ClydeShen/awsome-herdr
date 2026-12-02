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
