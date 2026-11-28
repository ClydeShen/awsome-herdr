// scripts/merge-settings.py: a repo settings file goes into the live copy without undoing the user's values.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(import.meta.dirname, "..", "..", "scripts", "merge-settings.py");
const python = process.platform === "win32" ? "python" : "python3";

function files(repo, live) {
  const dir = mkdtempSync(join(tmpdir(), "merge-settings-"));
  const r = join(dir, "repo.json");
  const l = join(dir, "live.json");
  writeFileSync(r, JSON.stringify(repo));
  writeFileSync(l, JSON.stringify(live));
  return { r, l };
}

test("the user's values stay, the repo's new keys come in, live-only keys stay", () => {
  const { r, l } = files(
    { title: "Files", settings: { limits: { files: 200, searchResults: 500 }, confirm: { delete: true } } },
    { title: "Files", settings: { limits: { files: 300 }, confirm: { delete: false } }, extra: 1 },
  );
  execFileSync(python, ["-B", script, r, l]);
  const out = JSON.parse(readFileSync(l, "utf8"));
  assert.deepEqual(out, { title: "Files", settings: { limits: { files: 300, searchResults: 500 }, confirm: { delete: false } }, extra: 1 });
  assert.ok(!readFileSync(l).includes(13), "written with LF only");
});

test("--check fails when a repo key is missing from live, passes after a merge", () => {
  const { r, l } = files({ settings: { limits: { searchPerFile: 20 } } }, { settings: { limits: {} } });
  assert.throws(() => execFileSync(python, ["-B", script, "--check", r, l], { stdio: "pipe" }));
  execFileSync(python, ["-B", script, r, l]);
  execFileSync(python, ["-B", script, "--check", r, l]);
});
