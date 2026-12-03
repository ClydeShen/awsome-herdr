#!/bin/sh
# Install finished mods into the live Herdr while the user works. The only way a repo mod goes into the live
# home. It refuses unfinished work (a failing `herdr-app check`, or a temporary "probe-" left in a file), keeps
# the old live copy in a backup, and after the install waits for Herdr to re-render: it fails if Herdr reports
# errors or overlays, or if the live copy still differs from the repo or contains "probe-".
#   sh scripts/live-sync.sh <mod>...          e.g. sh scripts/live-sync.sh awsome-menu
# Env: HERDR_APP_HOME (default ~/.config/herdr-app); LIVE_SYNC_WAIT (seconds before the status check, default 15);
#      LIVE_SYNC_NO_STATUS=1 skips the status check and the wait (tests only).
set -u

die() {
  echo "live-sync: $*" >&2
  exit 1
}

[ $# -gt 0 ] || { echo "usage: sh scripts/live-sync.sh <mod>..." >&2; exit 2; }
root=$(git rev-parse --show-toplevel) || exit 1
cd "$root" || exit 1
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
stamp=$(date +%Y%m%d-%H%M%S)
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "$tmp"' EXIT

# Files that are not part of a mod's source: Herdr's generated typings, the jsconfig and the cache.
repo_files() { # repo_files <dir> : relative paths of the mod's files, one per line
  (cd "$1" && find . -type f ! -path './.cache/*' ! -name gpui-kit.d.ts ! -name jsconfig.json | sed 's|^\./||' | sort)
}
probe_in() { # probe_in <dir> : true if a file there contains "probe-"
  grep -rq --exclude=gpui-kit.d.ts --exclude=jsconfig.json --exclude-dir=.cache "probe-" "$1"
}

# Pass 1: refuse before anything is copied.
for m in "$@"; do
  case "$m" in
    ""|.*|*/*) die "'$m' is not a mod name" ;;
  esac
  [ -d "mods/$m" ] || die "mods/$m does not exist"
  if ! out=$(herdr-app check "mods/$m" 2>&1); then
    echo "$out" >&2
    die "mods/$m fails herdr-app check; nothing was installed"
  fi
  probe_in "mods/$m" && die "mods/$m contains 'probe-' (a temporary probe); remove it first; nothing was installed"
done

# Pass 2: back up the live copy, copy the files that differ, move live-only .js files into the backup.
mkdir -p "$home/mods" "$home/backup" || die "cannot create $home/mods"
for m in "$@"; do
  live="$home/mods/$m"
  backup="$home/backup/$m-$stamp"
  if [ -d "$live" ]; then
    if ! mkdir -p "$backup" || ! cp -R "$live/." "$backup/"; then
      die "backup of $live failed"
    fi
    echo "backup: $live -> $backup"
  fi
  mkdir -p "$live" || die "cannot create $live"

  repo_files "mods/$m" > "$tmp/repo"
  while IFS= read -r f; do
    # Settings files hold the user's choices (awsome-config writes them in the live copy): merge, never overwrite.
    case "$f" in
      mod.json | config.json)
        if [ -f "$live/$f" ]; then
          if ! cmp -s "mods/$m/$f" "$live/$f"; then
            python -B scripts/merge-settings.py "mods/$m/$f" "$live/$f" || die "cannot merge $f"
            echo "merged (your values kept): mods/$m/$f"
          fi
          continue
        fi ;;
    esac
    if ! cmp -s "mods/$m/$f" "$live/$f"; then
      if ! mkdir -p "$(dirname "$live/$f")" || ! cp "mods/$m/$f" "$live/$f"; then
        die "copy of $f failed"
      fi
      echo "copied: mods/$m/$f"
    fi
  done < "$tmp/repo"

  if [ -d "$live" ]; then
    (cd "$live" && find . -type f -name '*.js' ! -path './.cache/*' | sed 's|^\./||' | sort) > "$tmp/live-js"
    while IFS= read -r f; do
      if [ ! -f "mods/$m/$f" ]; then
        if ! mkdir -p "$(dirname "$backup/$f")" || ! mv "$live/$f" "$backup/$f"; then
          die "cannot move $f to the backup"
        fi
        echo "moved to backup: $live/$f"
      fi
    done < "$tmp/live-js"
  fi
done

# Pass 3: give Herdr time to re-render, then fail on errors or overlays.
if [ "${LIVE_SYNC_NO_STATUS:-0}" != 1 ]; then
  sleep "${LIVE_SYNC_WAIT:-15}"
  if ! st=$(herdr-app status 2>&1); then
    echo "$st" >&2
    die "herdr-app status failed; check Herdr by hand"
  fi
  if ! printf '%s' "$st" | python -B -c 'import json,sys; s=json.load(sys.stdin); sys.exit(1 if s.get("errors") or s.get("overlays") else 0)'; then
    echo "$st" >&2
    die "Herdr reports errors or overlays (above); the live copy needs a look"
  fi
fi

# Pass 4: the live copy is exactly the repo's, and has no probe.
for m in "$@"; do
  live="$home/mods/$m"
  diff -rq -x .cache -x gpui-kit.d.ts -x jsconfig.json -x mod.json -x config.json "mods/$m" "$live" > "$tmp/diff"
  # The settings files may differ (the user's values); every key the repo has must be there.
  for f in mod.json config.json; do
    [ -f "mods/$m/$f" ] || continue
    [ -f "$live/$f" ] || die "live $live lacks $f"
    python -B scripts/merge-settings.py --check "mods/$m/$f" "$live/$f" || die "live $live/$f lacks settings the repo has"
  done
  # An empty folder carries no code (git does not track one), so diff's "Only in ...: <folder>" for it is not a difference.
  : > "$tmp/real"
  while IFS= read -r line; do
    case "$line" in
      "Only in "*": "*)
        where=${line#Only in }
        where=${where%%: *}
        name=${line#*: }
        if [ -d "$where/$name" ] && [ -z "$(find "$where/$name" -type f)" ]; then continue; fi ;;
    esac
    echo "$line" >> "$tmp/real"
  done < "$tmp/diff"
  if [ -s "$tmp/real" ]; then
    cat "$tmp/real" >&2
    die "live $live still differs from mods/$m"
  fi
  probe_in "$live" && die "live $live contains 'probe-'"
done

echo "live-sync: installed $* into $home/mods; Herdr reports no errors or overlays"
