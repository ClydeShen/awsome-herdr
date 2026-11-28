#!/bin/sh
# herdr-app check for each mod with staged or unstaged changes. Skipped silently when herdr-app is not on PATH.
# Called by the "mods" script in package.json (npm run check runs it last).
cd "$(git rev-parse --show-toplevel)" || exit 1

command -v herdr-app >/dev/null 2>&1 || exit 0

mods=$( (git diff --name-only HEAD; git diff --cached --name-only) | sed -n 's|^mods/\([^/]*\)/.*|\1|p' | sort -u)
for m in $mods; do
  herdr-app check "mods/$m" || {
    echo "check-mods: herdr-app check mods/$m failed. Load the mod in Herdr and read the error with: herdr-app status." >&2
    exit 1
  }
done
