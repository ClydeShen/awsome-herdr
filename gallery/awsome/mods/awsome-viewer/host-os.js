import { window, settings } from "herdr";

export const inWsl = () => window()?.platform === "windows" && Boolean(settings()?.wsl);

export const filesPlatform = (on) => (on || inWsl() ? "linux" : window()?.platform);

export const wslExplorer = (abs, select = false) => ({
  program: "sh",
  args: ["-c", 'p=$(wslpath -w -- "$1") && exec explorer.exe "$2$p"', "wsl-explorer", abs, select ? "/select," : ""],
});

export const wslOpen = (abs) => ({
  program: "sh",
  args: [
    "-c",
    `p=$(wslpath -w -- "$1") && q=$(printf %s "$p" | sed "s/'/''/g") && exec powershell.exe -NoProfile -Command "Invoke-Item -LiteralPath '$q'"`,
    "wsl-open",
    abs,
  ],
});
