<!-- markdownlint-configure-file { "MD024": { "siblings_only": true } } -->
# Changelog

All notable changes to `awsome-herdr` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Conventional Commits](https://www.conventionalcommits.org/).

## [Unreleased]

## [1.3.1] - 2026-12-27

### Fixed

- Fixed Mermaid diagrams showing on a black block in `awsome-viewer` when drawn by `mermaid.ink`; their background is transparent again, and old cached images are no longer used.

## [1.3.0] - 2026-12-25

### Added

- **Agents & templates editor (`awsome-config`)**: Added an `Agents & templates` section listing detected system agents (`Claude`, `Codex`, `Pi`, `OpenCode`) with launch commands and an inline editor for creating, editing, and deleting `hc templates`.
- **Per-group AGY & multi-account Claude quotas (`awsome-statusline`)**: Split Antigravity status bar items by model family (`AGY Gem` / `AGY Cld`) while skipping disabled buckets, and added `claude-swap list --json` support to show independent quota cards and bar chips per Claude account.
- **Rich GitHub-style Markdown preview (`awsome-viewer`)**: Added borderless interactive Mermaid diagram preview (transparent PNG cache, local `mmdc` fallback, hover pan/zoom toolbar, and standalone `.mermaid`/`.mmd` file support), GitHub alert callouts (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`), toggleable YAML Frontmatter metadata table, `diff` line highlighting, collapsible `<details>` blocks, nested task list checkboxes, and clickable footnote jump/backlinks.

## [1.2.0] - 2026-12-23

### Added

- **Modular status bar with drag reorder (`awsome-statusline`)**: Rebuilt the status bar around independent, toggleable widgets with long-press magnetic drag-to-reorder and per-widget visibility persistence.
- **Working directory, listening ports & zoom widgets (`awsome-statusline`, `awsome-viewer`, `awsome-filetree`, `awsome-changes`)**: Added `cwd` + `branch` chips, live listening `ports` scanner with process kill confirmation, `scrollback` jump-to-bottom indicator, and `zoom` menu plus `Alt+Wheel` zoom across preview, file tree, diff, and status bar surfaces.
- **Agent quota & cache-hit dashboard (`awsome-statusline`)**: Added a cross-platform (Windows, macOS, Linux/WSL) `usage` widget displaying remaining agent quotas, reset timers, and cache-hit rates for Claude, Codex, and Antigravity with configurable bar/percent/compact display and per-agent pin checkboxes.
- **Worktrees manager (`awsome-statusline`)**: Added a grid-aligned `worktrees` popup with default split-pane creation (plus new-space toggle), agent attention sorting (`blocked > done > working > main`), one-click `Open in split pane`, and two-step `Clean merged` cleanup.
- **Space-scoped sessions radar & split-pane agent launch (`awsome-statusline`, `awsome-menu`, `awsome-sidebar`)**: Added the `sessions` widget surfacing hidden/background terminals scoped strictly to the active Space with `Open in split pane` and `Split all`, added `Split with agent` and native `hc templates` to `awsome-menu`, and added `Open in split pane` to sidebar sub-agent context menus.

### Fixed

- Fixed `awsome-viewer` flashing and closing on the first file click after switching Spaces by consuming incoming preview requests before Space reconciliation hides the slot.

## [1.1.0] - 2026-12-07

### Added

- **Herdr gallery listing**: Bundled `gallery/` recipes, manifests, and preview cards for the `awsome` layout and every mod on `herdr.dev`, checked in CI via `scripts/gallery.mjs --check`.
- **Machine menu & phone pairing (`awsome-statusline`, `awsome-menu`)**: Machine chip opens a popup with Tailscale and LAN addresses, login user, password hint, and SSH server status; statusline popups open above the bar with `static`, `hoverKeys`, and `mono` entries.
- **File drop & system clipboard (`awsome-filetree`)**: Drop files from the OS file manager into folders, copy/paste files via the system clipboard (`Ctrl+C`/`Ctrl+V`, `Cmd` on macOS) on Windows, WSL, macOS, and Linux, and undo dropped/pasted copies to Trash with `Ctrl+Z`.

### Changed

- Added `markdownlint` to `npm run check`.

### Fixed

- Fixed a cross-instance `inFlight` scan cache deadlock in `awsome-changes` that could leave both Changes and History permanently blank until reload; expired or invalidated `inFlight` entries and forced/stale refreshes now recover automatically.
- Corrected outdated documentation claims (including removing the clickable Branch chip claim).

## [1.0.0] - 2026-12-04

First complete release: nine mods, layout, themes and keybindings for Herdr 0.1.20 and herdr-core 0.1.23, with a promo site and one-line installers.

### Added

- **Promo site and docs**: GitHub Pages site at <https://clydeshen.github.io/awsome-herdr/> (Astro + Starlight) with a landing page, a hero video, a mod gallery and Markdown docs for every mod, deployed by `.github/workflows/pages.yml`.
- **One-line installers**: `get.sh` (macOS, Linux, WSL) and `get.ps1` (Windows through Git Bash).
- **Herdr 0.1.20 support**: Settings > Look options for the `awsome` layout (`pane_gaps`, `sidebar_button`, `space_marks`, `helpers`), letter space marks, a hideable sidebar, WSL-mode file and command handling (shared `host-os.js`), and agent recency from the core's `since`.
- **Upgrade process**: `herdr-upgrade` skill and `scripts/herdr-upgrade-report.py`.
- **Diff review & agent handoff (`awsome-changes`)**: GitHub-style inline and split diff review comments (`+` gutter button, drag / `Shift+Click` line ranges, inline pending comment editing, outdated badges, file comment counts, and **Finish review** popover sending Markdown feedback to an active agent).
- **AI code editing & conflict comparison (`awsome-viewer`)**: `Ctrl+K` (`Cmd+K`) AI edit bar with live hunk-by-hunk review (`Keep` / `Revert`, `Undo`, `Keep all`, `Revert all`) and save-conflict `Compare` mode (`Mine` / `Disk`, `Use disk`, `Save merged`).
- **Git operations & conflict resolution (`awsome-changes`, `awsome-statusline`, `awsome-config`)**:
  - Sync/pull/push/fetch with upstream ahead/behind status (`↓N ↑N`), background fetch, Publish Branch, smart Commit & Push / Sync, branch switching/creation, Undo Last Commit, AI commit message generation with multi-file instructions and custom agent command, and status bar sync/branch actions.
  - Batch 2 Git operations: Merge, Rebase branch, Pull (rebase), Fetch (prune), Rename/Delete branch, Stash staged, Drop all stashes, History commit context menus (`Checkout`, `Create branch from`, `Cherry pick`, `Copy full hash`), in-place Stash details (`Apply`/`Pop`/`Drop` with untracked files), and `Open file (HEAD)`.
  - Conflict resolution: in-progress Merge/Rebase/Cherry-pick/Revert banners (`Continue` / `Abort`), per-hunk `Current` / `Incoming` / `Both` resolution, undo, stage guard for unresolved conflicts, and resizable live `Result` pane with synchronized scrolling.
  - `Next repository with changes` (`Alt+N` / `Ctrl+Alt+N`).
- **File explorer enhancements (`awsome-filetree`)**: Content search view, drag-to-move files into folders, `Open diff` context menu action, and configurable row detail columns/thresholds in `awsome-config`.
- **Sidebar, status bar & viewer polish**: Agent right-click context menu (`awsome-sidebar`), status bar item visibility menu (`awsome-statusline`), and `Open in editor` icon beside file names (`awsome-viewer`).
- **Quality gates & open-source infrastructure**: `oxfmt`, `oxlint` + `sonarjs` (cyclomatic complexity `<= 20`), `dependency-cruiser`, `knip`, `scripts/ui-check.py` (27 checks including `C21`–`C27`), `scripts/check-checks.py` fault-injection suite, ASCII-only `commit-msg` hook, modular `.agents/rules/*.md`, English `docs/ARCHITECTURE.md`, redesigned `README.md` / `CLAUDE.md`, `LICENSE` (MIT), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, GitHub Issue/PR templates, Dependabot, and GitHub Actions CI (`check`, `shellcheck`, `markdownlint`, `links`).

### Changed

- **Toolchain**: Node 26 LTS (`.node-version`, engines `>=24`), SHA-pinned GitHub Actions, grouped Dependabot updates for the root and `site/`.
- **Performance & caching**: Added Stale-While-Revalidate LRU caches for viewer files and Git diffs, shared cross-instance Git scan/top-level caching (`repo-cache.js`), file tree render cache (`treeCache`), 0ms optimistic single-file Stage/Unstage, parallelized Git/config/filetree/menu I/O, deduplicated `setShared` broadcasts, throttled background polling (`window()?.active`), capped icon folder watchers to primary instances, and fast search indexing via `git ls-files` / `rg` / `fd`.
- **Settings & architecture cleanup**: Unified shortcuts onto `keys.json` as single source of truth in `awsome-config`, simplified `awsome-viewer` `.cache/` cleanup to coarse dirty/running sweep, replaced `afterGit` polling with completion callbacks, extracted shared pure helpers (`lru.js`, `later.js`, `request-queue.js`, `key-caption.js`), decoupled `Object.keys` snapshot tests, and aligned toolbar button visibility in `awsome-tabs` with installed `awsome-*` mods.

### Fixed

- Remember `awsome-viewer` preview slot state per Space and auto-hide/restore cleanly on Space switches (preserving unsaved drafts silently).
- Fix Windows `\\?\` verbatim path prefix stripping in `awsome-changes` watch filtering, missing `window` import in `awsome-config`, cross-mod `awsome-statusline.click` write in `awsome-viewer`, and untracked files in `View stash`.
- Fix commit timeout handling, confirmation dialog framing, refresh spinner stop alignment, and multi-line `oxlint` diagnostic block matching in `scripts/check-checks.py`.

### Removed

- Removed 4 dead settings shadowed by `localStorage` (`awsome-changes` `default.*`, `awsome-filetree` `row.detail`) and redundant defaults in bundled `mod.json` files.
- Removed expired/Chinese docs (`docs/AUDIT-2026-12-02.md`, `docs/RULES.md`, `docs/REQUIREMENTS.md`) after migrating rules to `.agents/rules/` and specs to `docs/ARCHITECTURE.md`.
