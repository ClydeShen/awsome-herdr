import test from "node:test";
import assert from "node:assert/strict";
import {
  copyFilesPlan,
  readFilesPlan,
  dirsPlan,
  parseClipboard,
  parsePathLines,
  parseUriList,
  freeName,
  missingToolMessage,
  MISSING_WAYLAND,
  MISSING_X11,
} from "../../mods/awsome-filetree/clipboard-files.js";

const bs = String.fromCharCode(92);

test("copyFilesPlan on Windows sets literal paths with quotes doubled", () => {
  const plan = copyFilesPlan({ platform: "windows" }, [`C:${bs}a[1].txt`, "C:/it's.txt"]);
  assert.equal(plan.program, "powershell");
  assert.equal(plan.args.at(-1), `Set-Clipboard -LiteralPath @('C:${bs}a[1].txt', 'C:/it''s.txt')`);
});

test("copyFilesPlan in WSL converts each path with wslpath and calls powershell.exe", () => {
  const plan = copyFilesPlan({ platform: "linux", wsl: true }, ["/mnt/c/a b.txt", "/home/u/c.txt"]);
  assert.equal(plan.program, "/bin/sh");
  assert.ok(plan.args[1].includes("wslpath -w"));
  assert.ok(plan.args[1].includes("powershell.exe"));
  assert.ok(plan.args[1].includes("Set-Clipboard -LiteralPath"));
  assert.deepEqual(plan.args.slice(3), ["/mnt/c/a b.txt", "/home/u/c.txt"]);
});

test("copyFilesPlan on macOS passes the paths as argv, not in the script", () => {
  const plan = copyFilesPlan({ platform: "macos" }, ["/r/a b.txt", "/r/it's.txt"]);
  assert.equal(plan.program, "osascript");
  assert.deepEqual(plan.args.slice(0, 2), ["-l", "JavaScript"]);
  assert.ok(plan.args[3].includes("NSPasteboard.generalPasteboard"));
  assert.ok(plan.args[3].includes("fileURLWithPath"));
  assert.ok(!plan.args[3].includes("a b.txt"));
  assert.deepEqual(plan.args.slice(4), ["/r/a b.txt", "/r/it's.txt"]);
});

test("copyFilesPlan on Linux writes the GNOME format through wl-copy or xclip", () => {
  const plan = copyFilesPlan({ platform: "linux" }, ["/r/a b.txt"]);
  const script = plan.args[1];
  assert.equal(plan.program, "/bin/sh");
  assert.ok(script.includes("WAYLAND_DISPLAY"));
  assert.ok(script.includes("wl-copy -t x-special/gnome-copied-files"));
  assert.ok(script.includes("xclip -selection clipboard -t x-special/gnome-copied-files"));
  assert.ok(script.includes(`exit ${MISSING_WAYLAND}`) && script.includes(`exit ${MISSING_X11}`));
  assert.deepEqual(plan.args.slice(3), ["/r/a b.txt"]);
});

test("the Linux copy script emits copy plus percent-encoded file URIs", { skip: process.platform === "win32" }, async () => {
  const { execFileSync } = await import("node:child_process");
  const script = copyFilesPlan({ platform: "linux" }, []).args[1];
  const body = script.slice(0, script.indexOf("; if [ -n"));
  const out = execFileSync("/bin/sh", ["-c", `${body}; body "$@"`, "sh", "/r/a b%.txt", "/r/é.txt"], { encoding: "utf8" });
  assert.equal(out, "copy\nfile:///r/a%20b%25.txt\nfile:///r/%C3%A9.txt");
});

test("readFilesPlan per platform", () => {
  const win = readFilesPlan({ platform: "windows" });
  assert.equal(win.program, "powershell");
  assert.ok(win.args.at(-1).includes("Get-Clipboard -Format FileDropList"));
  assert.ok(win.args.at(-1).includes("$_.FullName"));
  assert.equal(readFilesPlan({ platform: "linux", wsl: true }).program, "powershell.exe");
  const mac = readFilesPlan({ platform: "macos" });
  assert.equal(mac.program, "osascript");
  assert.ok(mac.args[3].includes("readObjectsForClassesOptions"));
  const linux = readFilesPlan({ platform: "linux" });
  const script = linux.args[1];
  assert.ok(script.includes("wl-paste") && script.includes("xclip -selection clipboard -t TARGETS"));
  assert.ok(script.includes("x-special/gnome-copied-files") && script.includes("text/uri-list"));
});

test("dirsPlan lists the folders among the paths", () => {
  assert.ok(dirsPlan("windows", ["C:/a"]).args.at(-1).includes("-PathType Container"));
  const posix = dirsPlan("linux", ["/a", "C:/b"]);
  assert.deepEqual(posix.args.slice(3), ["/a", "C:/b"]);
  assert.ok(posix.args[1].includes("wslpath -u"));
});

test("parsePathLines drops CRs and blank lines", () => {
  assert.deepEqual(parsePathLines(`C:${bs}a.txt\r\nC:${bs}b c.txt\r\n\r\n`), [`C:${bs}a.txt`, `C:${bs}b c.txt`]);
  assert.deepEqual(parsePathLines("/a\n/b\n"), ["/a", "/b"]);
  assert.deepEqual(parsePathLines(""), []);
});

test("parseUriList reads the GNOME format and a plain uri list, decoding percent-escapes", () => {
  assert.deepEqual(parseUriList("copy\nfile:///r/a%20b.txt\nfile:///r/%C3%A9%25.txt"), ["/r/a b.txt", "/r/é%.txt"]);
  assert.deepEqual(parseUriList("cut\r\nfile:///r/x.txt\r\n"), ["/r/x.txt"]);
  assert.deepEqual(parseUriList("# comment\r\nfile://localhost/r/a.txt\r\nhttps://example.com/x\r\n"), ["/r/a.txt"]);
  assert.deepEqual(parseUriList("file:///r/%E0%A4%A"), []);
  assert.deepEqual(parseUriList(""), []);
});

test("parseClipboard picks the parser by environment", () => {
  assert.deepEqual(parseClipboard({ platform: "linux" }, "copy\nfile:///r/a%20b"), ["/r/a b"]);
  assert.deepEqual(parseClipboard({ platform: "linux", wsl: true }, `C:${bs}a.txt\r\n`), [`C:${bs}a.txt`]);
  assert.deepEqual(parseClipboard({ platform: "macos" }, "/work/a.txt\n/work/b.txt"), ["/work/a.txt", "/work/b.txt"]);
});

test("missingToolMessage names the missing tool only for its exit codes", () => {
  assert.equal(missingToolMessage(MISSING_WAYLAND), "Install wl-clipboard or xclip");
  assert.equal(missingToolMessage(MISSING_X11), "Install wl-clipboard or xclip");
  assert.equal(missingToolMessage(1), null);
});

test("freeName keeps a free name and numbers a clash like VS Code", () => {
  const taken = new Set(["a.txt", "a copy.txt", "src", ".env", "v1.2"]);
  assert.equal(freeName("b.txt", taken), "b.txt");
  assert.equal(freeName("a.txt", taken), "a copy 2.txt");
  assert.equal(freeName("src", taken, { dir: true }), "src copy");
  assert.equal(freeName(".env", taken), ".env copy");
  assert.equal(freeName("v1.2", taken, { dir: true }), "v1.2 copy");
  assert.equal(freeName("v1.2", taken), "v1 copy.2");
});

test("freeName respects the case policy", () => {
  const taken = new Set(["a.txt"]);
  assert.equal(freeName("A.TXT", taken, { fold: true }), "A copy.TXT");
  assert.equal(freeName("A.TXT", taken, { fold: false }), "A.TXT");
});
