#!/usr/bin/env python3
"""Evidence report for a Herdr upgrade: what changed between two herdr-app (and herdr-core) releases
and where it touches these mods. Read-only. Prints Markdown; save it under bot/research/ (git-ignored).

  python scripts/herdr-upgrade-report.py --from v0.1.18 --to v0.1.20 [--core-from v0.1.21 --core-to v0.1.23]
      [--herdr-src D:/Repos/herdr-app]

Steps of the herdr-upgrade skill (.agents/skills/herdr-upgrade/SKILL.md) that this automates:
  1 changelogs   2 API diff + removed imports   3 default layout and built-in mods we embed
  4 platform branches to review   5 herdr-app check on every mod
Exit 1 when a mod imports a name the new herdr.d.ts no longer exports (a certain break).
"""
import argparse
import glob
import json
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CORE_REPO = "herdrdev/herdr-core"
# Built-in mods whose code or look we copied instead of embedding: a change there needs a manual port.
COPIED = {
    "workspace-chrome": "awsome-sidebar/views/brand.js",
    "sheet-side": "awsome-sidebar letter marks, helpers fold, sidebar hide",
    "sheet-tabs": "awsome-tabs show-sidebar button",
}


def run(args, cwd=None):
    r = subprocess.run(args, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    return r.stdout if r.returncode == 0 else ""


def ver(tag):
    return tuple(int(n) for n in re.findall(r"\d+", tag))


def changelog_since(text, old, new):
    """Sections '## [x.y.z]' with old < x.y.z <= new, newest first, as written."""
    parts = re.split(r"(?m)^(?=## \[)", text)
    keep = []
    for part in parts:
        m = re.match(r"## \[([\d.]+)\]", part)
        if m and ver(old) < ver(m.group(1)) <= ver(new):
            keep.append(part.strip())
    return "\n\n".join(keep) or "(no sections found)"


def herdr_exports(dts):
    names = set(re.findall(r"export (?:declare )?(?:function|const|let|class|type|interface) (\w+)", dts))
    for block in re.findall(r"export \{([^}]*)\}", dts):
        names.update(n.strip().split(" as ")[-1] for n in block.split(",") if n.strip())
    return names


def mod_imports():
    """{name: [files]} for every `import { ... } from "herdr"` in mods/."""
    used = {}
    for path in glob.glob(os.path.join(ROOT, "mods", "*", "**", "*.js"), recursive=True):
        text = open(path, encoding="utf-8").read()
        for block in re.findall(r'import\s*\{([^}]*)\}\s*from\s*"herdr"', text):
            for name in block.split(","):
                name = name.strip().split(" as ")[0].strip()
                if name:
                    used.setdefault(name, []).append(os.path.relpath(path, ROOT).replace(os.sep, "/"))
    return used


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="old", required=True)
    ap.add_argument("--to", dest="new", required=True)
    ap.add_argument("--core-from")
    ap.add_argument("--core-to")
    ap.add_argument("--herdr-src", default=os.path.join(os.path.dirname(ROOT), "herdr-app"))
    a = ap.parse_args()
    src = a.herdr_src
    if not os.path.isdir(os.path.join(src, ".git")):
        sys.exit(f"herdr-app source not found at {src}; clone https://github.com/herdrdev/herdr-app there")
    run(["git", "fetch", "--quiet", "--tags"], cwd=src)
    show = lambda tag, path: run(["git", "show", f"{tag}:{path}"], cwd=src)
    out, broken = [], []

    out.append(f"# Herdr upgrade report: herdr-app {a.old} -> {a.new}")
    installed = run(["herdr-app", "--version"]).strip() if shutil.which("herdr-app") else "herdr-app not on PATH"
    core = run(["hc", "--version"]).strip() if shutil.which("hc") else "hc not on PATH"
    out.append(f"Installed: {installed}; {core}")

    out.append("\n## 1. Changelogs\n\n### herdr-app\n")
    out.append(changelog_since(show(a.new, "CHANGELOG.md"), a.old, a.new))
    if a.core_from and a.core_to:
        raw = run(["gh", "api", f"repos/{CORE_REPO}/contents/CHANGELOG.md", "-H", "Accept: application/vnd.github.raw"])
        out.append("\n### herdr-core\n")
        out.append(changelog_since(raw, a.core_from, a.core_to) if raw else "(gh unavailable; read the core CHANGELOG by hand)")

    out.append("\n## 2. Mod API (defaults/herdr.d.ts)\n")
    diff = run(["git", "diff", a.old, a.new, "--", "defaults/herdr.d.ts"], cwd=src)
    out.append("```diff\n" + ("\n".join(l for l in diff.splitlines() if l[:1] in "+-" and l[:3] not in ("+++", "---")) or "(no change)") + "\n```")
    exports = herdr_exports(show(a.new, "defaults/herdr.d.ts"))
    for name, files in sorted(mod_imports().items()):
        if exports and name not in exports:
            broken.append(f"- `{name}` is gone from herdr.d.ts; imported by {', '.join(sorted(set(files)))}")
    out.append("\nImports the new API no longer exports:\n" + ("\n".join(broken) or "- none"))

    out.append("\n## 3. Default layout and built-in mods our layouts embed\n")
    embedded = set()
    for layout in glob.glob(os.path.join(ROOT, "config", "layouts", "*.json")):
        embedded.update(m for m in re.findall(r'"mod"\s*:\s*"([^"]+)"', open(layout, encoding="utf-8").read()) if not m.startswith("awsome-"))
    changed = set(run(["git", "diff", "--name-only", a.old, a.new, "--", "defaults/mods"], cwd=src).split())
    for mod in sorted(embedded):
        hit = sorted(p for p in changed if p.startswith(f"defaults/mods/{mod}/"))
        out.append(f"- `{mod}`: " + (", ".join(hit) if hit else "unchanged"))
    for mod, ours in sorted(COPIED.items()):
        hit = sorted(p for p in changed if p.startswith(f"defaults/mods/{mod}/"))
        out.append(f"- copied `{mod}` -> {ours}: " + (", ".join(hit) if hit else "unchanged"))
    old_main, new_main = (json.loads(show(t, "defaults/layouts/main.json") or "{}") for t in (a.old, a.new))
    added = sorted(set(new_main) - set(old_main))
    out.append(f"- main.json root keys added: {added or 'none'}")
    if "options" in new_main:
        out.append(f"- main.json Look options: {sorted(new_main['options'])}")
    out.append(f"- built-in mods touched: {sorted({p.split('/')[2] for p in changed if p.count('/') >= 3})}")

    out.append("\n## 4. Platform branches to review (files and commands vs keys and labels)\n")
    for path in sorted(glob.glob(os.path.join(ROOT, "mods", "*", "**", "*.js"), recursive=True)):
        text = open(path, encoding="utf-8").read()
        n = len(re.findall(r"platform\s*===|platform\(\)|\bfilesPlatform\(", text))
        if n:
            out.append(f"- {os.path.relpath(path, ROOT).replace(os.sep, '/')}: {n}")

    out.append("\n## 5. herdr-app check\n")
    if shutil.which("herdr-app"):
        for mod in sorted(glob.glob(os.path.join(ROOT, "mods", "awsome-*"))):
            r = subprocess.run(["herdr-app", "check", mod], capture_output=True, text=True, encoding="utf-8", errors="replace")
            last = (r.stdout + r.stderr).strip().splitlines()[-1:] or [""]
            out.append(f"- {os.path.basename(mod)}: {'pass' if r.returncode == 0 else 'FAIL'} {last[0]}")
            if r.returncode:
                broken.append(f"- herdr-app check failed: {os.path.basename(mod)}")
    else:
        out.append("- skipped: herdr-app not on PATH")

    print("\n".join(out))
    sys.exit(1 if broken else 0)


if __name__ == "__main__":
    main()
