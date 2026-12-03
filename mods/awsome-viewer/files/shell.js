import { BUSY } from "./shell/posix.js";
import { macos } from "./shell/macos.js";
import { windows } from "./shell/windows.js";
import { linux } from "./shell/linux.js";
import { wsl } from "./shell/wsl.js";
import { inWsl } from "../host-os.js";
import { window } from "herdr";

export { BUSY };

const PLATFORMS = { macos, windows, linux, wsl };
export const shellPlatform = () => (inWsl() ? "wsl" : window()?.platform);
const shellFor = (platform) => PLATFORMS[platform] ?? macos;

export const pickCopyImage = (src, cacheDir, start, ext, old, platform, retain = false) => shellFor(platform).copyImage(src, cacheDir, start, ext, old, retain);
export const pickFetchImage = (url, base, platform) => shellFor(platform).fetchImage(url, base);
export const pickOpenInEditor = (editor, path, platform) => shellFor(platform).openInEditor(editor, path);
export const pickDetectEditors = (baseEditors, extra, platform) => shellFor(platform).detectEditors([...baseEditors, ...extra]);
