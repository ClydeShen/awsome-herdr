import test from "node:test";
import assert from "node:assert/strict";
import { movePlan, copyPlan, psQuote } from "../../mods/awsome-filetree/fileops.js";

const bs = String.fromCharCode(92);

test("movePlan on Windows is one PowerShell step that refuses an existing target", () => {
  const from = `D:${bs}r${bs}a.txt`;
  const to = `D:${bs}r${bs}src${bs}a.txt`;
  const plans = movePlan("windows", from, to);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].program, "powershell");
  const script = plans[0].args.at(-1);
  assert.ok(script.includes(`Test-Path -LiteralPath ${psQuote(to)}`));
  assert.match(script, /if\s*\([^)]*Test-Path[^)]*\)\s*\{\s*exit 1\s*\}/);
  assert.ok(script.includes(`Move-Item -LiteralPath ${psQuote(from)} -Destination ${psQuote(to)} -ErrorAction Stop`));
});

test("movePlan on Windows quotes a name with a quote, doubling it", () => {
  const plans = movePlan("windows", "D:/r/it's.txt", "D:/r/src/it's.txt");
  const script = plans[0].args.at(-1);
  assert.ok(script.includes("-LiteralPath 'D:/r/it''s.txt'"));
  assert.ok(script.includes("-Destination 'D:/r/src/it''s.txt'"));
  assert.equal(psQuote("a’b"), "'a’’b'");
});

test("movePlan on macOS and Linux is one POSIX step with from and to as its last arguments", () => {
  for (const platform of ["macos", "linux"]) {
    const plans = movePlan(platform, "/r/it's.txt", "/r/src/it's.txt");
    assert.equal(plans.length, 1);
    assert.equal(plans[0].program, "/bin/sh");
    assert.equal(plans[0].args[0], "-c");
    assert.match(plans[0].args[1], /\[ ! -e "\$2" \]/);
    assert.deepEqual(plans[0].args.slice(3), ["/r/it's.txt", "/r/src/it's.txt"]);
  }
});

test("copyPlan on Windows is one PowerShell step that refuses an existing target and copies recursively", () => {
  const from = `D:${bs}in${bs}a b`;
  const to = "D:/r/src/a b";
  const plans = copyPlan("windows", from, to);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].program, "powershell");
  const script = plans[0].args.at(-1);
  assert.match(script, /if\s*\([^)]*Test-Path[^)]*\)\s*\{\s*exit 1\s*\}/);
  assert.ok(script.includes(`Copy-Item -LiteralPath ${psQuote(from)} -Destination ${psQuote(to)} -Recurse -ErrorAction Stop`));
});

test("copyPlan on macOS and Linux is one POSIX cp -R step with from and to as its last arguments", () => {
  for (const platform of ["macos", "linux"]) {
    const plans = copyPlan(platform, "/in/it's", "/r/src/it's");
    assert.equal(plans.length, 1);
    assert.equal(plans[0].program, "/bin/sh");
    assert.match(plans[0].args[1], /\[ ! -e "\$2" \].*cp -R -- "\$1" "\$2"/);
    assert.deepEqual(plans[0].args.slice(3), ["/in/it's", "/r/src/it's"]);
  }
});

test("copyPlan into a WSL folder converts a dropped Windows path with wslpath", () => {
  const from = `C:${bs}work${bs}a.txt`;
  const plans = copyPlan("linux", from, "/home/me/r/a.txt");
  assert.equal(plans.length, 1);
  const [, script, , a, b] = plans[0].args;
  assert.match(script, /wslpath -u/);
  assert.deepEqual([a, b], [from, "/home/me/r/a.txt"]);
  assert.doesNotMatch(copyPlan("linux", "/in/a.txt", "/r/a.txt")[0].args[1], /wslpath/);
});
