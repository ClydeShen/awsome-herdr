# Changelog

All notable changes to `awsome-herdr` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Conventional Commits](https://www.conventionalcommits.org/).

## [Unreleased]

### Added

- Coordinated 9-mod Herdr workspace suite (`awsome-sidebar`, `awsome-tabs`, `awsome-menu`, `awsome-changes`, `awsome-viewer`, `awsome-statusline`, `awsome-filetree`, `awsome-config`, `awsome-icons`).
- Non-destructive `./install.sh` and `./sync.sh` installers with timestamped backups and macOS keybinding merge.
- Automated quality-gate suite (`oxfmt`, `oxlint` + `sonarjs`, `dependency-cruiser`, `knip`, `scripts/ui-check.py` with 27 checks, `node --test`, and `commitlint`).
- Standard open-source repository configuration, GitHub Actions CI (`check`, `shellcheck`, `markdownlint-cli2`, `lychee`), issue/PR templates, and modular agent rules under `.agents/rules/`.
