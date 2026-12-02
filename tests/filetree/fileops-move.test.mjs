import test from "node:test";
import assert from "node:assert/strict";
import { movePlan, psQuote } from "../../mods/awsome-filetree/fileops.js";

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
