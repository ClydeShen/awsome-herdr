#!/bin/sh
# One-line installer: clones awsome-herdr into a temp folder, runs its install.sh, and cleans up.
#   curl -fsSL https://clydeshen.github.io/awsome-herdr/get.sh | sh
# Optional environment: AWSOME_HERDR_REF (branch or tag to install), HERDR_APP_HOME (Herdr's folder).
set -eu

REPO_URL=https://github.com/ClydeShen/awsome-herdr.git

say() { printf '%s\n' "$*"; }
fail() { printf 'error: %s\n' "$*" >&2; exit 1; }

is_wsl() {
  [ -n "${WSL_DISTRO_NAME:-}" ] && return 0
  [ -r /proc/version ] && grep -qi microsoft /proc/version
}

# Prints the config folder of the Windows profile when Herdr (a Windows app) runs outside WSL.
wsl_windows_home() {
  command -v wslpath >/dev/null 2>&1 || return 1
  command -v cmd.exe >/dev/null 2>&1 || return 1
  profile=$(cmd.exe /c echo %USERPROFILE% 2>/dev/null | tr -d '\r') || return 1
  [ -n "$profile" ] || return 1
  win=$(wslpath "$profile" 2>/dev/null) || return 1
  [ -d "$win/.config/herdr-app" ] || return 1
  printf '%s\n' "$win/.config/herdr-app"
}

# On WSL the Linux home has no Herdr folder; the Windows profile has it. Exports HERDR_APP_HOME.
pick_wsl_home() {
  [ -z "${HERDR_APP_HOME:-}" ] || return 0
  is_wsl || return 0
  [ ! -d "$HOME/.config/herdr-app" ] || return 0
  if found=$(wsl_windows_home); then
    HERDR_APP_HOME=$found
    export HERDR_APP_HOME
    say "WSL detected: using the Windows profile's Herdr folder $HERDR_APP_HOME"
  fi
}

python3_works() { python3 -c 'import sys; sys.exit(0 if sys.version_info[0] == 3 else 1)' >/dev/null 2>&1; }

# install.sh calls python3. On Windows, python.org installs python and py only; add a python3 shim then.
ensure_python3() {
  python3_works && return 0
  for cand in "python" "py -3"; do
    # shellcheck disable=SC2086
    if $cand -c 'import sys; sys.exit(0 if sys.version_info[0] == 3 else 1)' >/dev/null 2>&1; then
      shim="$1/shim"
      mkdir -p "$shim"
      printf '#!/bin/sh\nexec %s "$@"\n' "$cand" >"$shim/python3"
      chmod +x "$shim/python3"
      PATH="$shim:$PATH"
      export PATH
      python3_works && return 0
    fi
  done
  return 1
}

install_hint() {
  case "$(uname -s 2>/dev/null)" in
    Darwin) say "  macOS:   brew install $1" ;;
    MINGW* | MSYS* | CYGWIN*) say "  Windows: winget install $2" ;;
    *) say "  Linux:   sudo apt install $1   (or your package manager's equivalent)" ;;
  esac
}

main() {
  command -v git >/dev/null 2>&1 || {
    say "git is needed but was not found. Install it, then run this again:"
    install_hint git Git.Git
    exit 1
  }

  tmp=$(mktemp -d "${TMPDIR:-/tmp}/awsome-herdr.XXXXXX") || fail "could not create a temp folder."
  trap 'rm -rf "$tmp"' EXIT
  trap 'exit 1' HUP INT TERM

  ensure_python3 "$tmp" || {
    say "python3 (Python 3) is needed but was not found. Install it, then run this again:"
    install_hint python3 Python.Python.3.13
    exit 1
  }

  pick_wsl_home

  say "Cloning ${REPO_URL}${AWSOME_HERDR_REF:+ ($AWSOME_HERDR_REF)}"
  if [ -n "${AWSOME_HERDR_REF:-}" ]; then
    git clone --quiet --depth 1 --branch "$AWSOME_HERDR_REF" "$REPO_URL" "$tmp/repo" || fail "clone failed."
  else
    git clone --quiet --depth 1 "$REPO_URL" "$tmp/repo" || fail "clone failed."
  fi

  sh "$tmp/repo/install.sh"
}

# Sourcing with AWSOME_HERDR_SOURCED=1 loads the functions without installing (used by tests).
[ "${AWSOME_HERDR_SOURCED:-}" = 1 ] || main
