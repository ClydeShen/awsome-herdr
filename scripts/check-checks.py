#!/usr/bin/env python3
"""Tests for the checkers: each case injects ONE mistake into a copy of the repository and expects the
checker to catch it. A check that misses its own mistake fails here before it fails in a commit.

  python scripts/check-checks.py    slow (about a minute); not in pre-commit. Run it after changing a check.

The repository itself is never written to. Each case edits the copy, runs the tool there, and restores
the copy. Exit 1 if any case fails.
"""
import os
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
    # The copy is a repository of its own, so that git ls-files (used by C19) and lint.sh see the same files.
    subprocess.run(["git", "-c", "core.autocrlf=false", "init", "-q"], cwd=dest, check=True)
    subprocess.run(["git", "-c", "core.autocrlf=false", "add", "-A"], cwd=dest, check=True)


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


def create(text):
    return lambda b: text


# ── cases ──────────────────────────────────────────────────────────────────────────────────────────────
# tool "ui": scripts/ui-check.py must exit non-zero and print the check code.
# tool "lint": scripts/lint.sh must report one more finding (all tokens on one line) than the clean copy.
FILTREE = "mods/awsome-filetree/main.js"
CASES = [
    dict(id="C5", tool="ui", expect="[C5]", what="one copy of a shared file changed",
         edits={"mods/awsome-menu/menu.js": append("\n// probe: this copy only\n")}),
    dict(id="C8", tool="ui", expect="[C8]", what="a multi-line menu entry with icon UI(\"x\") and label \"Open in tab\"",
         edits={"mods/awsome-menu/main.js": insert_before('{ id: "looks", label: "Appearance',
                '{\n        id: "probe",\n        label: "Open in tab",\n        icon: UI("x"),\n        run: () => this.probe(),\n      },\n      ')}),
    dict(id="C14", tool="ui", expect="[C14]", what="a 15-word UI string in a .tooltip() call",
         edits={FILTREE: append('\nexport const probeTip = (el) => el.tooltip("Open the selected file in a new tab so it stays visible while you work");\n')}),
    dict(id="C16", tool="ui", expect="[C16]", what="exec(\"git\", [\"commit\", ...]) in awsome-filetree",
         edits={FILTREE: append('\nexport const probeCommit = () => exec("git", ["commit", "-m", "x"]);\n')}),
    dict(id="C17", tool="ui", expect="[C17]", what="an async timer callback, wrapped over several lines",
         edits={FILTREE: append("\nexport function probeTimer(cx) {\n  cx.timer.after(\n    10,\n    async (cx) => {},\n  );\n}\n")}),
    dict(id="C18", tool="ui", expect="[C18]", what="setShared of another mod's key in awsome-filetree",
         edits={FILTREE: append('\nexport const probeShared = () => setShared("awsome-viewer.comments", []);\n')}),
    dict(id="C19", tool="ui", expect="[C19]", what="a CRLF line ending in docs/BASELINE.md",
         edits={"docs/BASELINE.md": append("probe\r\n")}),
    dict(id="C20", tool="ui", expect="[C20]", what="a handler (.on_click) inside a v_virtual_list row renderer",
         edits={FILTREE: append('\nexport const probeRows = (rows) =>\n  v_virtual_list(\n    "probe-rows",\n    rows.length,\n    rows.map(() => 20),\n'
                                '    (i) => i,\n    (range) => rows.slice(range.start, range.end).map((r) => div().on_click(() => {}).child(r)),\n  );\n')}),
    dict(id="C20 (through a method)", tool="ui", expect="[C20]", what="a handler in a method the row renderer calls",
         edits={FILTREE: append('\nexport const probeMethods = {\n  rows(rows) {\n    return v_virtual_list("probe-rows", rows.length, [], (i) => i, (range) => range.map((i) => this.row(i)));\n  },\n'
                                '  row(i) {\n    return div().on_mouse_down(() => {});\n  },\n};\n')}),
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
]


def lint_count(text, tokens):
    return sum(1 for line in text.splitlines() if all(t in line for t in tokens))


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
        else:
            _, out = run(["sh", "scripts/lint.sh"], dest)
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
        _, clean_lint = run(["sh", "scripts/lint.sh"], dest)
        for case in CASES:
            check_case(dest, case, clean_lint, results)
    finally:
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
