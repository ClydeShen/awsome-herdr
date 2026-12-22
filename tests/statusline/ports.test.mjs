import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: "ports-test:herdr", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "ports-test:herdr") {
      return { format: "module", source: 'export const exec = async () => ({ code: 0, stdout: "", stderr: "" });', shortCircuit: true };
    }
    return next(url, context);
  },
});

const { filterDevPorts, formatPortsChip, killPortCommand, parseLsofPorts, parsePortOutput, parseSsPorts, parseWindowsNetstat } =
  await import("../../mods/awsome-statusline/widgets/ports-scan.js");

test("parseWindowsNetstat parses IPv4, IPv6, and localized listening rows with tasklist names", () => {
  const sample = [
    "  Proto  Local Address          Foreign Address        State           PID",
    "  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1472",
    "  TCP    127.0.0.1:3000         0.0.0.0:0              LISTENING       8801",
    "  TCP    [::]:3000              [::]:0                 LISTENING       8801",
    "  TCP    127.0.0.1:5173         0.0.0.0:0              \u4fa6\u542c            9902",
    "  TCP    127.0.0.1:3000         127.0.0.1:51234        ESTABLISHED     8801",
    "  TCP    0.0.0.0:445            0.0.0.0:0              LISTENING       4",
    "  TCP    127.0.0.1:51000        0.0.0.0:0              LISTENING       5500",
    "===PROCS===",
    '"svchost.exe","1472","Services","0","12,000 K"',
    '"node.exe","8801","Console","1","80,000 K"',
    '"python.exe","9902","Console","1","45,000 K"',
    '"herdr-app.exe","5500","Console","1","90,000 K"',
  ].join("\n");

  const raw = parseWindowsNetstat(sample);
  assert.equal(raw.length, 6);

  const dev = parsePortOutput(sample, "windows");
  assert.deepEqual(
    dev.map((p) => [p.port, p.pid, p.name, p.address]),
    [
      [3000, 8801, "node", "127.0.0.1"],
      [5173, 9902, "python", "127.0.0.1"],
    ],
  );
});

test("parseLsofPorts parses macOS lsof output and filters system daemons", () => {
  const sample = ["p210", "cControlCenter", "n*:5000", "p4321", "cnode", "n127.0.0.1:3000", "n[::1]:3000", "p5678", "cpython3", "n*:8000"].join("\n");
  const dev = filterDevPorts(parseLsofPorts(sample));
  assert.deepEqual(
    dev.map((p) => [p.port, p.pid, p.name]),
    [
      [3000, 4321, "node"],
      [8000, 5678, "python3"],
    ],
  );
});

test("parseSsPorts parses Linux ss output cleanly", () => {
  const sample = [
    'LISTEN 0 511 127.0.0.1:4173 0.0.0.0:* users:(("node",pid=7100,fd=22))',
    'LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=900,fd=3))',
    'LISTEN 0 511 [::1]:8080 [::]:* users:(("go",pid=7200,fd=7))',
  ].join("\n");
  const dev = filterDevPorts(parseSsPorts(sample));
  assert.deepEqual(
    dev.map((p) => [p.port, p.pid, p.name]),
    [
      [4173, 7100, "node"],
      [8080, 7200, "go"],
    ],
  );
});

test("killPortCommand refuses system/invalid pids and builds tree kill on Windows", () => {
  assert.equal(killPortCommand(0, "windows"), null);
  assert.equal(killPortCommand(4, "windows"), null);
  assert.equal(killPortCommand("abc", "linux"), null);
  assert.deepEqual(killPortCommand(8801, "windows"), { program: "taskkill", args: ["/PID", "8801", "/T", "/F"] });
  assert.equal(killPortCommand(8801, "macos")?.program, "sh");
});

test("formatPortsChip stays compact for 0, 1, and many ports", () => {
  assert.equal(formatPortsChip([]).text, "");
  assert.equal(formatPortsChip([{ port: 3000, name: "node" }]).text, ":3000");
  assert.equal(
    formatPortsChip([
      { port: 3000, name: "node" },
      { port: 5173, name: "vite" },
    ]).text,
    "2 ports",
  );
});
