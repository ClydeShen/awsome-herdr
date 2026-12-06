import test from "node:test";
import assert from "node:assert/strict";
import { parseMachine, machineRows, machineCommand } from "../../mods/awsome-menu/machine-info.js";

const ip = (...parts) => parts.join(".");
const line = (r) => r.title ?? `${r.static ? "static" : "copy"}:${r.icon}:${r.caption ?? ""}=${r.label}`;
const shape = (rows) => rows.map((r) => (r === "-" ? "|" : line(r))).join(" / ");

test("sorts Tailscale first, keeps local networks, drops loopback, link-local, virtual adapters and public addresses", () => {
  const out = [
    `ip|Ethernet|${ip(192, 168, 1, 43)}`,
    `ip|Tailscale|${ip(100, 115, 1, 2)}`,
    `ip|vEthernet (WSL)|${ip(172, 28, 0, 1)}`,
    `ip|Loopback Pseudo-Interface 1|${ip(127, 0, 0, 1)}`,
    `ip|Wi-Fi|${ip(169, 254, 3, 4)}`,
    `ip|Ethernet 2|${ip(8, 8, 8, 8)}`,
    "user|kuraido",
    "ssh|Running",
  ].join("\r\n");
  const info = parseMachine(out);
  assert.deepEqual(info.addresses, [
    { label: "Tailscale", ip: ip(100, 115, 1, 2) },
    { label: "Local network", ip: ip(192, 168, 1, 43) },
  ]);
  assert.equal(info.user, "kuraido");
  assert.equal(info.ssh, true);
});

test("reads Linux ip output with a prefix length and skips docker bridges", () => {
  const info = parseMachine("ip|eth0|10.0.0.7/24\nip|docker0|172.17.0.1/16\nip|br-1a2b|172.18.0.1/16\nuser|me\nssh|inactive\n");
  assert.deepEqual(info.addresses, [{ label: "Local network", ip: ip(10, 0, 0, 7) }]);
  assert.equal(info.ssh, false);
});

test("an unknown SSH state is null, a stopped Windows service is off", () => {
  assert.equal(parseMachine("ssh|\n").ssh, null);
  assert.equal(parseMachine("ssh|Stopped\n").ssh, false);
});

test("running SSH shows nothing about SSH; the password row is static", () => {
  const info = { addresses: [{ label: "Tailscale", ip: ip(100, 64, 0, 1) }], user: "me", ssh: true };
  assert.equal(
    shape(machineRows(info, "linux")),
    `Connect the Herdr phone app / copy:globe:Tailscale=${ip(100, 64, 0, 1)} / copy:user:User=me / static:lock-simple:Password=Your computer login password`,
  );
});

test("addresses and the user copy their value in a mono font; Tailscale gets the globe, a local network the wifi icon", () => {
  const info = {
    addresses: [
      { label: "Tailscale", ip: ip(100, 64, 0, 1) },
      { label: "Local network", ip: ip(192, 168, 1, 5) },
    ],
    user: "me",
    ssh: true,
  };
  const rows = machineRows(info, "windows");
  assert.deepEqual(
    rows.slice(1, 4).map((r) => [r.icon, r.mono, r.value]),
    [
      ["globe", true, ip(100, 64, 0, 1)],
      ["wifi-high", true, ip(192, 168, 1, 5)],
      ["user", true, "me"],
    ],
  );
  assert.match(shape(rows), /static:lock-simple:Password=Windows password, not PIN$/);
});

test("SSH off adds a static warning and the OS enable step", () => {
  const info = { addresses: [], user: "me", ssh: false };
  const linux = machineRows(info, "linux");
  assert.match(
    shape(linux),
    /static:wifi-slash:=No network address found .* \| \/ static:warning:=SSH server is off \/ copy:terminal:Terminal \(sudo\)=Command to turn it on$/,
  );
  assert.equal(linux.at(-1).value, "sudo systemctl enable --now ssh");
  assert.equal(linux.at(-2).danger, true);
  assert.match(shape(machineRows(info, "macos")), /static:warning:=SSH server is off \/ static:gear-six:=Settings > Sharing > Remote Login$/);
  const windows = machineRows(info, "windows");
  assert.equal(windows.at(-1).caption, "PowerShell (admin)");
  assert.match(windows.at(-1).value, /^Add-WindowsCapability .* Start-Service sshd; Set-Service sshd/);
});

test("while the lookup runs there is a static Looking up row; WSL goes through sh", () => {
  assert.equal(shape(machineRows(null, "windows")), "Connect the Herdr phone app / static:arrows-clockwise:=Looking up…");
  assert.equal(machineCommand("windows", false).program, "powershell.exe");
  assert.equal(machineCommand("windows", true).program, "sh");
  assert.equal(machineCommand("macos", false).program, "sh");
});
