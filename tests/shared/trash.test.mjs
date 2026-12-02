import test from "node:test";
import assert from "node:assert/strict";
import { psQuote, trashPlan } from "../../mods/awsome-filetree/trash.js";

test("psQuote escapes ASCII and curly apostrophes inside single-quoted PowerShell literals", () => {
  assert.equal(psQuote("plain.txt"), "'plain.txt'");
  assert.equal(psQuote("it's.txt"), "'it''s.txt'");
  assert.equal(psQuote("a‘b’c‚d‛e"), "'a‘‘b’’c‚‚d‛‛e'");
});

test("trashPlan builds platform-specific trash commands for windows, macos, and linux", () => {
  const win = trashPlan("windows", "C:\\work\\it's.txt");
  assert.equal(win.program, "powershell");
  assert.deepEqual(win.args.slice(0, 3), ["-NoProfile", "-NonInteractive", "-Command"]);
  assert.ok(win.args[3].includes("'C:\\work\\it''s.txt'"));
  assert.ok(win.args[3].includes("SendToRecycleBin"));

  const mac = trashPlan("macos", "/opt/work/file.txt");
  assert.equal(mac.program, "osascript");
  assert.equal(mac.args[0], "-l");
  assert.equal(mac.args[1], "JavaScript");
  assert.equal(mac.args[2], "-e");
  assert.ok(mac.args[3].includes("trashItemAtURLResultingItemURLError"));
  assert.equal(mac.args[4], "/opt/work/file.txt");

  const linux = trashPlan("linux", "/srv/work/file.txt");
  assert.deepEqual(linux, {
    program: "gio",
    args: ["trash", "--", "/srv/work/file.txt"],
  });
});
