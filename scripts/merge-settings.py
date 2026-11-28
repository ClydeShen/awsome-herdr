#!/usr/bin/env python3
"""Merge a mod's settings file (mod.json, config.json) from the repo into the live copy, keeping the user's values.

  python scripts/merge-settings.py <repo file> <live file>          merge, write the live file
  python scripts/merge-settings.py --check <repo file> <live file>  exit 1 if a repo key is missing from live

The user changes settings in the running Herdr (awsome-config writes the live mod.json), so a plain copy from
the repo would undo their choices. Like install.sh does for settings.json: what the repo adds comes in, and every
value the user already has is left alone. Keys only the live file has are kept too.
"""
import json
import sys


def merge(repo, live):
    """repo's structure, with live's value wherever live has the key; nested objects merge the same way."""
    if isinstance(repo, dict) and isinstance(live, dict):
        out = {k: merge(v, live[k]) if k in live else v for k, v in repo.items()}
        out.update({k: v for k, v in live.items() if k not in repo})
        return out
    return live


def missing(repo, live, path=""):
    """Dotted keys the repo has and live lacks."""
    if not (isinstance(repo, dict) and isinstance(live, dict)):
        return []
    out = []
    for k, v in repo.items():
        where = f"{path}.{k}" if path else k
        out += [where] if k not in live else missing(v, live[k], where)
    return out


def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def main(argv):
    check = argv[:1] == ["--check"]
    repo_path, live_path = argv[1:3] if check else argv[0:2]
    repo, live = load(repo_path), load(live_path)
    if check:
        gone = missing(repo, live)
        for k in gone:
            print(f"merge-settings: {live_path} lacks {k}", file=sys.stderr)
        return 1 if gone else 0
    with open(live_path, "wb") as f:
        f.write((json.dumps(merge(repo, live), ensure_ascii=False, indent=2) + "\n").encode())
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
