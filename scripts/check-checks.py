#!/usr/bin/env python3
"""Tests for the checkers: each case injects ONE mistake into a copy of the repository and expects the
checker to catch it. A check that misses its own mistake fails here before it fails in a commit.

  python scripts/check-checks.py    slow (about a minute); not in pre-commit. Run it after changing a check.

The repository itself is never written to. Each case edits the copy, runs the tool there, and restores
the copy. Exit 1 if any case fails.
"""
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PY = [sys.executable, "-B"]  # -B: no __pycache__ in the copy


def git_files():
    """Tracked and untracked files that git does not ignore (the same set a commit would see)."""
    out = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", "-z"], cwd=ROOT, capture_output=True, check=True).stdout
    return [p for p in out.decode("utf-8").split("\0") if p and "__pycache__" not in p and os.path.isfile(os.path.join(ROOT, p))]


def make_copy(dest):
    for rel in git_files():
        target = os.path.join(dest, rel)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copyfile(os.path.join(ROOT, rel), target)
    # The copy is a repository of its own, so that git ls-files (used by C19) and npm run lint see the same files.
    subprocess.run(["git", "-c", "core.autocrlf=false", "init", "-q"], cwd=dest, check=True)
    subprocess.run(["git", "-c", "core.autocrlf=false", "add", "-A"], cwd=dest, check=True)
    # The local tools (npm install) are shared, not copied: a link, added after git add so git ls-files does not list them.
    src, dst = os.path.join(ROOT, "node_modules"), os.path.join(dest, "node_modules")
    try:
        os.symlink(src, dst, target_is_directory=True)
    except OSError:  # Windows without developer mode: a directory junction
        subprocess.run(["cmd", "/c", "mklink", "/J", dst, src], check=True, capture_output=True)


def unlink_tools(dest):
    """Remove the node_modules link itself (os.rmdir on a link never touches its target), before rmtree."""
    link = os.path.join(dest, "node_modules")
    if os.path.lexists(link):
        os.rmdir(link)


def run(args, cwd):
    p = subprocess.run(args, cwd=cwd, capture_output=True)
    return p.returncode, (p.stdout + p.stderr).decode("utf-8", "replace")


# ── edits: each takes the file's bytes (or None when the file is new) and returns the new bytes ─────────
def append(text):
    return lambda b: (b or b"") + text.encode("utf-8")


def prepend(text):
    return lambda b: text.encode("utf-8") + b


def insert_before(anchor, text):
    def edit(b):
        s = b.decode("utf-8")
        assert anchor in s, f"anchor not found: {anchor!r}"
        return s.replace(anchor, text + anchor, 1).encode("utf-8")
    return edit


def replace(old, new):
    def edit(b):
        s = b.decode("utf-8")
        assert old in s, f"not found: {old!r}"
        return s.replace(old, new, 1).encode("utf-8")
    return edit


def create(text):
    data = text.encode("utf-8") if isinstance(text, str) else text
    return lambda b: data


# ── cases ──────────────────────────────────────────────────────────────────────────────────────────────
# tool "ui": scripts/ui-check.py must exit non-zero and print the check code.
# tool "lint": npm run lint must report one more finding (all tokens in one diagnostic block) than the clean copy.
# Every tool runs through the npm scripts of the copy (npm run --silent <script>), which find node_modules/.bin on PATH.
LINT = ["sh", "-c", "npm run --silent lint"]
FILTREE = "mods/awsome-filetree/main.js"
# Formatted (oxfmt runs first in npm run lint): five ifs and loops nested under a loop, cognitive complexity far over 15.
PROBE_COGNITIVE = b"""export function probeDeep(items) {
  let total = 0;
  for (const a of items) {
    if (a.x) {
      for (const b of a.list) {
        if (b.y) {
          if (b.z) {
            total += 1;
          }
          if (b.p) total += 2;
          if (b.q) total += 3;
          if (b.r) total += 4;
          if (b.s) total += 5;
        }
      }
    }
  }
  return total;
}
"""
# Flat branches (not deeply nested) so cyclomatic complexity > 20 triggers independently of cognitive-complexity.
PROBE_COMPLEXITY = (
    "export function probeManyBranches(x) {\n"
    + "".join(f"  if (x === {i}) return {i};\n" for i in range(21))
    + "  return -1;\n}\n"
).encode("utf-8")
CASES = [
    dict(id="C5", tool="ui", expect="[C5]", what="one copy of a shared file changed",
         edits={"mods/awsome-menu/menu.js": append("\nexport const _probeC5 = 1;\n")}),
    dict(id="C8", tool="ui", expect="[C8]", what="a multi-line menu entry with icon UI(\"x\") and label \"Open in tab\"",
         edits={"mods/awsome-menu/spaces-menu.js": insert_before('{ id: "looks", label: "Appearance',
                '{\n        id: "probe",\n        label: "Open in tab",\n        icon: UI("x"),\n        run: () => this.probe(),\n      },\n      ')}),
    dict(id="C14", tool="ui", expect="[C14]", what="a 15-word UI string in a .tooltip() call",
         edits={FILTREE: append('\nexport const probeTip = (el) => el.tooltip("Open the selected file in a new tab so it stays visible while you work");\n')}),
    dict(id="C16", tool="ui", expect="[C16]", what="exec(\"git\", [\"commit\", ...]) in awsome-filetree",
         edits={FILTREE: append('\nexport const probeCommit = () => exec("git", ["commit", "-m", "x"]);\n')}),
    dict(id="C17", tool="ui", expect="[C17]", what="an async timer callback, wrapped over several lines",
         edits={FILTREE: append("\nexport function probeTimer(cx) {\n  cx.timer.after(\n    10,\n    async (cx) => {},\n  );\n}\n")}),
    dict(id="C18", tool="ui", expect="[C18]", what="setShared of another mod's key in awsome-filetree",
         edits={FILTREE: append('\nexport const probeShared = () => setShared("awsome-viewer.comments", []);\n')}),
    dict(id="C19", tool="ui", expect="[C19]", what="a CRLF line ending in README.md",
         edits={"README.md": append("probe\r\n")}),
    dict(id="C20", tool="ui", expect="[C20]", what="a handler (.on_click) inside a v_virtual_list row renderer",
         edits={FILTREE: append('\nexport const probeRows = (rows) =>\n  v_virtual_list(\n    "probe-rows",\n    rows.length,\n    rows.map(() => 20),\n'
                                '    (i) => i,\n    (range) => rows.slice(range.start, range.end).map((r) => div().on_click(() => {}).child(r)),\n  );\n')}),
    dict(id="C20 (through a method)", tool="ui", expect="[C20]", what="a handler in a method the row renderer calls",
         edits={FILTREE: append('\nexport const probeMethods = {\n  rows(rows) {\n    return v_virtual_list("probe-rows", rows.length, [], (i) => i, (range) => range.map((i) => this.row(i)));\n  },\n'
                                '  row(i) {\n    return div().on_mouse_down(() => {});\n  },\n};\n')}),
    dict(id="C21", tool="ui", expect="[C21]", what="init() starting a timer without checking() guard",
         edits={FILTREE: append('\nexport class ProbeInit {\n  init(cx) {\n    cx.timer.every(1000, () => {});\n  }\n}\n')}),
    dict(id="C22", tool="ui", expect="[C22]", what="exec(\"git\", [\"status\", ...]) without --no-optional-locks",
         edits={FILTREE: append('\nexport const probeGit = () => exec("git", ["status", "--porcelain"]);\n')}),
    dict(id="C23", tool="ui", expect="[C23]", what="CJK characters in README.md",
         edits={"README.md": append("\n<!-- 探测 -->\n")}),
    dict(id="C24", tool="ui", expect="[C24]", what="a hardcoded local path in README.md",
         edits={"README.md": append("\nC:\\Users\\alice\\repo\n")}),
    dict(id="C25", tool="ui", expect="[C25]", what="a 'warn' rule in .oxlintrc.json",
         edits={".oxlintrc.json": insert_before('"no-undef": "error",', '"no-debugger": "warn",\n    ')}),
    dict(id="C26", tool="ui", expect="[C26]", what="place: left in awsome-filetree mod.json",
         edits={"mods/awsome-filetree/mod.json": replace('"place": "none"', '"place": "left"')}),
    dict(id="C27", tool="ui", expect="[C27]", what="exec(\"prettier\", ...) in awsome-filetree",
         edits={FILTREE: append('\nexport const probeFmt = () => exec("prettier", ["--write", "."]);\n')}),
    dict(id="C28", tool="ui", expect="[C28]", what="a non-directive comment in awsome-filetree",
         edits={FILTREE: append("\n// stray comment\n")}),
    dict(id="C29", tool="ui", expect="[C29]", what="closeOverlay() inside close() teardown hook",
         edits={FILTREE: append('\nexport class ProbeClose {\n  close() {\n    closeOverlay("x");\n  }\n}\n')}),
    dict(id="C30", tool="ui", expect="[C30]", what="InputState.new() inside render()",
         edits={FILTREE: append("\nexport class ProbeRender {\n  render() {\n    return InputState.new({});\n  }\n}\n")}),
    dict(id="C33", tool="ui", expect="[C33]", what="static tooltip echoing visible child label",
         edits={FILTREE: append('\nexport function probeEcho() {\n  return div().tooltip("Save").child("Save");\n}\n')}),
    dict(id="C34", tool="ui", expect="[C34]", what="nullable HScrollbar() passed directly to .child()",
         edits={FILTREE: append('\nexport function probeNullableChild() {\n  return div().child(HScrollbar({}));\n}\n')}),
    dict(id="oxlint no-undef", tool="lint", expect=(FILTREE, "no-undef"), what="setTimeout in a mod (not a Herdr global)",
         edits={FILTREE: append("\nexport function probeLater() {\n  setTimeout(() => {}, 10);\n}\n")}),
    dict(id="oxlint no-unused-vars", tool="lint", expect=(FILTREE, "no-unused-vars"), what="an unused import added to a mod",
         edits={FILTREE: prepend('import { probeUnused } from "gpui-base";\n')}),
    dict(id="oxlint import/named", tool="lint", expect=(FILTREE, "named"), what="importing a name util.js does not export (and using it)",
         edits={FILTREE: prepend('import { doesNotExist } from "./util.js";\nexport const probeUse = doesNotExist;\n')}),
    dict(id="oxfmt CRLF", tool="lint", expect=("scripts/probe-format.js",), what="a JS file with CRLF line endings",
         edits={"scripts/probe-format.js": create(b"export const probe = 1;\r\n")}),
    dict(id="oxfmt format", tool="lint", expect=("scripts/probe-format.js",), what="a JS file that is badly formatted (LF)",
         edits={"scripts/probe-format.js": create(b"export   const probe =   {a:1,\n    b :2}\n")}),
    dict(id="sonarjs cognitive-complexity", tool="lint", expect=("scripts/probe-cognitive.js", "cognitive-complexity"),
         what="a function nested five loops and ifs deep, in a file that is not in the baseline",
         edits={"scripts/probe-cognitive.js": create(PROBE_COGNITIVE)}),
    dict(id="oxlint complexity", tool="lint", expect=("scripts/probe-complexity.js", "complexity"),
         what="a function with cyclomatic complexity over 20, in a file that is not in the baseline",
         edits={"scripts/probe-complexity.js": create(PROBE_COMPLEXITY)}),
    dict(id="knip unused export", tool="cmd", cmd="npm run --silent unused", expect="probeUnusedExport",
         what="an exported function nobody imports, in a non-shared mod file",
         edits={"mods/awsome-filetree/util.js": append("\nexport function probeUnusedExport() {\n  return 1;\n}\n")}),
    dict(id="depcruise cross-mod import", tool="cmd", cmd="npm run --silent deps",
         expect="no-cross-mod-import", what="mods/awsome-tabs importing ../awsome-menu/menu.js",
         edits={"mods/awsome-tabs/main.js": prepend('import "../awsome-menu/menu.js";\n')}),
    dict(id="depcruise cycle", tool="cmd", cmd="npm run --silent deps",
         expect="no-circular", what="two files importing each other",
         edits={"mods/awsome-tabs/probe-a.js": create('import "./probe-b.js";\n'), "mods/awsome-tabs/probe-b.js": create('import "./probe-a.js";\n')}),
]


def lint_count(text, tokens):
    blocks = re.split(r"\r?\n\s*\r?\n", text.replace("\\", "/"))
    return sum(1 for block in blocks if all(t in block for t in tokens))


def check_case(dest, case, clean_lint, results):
    edits = case["edits"]
    saved = {}
    created = []
    try:
        for rel, edit in edits.items():
            full = os.path.join(dest, rel)
            if os.path.exists(full):
                with open(full, "rb") as f:
                    saved[rel] = f.read()
            else:
                created.append(full)
                os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, "wb") as f:
                f.write(edit(saved.get(rel)))
        if case["tool"] == "ui":
            code, out = run(PY + ["scripts/ui-check.py"], dest)
            ok = code != 0 and case["expect"] in out
            detail = "" if ok else f"exit {code}, output lacks {case['expect']}"
        elif case["tool"] == "cmd":  # a shell command in the copy: must fail and print the expected token
            code, out = run(["sh", "-c", case["cmd"]], dest)
            ok = code != 0 and case["expect"] in out
            detail = "" if ok else f"exit {code}, output lacks {case['expect']}"
        else:
            _, out = run(LINT, dest)
            tokens = case["expect"]
            found = lint_count(out, tokens)
            base = lint_count(clean_lint, tokens)
            ok = found > base
            detail = "" if ok else f"{found} finding line(s) with {tokens}, clean copy has {base}"
    finally:
        for rel, content in saved.items():
            with open(os.path.join(dest, rel), "wb") as f:
                f.write(content)
        for full in created:
            os.remove(full)
    results.append((case["id"], ok, case["what"] + ("" if ok else f" - {detail}")))


def main():
    dest = tempfile.mkdtemp(prefix="check-checks-")
    results = []
    try:
        make_copy(dest)
        code, out = run(PY + ["scripts/ui-check.py"], dest)
        results.append(("clean", code == 0, "clean copy passes scripts/ui-check.py" + ("" if code == 0 else f" - exit {code}: {out[:300]}")))
        _, clean_lint = run(LINT, dest)
        for case in CASES:
            check_case(dest, case, clean_lint, results)
    finally:
        unlink_tools(dest)  # the shared node_modules link is removed, never followed
        def unlock(fn, path, _exc):
            os.chmod(path, stat.S_IWRITE)
            fn(path)
        shutil.rmtree(dest, onerror=unlock)
    for cid, ok, what in results:
        print(f"{'PASS' if ok else 'FAIL'}  {cid}: {what}")
    failed = [r for r in results if not r[1]]
    print(f"check-checks: {len(results) - len(failed)} of {len(results)} pass" if not failed else f"check-checks: {len(failed)} FAIL")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
