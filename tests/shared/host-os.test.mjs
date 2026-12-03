import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const NAMES = [
  "agents",
  "checking",
  "closeOverlay",
  "commands",
  "focused",
  "hc",
  "home",
  "keys",
  "knownAgents",
  "layout",
  "layoutOptions",
  "machines",
  "nextCommand",
  "notify",
  "openOverlay",
  "panes",
  "pickFiles",
  "props",
  "readTextFile",
  "run",
  "setAgentOrder",
  "setShared",
  "shared",
  "spaces",
  "terminals",
  "theme",
  "updates",
  "watchFolder",
  "writeTextFile",
];

const STUB_SOURCE = [
  "export const herdrMock = { window: { platform: 'windows' }, settings: {}, calls: [] };",
  "export const window = () => herdrMock.window;",
  "export const settings = () => herdrMock.settings;",
  "export const exec = async (program, args) => { herdrMock.calls.push([program, args]); return { code: 0, stdout: '', stderr: '' }; };",
  "export const appHome = () => 'C:/home';",
  ...NAMES.map((name) => `export const ${name} = () => null;`),
].join("\n");

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: "herdr:stub", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "herdr:stub") return { format: "module", source: STUB_SOURCE, shortCircuit: true };
    return next(url, context);
  },
});

const { herdrMock } = await import("herdr");
const { filesPlatform, inWsl, wslExplorer, wslOpen } = await import("../../mods/awsome-filetree/host-os.js");
const { windows } = await import("../../mods/awsome-filetree/listing.js");
const { discardMethods } = await import("../../mods/awsome-changes/git/discard.js");
const { remoteOpsMethods } = await import("../../mods/awsome-changes/git/remote-ops.js");
const { noPrompt, diffLimit } = await import("../../mods/awsome-changes/git/ops.js");
const { shellPlatform, pickCopyImage, pickFetchImage } = await import("../../mods/awsome-viewer/files/shell.js");

const setup = (platform, wsl) => {
  herdrMock.window = { platform };
  herdrMock.settings = wsl ? { wsl } : {};
  herdrMock.calls = [];
};

test("filesPlatform follows the window locally, Linux for a remote machine, and Linux inside WSL", () => {
  setup("windows");
  assert.equal(filesPlatform(null), "windows");
  assert.equal(filesPlatform("box"), "linux");
  setup("macos");
  assert.equal(filesPlatform(undefined), "macos");
  setup("linux");
  assert.equal(filesPlatform(null), "linux");
  setup("windows", "kali-linux");
  assert.equal(inWsl(), true);
  assert.equal(filesPlatform(null), "linux");
  assert.equal(filesPlatform("box"), "linux");
  setup("macos", "kali-linux");
  assert.equal(inWsl(), false);
  assert.equal(filesPlatform(null), "macos");
});

test("the file tree lists with PowerShell only on native Windows", () => {
  setup("windows");
  assert.equal(windows(null), true);
  assert.equal(windows("box"), false);
  setup("windows", "kali-linux");
  assert.equal(windows(null), false);
});

test("git runs Linux commands and names the Trash inside WSL", () => {
  const view = { ...discardMethods, ...remoteOpsMethods, on: null };
  setup("windows");
  assert.equal(view.binName(), "Recycle Bin");
  assert.equal(noPrompt(view.gitPlatform(null), [], { sshConfigured: true }).program, "git");
  assert.equal(diffLimit(view.gitPlatform(null), "cursor"), 6000);
  setup("windows", "kali-linux");
  assert.equal(view.binName(), "Trash");
  assert.equal(noPrompt(view.gitPlatform(null), ["status"], { sshConfigured: true }).program, "env");
  assert.equal(diffLimit(view.gitPlatform(null), "cursor"), 60000);
  setup("macos");
  assert.equal(view.binName(), "Trash");
});

test("WSL hands Windows a translated path to open or reveal", () => {
  const reveal = wslExplorer("/home/me/a b.txt", true);
  assert.equal(reveal.program, "sh");
  assert.deepEqual(reveal.args.slice(2), ["wsl-explorer", "/home/me/a b.txt", "/select,"]);
  assert.ok(reveal.args[1].includes("wslpath -w") && reveal.args[1].includes("explorer.exe"));
  assert.equal(wslExplorer("/home/me").args[4], "");
  const open = wslOpen("/home/me/it's.txt");
  assert.deepEqual(open.args.slice(2), ["wsl-open", "/home/me/it's.txt"]);
  assert.ok(open.args[1].includes("wslpath -w") && open.args[1].includes("Invoke-Item"));
});

test("the viewer keeps Windows tools on Windows and uses the guest shell with translated cache paths in WSL", () => {
  setup("windows");
  assert.equal(shellPlatform(), "windows");
  setup("windows", "kali-linux");
  assert.equal(shellPlatform(), "wsl");
  const copy = pickCopyImage("/home/me/a.png", "C:/home/cache", "v1", "png", "", "wsl", true);
  assert.equal(copy.program, "sh");
  assert.ok(copy.args[1].startsWith('set -- "$1" "$(wslpath -u -- "$2")"'));
  assert.deepEqual(copy.args.slice(2), ["copy-image", "/home/me/a.png", "C:/home/cache", "v1", "png", "", "retain"]);
  const fetch = pickFetchImage("https://x.test/a.png", "C:/home/cache/a", "wsl");
  assert.equal(fetch.program, "sh");
  assert.ok(fetch.args[1].includes('wslpath -m -- "$out"'));
});
