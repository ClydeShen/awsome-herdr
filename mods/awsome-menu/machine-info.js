const WINDOWS_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  ["Get-NetIPAddress -AddressFamily IPv4", ["ForEach-Object { 'ip|'", "$_.InterfaceAlias", "'|'", "$_.IPAddress }"].join(" + ")].join(" | "),
  "'user|' + $env:USERNAME",
  "'ssh|' + $(if ($s = (Get-Service sshd).Status) { $s } else { 'NotInstalled' })",
].join("; ");

const LINUX_SCRIPT = [
  'ip -4 -o addr show scope global | awk \'{print "ip|" $2 "|" $4}\'',
  'echo "user|$(id -un)"',
  "if ! command -v systemctl >/dev/null 2>&1; then echo ssh|",
  "elif systemctl is-active --quiet ssh || systemctl is-active --quiet sshd || systemctl is-active --quiet ssh.socket; then echo ssh|active",
  "else echo ssh|inactive; fi",
].join("\n");

const MACOS_SCRIPT = [
  'ifconfig | awk \'/^[a-z0-9]+:/ {i=$1; sub(":", "", i)} /inet / {print "ip|" i "|" $2}\'',
  'echo "user|$(id -un)"',
  "if nc -z -G 1 127.0.0.1 22 >/dev/null 2>&1; then echo ssh|active; else echo ssh|inactive; fi",
].join("\n");

const VIRTUAL_ADAPTER = /vethernet|wsl|hyper-v|docker|virtualbox|vmware|loopback|^br-|^veth|^docker/i;
const WINDOWS_ENABLE_SSH = [
  "Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0",
  "Start-Service sshd",
  "Set-Service sshd -StartupType Automatic",
].join("; ");
const LINUX_ENABLE_SSH = "sudo systemctl enable --now ssh";
const MACOS_ENABLE_SSH = "Settings > Sharing > Remote Login";
const WINDOWS_PASSWORD = "Windows password, not PIN";
const OTHER_PASSWORD = "Your computer login password";

function addressKind(ip) {
  const [a, b] = ip.split(".").map(Number);
  if (a === 100 && b >= 64 && b <= 127) return "Tailscale";
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return "Local network";
  return null;
}

function addressOf(adapter, cidr) {
  const ip = cidr.split("/")[0];
  if (VIRTUAL_ADAPTER.test(adapter) || !/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return null;
  const label = addressKind(ip);
  return label ? { label, ip } : null;
}

export function parseMachine(stdout) {
  const lines = String(stdout)
    .split(/\r?\n/)
    .map((line) => line.trim().split("|"));
  const found = lines.filter(([kind]) => kind === "ip").map(([, adapter = "", cidr = ""]) => addressOf(adapter, cidr));
  const addresses = found.filter((a, i) => a && found.findIndex((b) => b?.ip === a.ip) === i);
  const state = lines.findLast(([kind]) => kind === "ssh")?.[1];
  return {
    addresses: [...addresses.filter((a) => a.label === "Tailscale"), ...addresses.filter((a) => a.label !== "Tailscale")],
    user: lines.find(([kind]) => kind === "user")?.[1] ?? "",
    ssh: state ? state === "Running" || state === "active" : null,
  };
}

export function machineCommand(platform, wsl) {
  if (platform === "windows") {
    const args = ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_SCRIPT];
    if (!wsl) return { program: "powershell.exe", args };
    return { program: "sh", args: ["-c", 'exec powershell.exe -NoProfile -NonInteractive -Command "$1"', "machine-info", WINDOWS_SCRIPT] };
  }
  return { program: "sh", args: ["-c", platform === "macos" ? MACOS_SCRIPT : LINUX_SCRIPT] };
}

const copyRow = (id, label, caption, icon, { mono = false, value = label } = {}) => ({ id, label, caption, value, icon, mono });
const staticRow = (icon, label, extra = {}) => ({ static: true, icon, label, ...extra });

function sshRows(platform, ssh) {
  if (ssh !== false) return [];
  const off = staticRow("warning", "SSH server is off", { danger: true });
  if (platform === "macos") return ["-", off, staticRow("gear-six", MACOS_ENABLE_SSH)];
  const [command, caption] = platform === "windows" ? [WINDOWS_ENABLE_SSH, "PowerShell (admin)"] : [LINUX_ENABLE_SSH, "Terminal (sudo)"];
  return ["-", off, copyRow("ssh-command", "Command to turn it on", caption, "terminal", { value: command })];
}

export function machineRows(info, platform) {
  const head = { title: "Connect the Herdr phone app" };
  if (!info) return [head, staticRow("arrows-clockwise", "Looking up…")];
  const addresses = info.addresses.length
    ? info.addresses.map((a) => copyRow(`ip-${a.ip}`, a.ip, a.label, a.label === "Tailscale" ? "globe" : "wifi-high", { mono: true }))
    : [staticRow("wifi-slash", "No network address found")];
  return [
    head,
    ...addresses,
    ...(info.user ? [copyRow("user", info.user, "User", "user", { mono: true })] : []),
    staticRow("lock-simple", platform === "windows" ? WINDOWS_PASSWORD : OTHER_PASSWORD, { caption: "Password" }),
    ...sshRows(platform, info.ssh),
  ];
}
