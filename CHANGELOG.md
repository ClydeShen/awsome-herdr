# Changelog

All notable changes to `awsome-herdr` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Conventional Commits](https://www.conventionalcommits.org/).

## [Unreleased]

### Added

- **Diff review & agent handoff (`awsome-changes`)**: GitHub-style inline and split diff review comments (`+` gutter button, drag / `Shift+Click` line ranges, inline pending comment editing, outdated badges, file comment counts, and **Finish review** popover sending Markdown feedback to an active agent).
- **AI code editing & conflict comparison (`awsome-viewer`)**: `Ctrl+K` (`Cmd+K`) AI edit bar with live hunk-by-hunk review (`Keep` / `Revert`, `Undo`, `Keep all`, `Revert all`) and save-conflict `Compare` mode (`Mine` / `Disk`, `Use disk`, `Save merged`).
- **Git operations & conflict resolution (`awsome-changes`, `awsome-statusline`, `awsome-config`)**:
  - Sync/pull/push/fetch with upstream ahead/behind status (`↓N ↑N`), background fetch, Publish Branch, smart Commit & Push / Sync, branch switching/creation, Undo Last Commit, AI commit message generation with multi-file instructions and custom agent command, and status bar sync/branch actions.
  - Batch 2 Git operations: Merge, Rebase branch, Pull (rebase), Fetch (prune), Rename/Delete branch, Stash staged, Drop all stashes, History commit context menus (`Checkout`, `Create branch from`, `Cherry pick`, `Copy full hash`), in-place Stash details (`Apply`/`Pop`/`Drop` with untracked files), and `Open file (HEAD)`.
  - Conflict resolution: in-progress Merge/Rebase/Cherry-pick/Revert banners (`Continue` / `Abort`), per-hunk `Current` / `Incoming` / `Both` resolution, undo, stage guard for unresolved conflicts, and resizable live `Result` pane with synchronized scrolling.
  - `Next repository with changes` (`Alt+N` / `Ctrl+Alt+N`).
- **File explorer enhancements (`awsome-filetree`)**: Content search view (`Ctrl+Shift+F`), drag-to-move files into folders, `Open diff` context menu action, and configurable row detail columns/thresholds in `awsome-config`.
- **Sidebar, status bar & viewer polish**: Agent right-click context menu (`awsome-sidebar`), status bar item visibility menu (`awsome-statusline`), and `Open in editor` icon beside file names (`awsome-viewer`).
- **Quality gates & open-source infrastructure**: `oxfmt`, `oxlint` + `sonarjs` (cyclomatic complexity `<= 20`), `dependency-cruiser`, `knip`, `scripts/ui-check.py` (27 checks including `C21`–`C27`), `scripts/check-checks.py` fault-injection suite, ASCII-only `commit-msg` hook, modular `.agents/rules/*.md`, English `docs/ARCHITECTURE.md`, redesigned `README.md` / `CLAUDE.md`, `LICENSE` (MIT), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, GitHub Issue/PR templates, Dependabot, and GitHub Actions CI (`check`, `shellcheck`, `markdownlint`, `links`).

### Changed

- **Performance & caching**: Added Stale-While-Revalidate LRU caches for viewer files and Git diffs, shared cross-instance Git scan/top-level caching (`repo-cache.js`), file tree render cache (`treeCache`), 0ms optimistic single-file Stage/Unstage, parallelized Git/config/filetree/menu I/O, deduplicated `setShared` broadcasts, throttled background polling (`window()?.active`), capped icon folder watchers to primary instances, and fast search indexing via `git ls-files` / `rg` / `fd`.
- **Settings & architecture cleanup**: Unified shortcuts onto `keys.json` as single source of truth in `awsome-config`, simplified `awsome-viewer` `.cache/` cleanup to coarse dirty/running sweep, replaced `afterGit` polling with completion callbacks, extracted shared pure helpers (`lru.js`, `later.js`, `request-queue.js`, `key-caption.js`), decoupled `Object.keys` snapshot tests, and aligned toolbar button visibility in `awsome-tabs` with installed `awsome-*` mods.

### Fixed

- Remember `awsome-viewer` preview slot state per Space and auto-hide/restore cleanly on Space switches (preserving unsaved drafts silently).
- Fix Windows `\\?\` verbatim path prefix stripping in `awsome-changes` watch filtering, missing `window` import in `awsome-config`, cross-mod `awsome-statusline.click` write in `awsome-viewer`, and untracked files in `View stash`.
- Fix commit timeout handling, confirmation dialog framing, refresh spinner stop alignment, and multi-line `oxlint` diagnostic block matching in `scripts/check-checks.py`.

### Removed

- Removed 4 dead settings shadowed by `localStorage` (`awsome-changes` `default.*`, `awsome-filetree` `row.detail`) and redundant defaults in bundled `mod.json` files.
- Removed expired/Chinese docs (`docs/AUDIT-2026-12-02.md`, `docs/RULES.md`, `docs/REQUIREMENTS.md`) after migrating rules to `.agents/rules/` and specs to `docs/ARCHITECTURE.md`.
