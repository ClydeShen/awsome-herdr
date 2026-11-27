#!/bin/sh
# Undefined names in the mods (eslint no-undef) and the Node tests. Errors only; needs node and npx.
cd "$(git rev-parse --show-toplevel)" || exit 1
command -v npx >/dev/null 2>&1 || { echo "lint: npx not found, skipped"; exit 0; }
npx --yes eslint@9 -c eslint.config.mjs "mods/**/*.js" "tests/**/*.mjs"
