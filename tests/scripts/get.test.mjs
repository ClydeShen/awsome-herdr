import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(import.meta.dirname, "..", "..", "get.sh").replaceAll("\\", "/");
const sh = ["/bin/sh", `${process.env.ProgramFiles}/Git/bin/sh.exe`].find((p) => existsSync(p));
const tmp = () => mkdtempSync(join(tmpdir(), "get-sh-")).replaceAll("\\", "/");

function stub(dir, name, body) {
  writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(dir, name), 0o755);
}

test("get.sh is valid POSIX sh", () => {
  execFileSync(sh, ["-n", script]);
});

test("get.sh explains how to install git when it is missing", () => {
  const empty = tmp();
  const r = spawnSync(sh, ["-c", `PATH='${empty}'; . '${script}'`], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /git is needed/);
  assert.match(r.stdout, /(brew install git|winget install Git\.Git|apt install git)/);
});

test("on WSL the Windows profile's Herdr folder is used when the Linux home has none", () => {
  const home = tmp();
  const win = tmp();
  mkdirSync(join(win, ".config", "herdr-app"), { recursive: true });
  const bin = tmp();
  stub(bin, "cmd.exe", "printf 'C:\\Users\\x\r\n'");
  stub(bin, "wslpath", `printf '%s\n' '${win}'`);
  const run = (extra) =>
    execFileSync(sh, ["-c", `AWSOME_HERDR_SOURCED=1; . '${script}'; pick_wsl_home; printf '%s' "\${HERDR_APP_HOME:-}"`], {
      env: {
        ...process.env,
        PATH: `${bin}${process.platform === "win32" ? ";" : ":"}${process.env.PATH}`,
        HOME: home,
        WSL_DISTRO_NAME: "Ubuntu",
        HERDR_APP_HOME: "",
        ...extra,
      },
      encoding: "utf8",
    })
      .split("\n")
      .pop();
  assert.equal(run({}), `${win}/.config/herdr-app`);
  assert.equal(run({ HERDR_APP_HOME: "/custom" }), "/custom", "an explicit HERDR_APP_HOME wins");
  mkdirSync(join(home, ".config", "herdr-app"), { recursive: true });
  assert.equal(run({}), "", "a Linux-side Herdr folder wins over the Windows profile");
});
