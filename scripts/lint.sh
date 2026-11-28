#!/bin/sh
# Lint and format check. oxlint (repo rules in .oxlintrc.json: undefined names, missing imports, unused
# variables, ...) and oxfmt --check (.oxfmtrc.json: formatting, LF line endings). Fails on any lint error
# or any file that is not formatted. A missing tool is reported and skipped, with the install command.
cd "$(git rev-parse --show-toplevel)" || exit 1
status=0
for tool in oxlint oxfmt; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "lint: $tool not found, skipped. Install: npm i -g oxlint oxfmt"
    continue
  fi
  case "$tool" in
    oxlint) "$tool" || status=1 ;;
    oxfmt) "$tool" --check || status=1 ;;
  esac
done
exit "$status"
