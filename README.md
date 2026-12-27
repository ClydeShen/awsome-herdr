<div align="center">

# awsome-herdr

**A file tree, code editor, Git client, and diff reviewer built natively inside [Herdr](https://herdr.dev/).**

[![License: MIT](https://img.shields.io/badge/License-MIT-0F172A.svg?style=flat-square)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/ClydeShen/awsome-herdr/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/ClydeShen/awsome-herdr/actions/workflows/ci.yml)
[![Herdr](https://img.shields.io/badge/Herdr-0.1.20%2B-1E293B.svg?style=flat-square)](https://herdr.dev/)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-334155.svg?style=flat-square)](#install)
[![Mods](https://img.shields.io/badge/Mods-9%20Coordinated-A16207.svg?style=flat-square)](#layout)

[Why this exists](#why-this-exists) · [Mod by mod](#mod-by-mod) · [Install](#install) · [First minute](#first-minute) · [Layout](#layout) · [Shortcuts](#shortcuts) · [Architecture](docs/ARCHITECTURE.md)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cover-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/cover-light.webp">
  <img alt="awsome-herdr cover: review where the agent works, with files, changes, and diffs beside the terminals" src="docs/assets/cover-light.webp">
</picture>

<sub>Nine coordinated mods inside Herdr: Spaces, File Tree, Code Viewer, Split Diff, and unified Settings.</sub>

</div>

## Why this exists

Herdr runs terminal coding agents well. Moving back to an external IDE every time you need to inspect a file, stage a change, or review a diff breaks that loop.

`awsome-herdr` puts those pieces inside Herdr as 9 coordinated native mods, so file browsing, inline agent edits, PR-style diff reviews, and Git history stay next to your terminals.

| Area | Stock Herdr | With `awsome-herdr` |
| :--- | :--- | :--- |
| Spaces and agents | One flat list of spaces | Groups you can fold and drag, with every agent's state at a glance |
| Files | Built-in Files panel | A tree that shows what changed, searches contents, and previews files beside your terminals |
| Agent edits | Paste paths and diffs into a terminal | Select code, ask the agent, then keep or revert each change |
| Git | Built-in Changes panel | Stage, commit, branch, and review diffs like a pull request, with notes sent back to the agent |
| Settings | Hand-edited JSON files | One settings dialog with a shortcut recorder and matched light and dark themes |

## Mod by mod

### awsome-sidebar

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sidebar-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/sidebar-light.webp">
  <img alt="awsome-sidebar spaces, collapsible groups, and live Agents rail" src="docs/assets/sidebar-light.webp">
</picture>

Spaces sit in collapsible drag-and-drop groups with branch and PR status inline. Below them, the Agents rail shows which agents are `working`, which `need you`, and which are `done`, across every space. Need the width back? The whole rail folds into a narrow strip, or hides entirely if you prefer. Settings > Look also lets you mark spaces with letters and start agents' helpers folded.

### awsome-filetree and awsome-icons

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/filetree-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/filetree-light.webp">
  <img alt="awsome-filetree directory tree with Git status colors, line deltas, and Material icons" src="docs/assets/filetree-light.webp">
</picture>

Modified and untracked files show by color and `+/-` line counts, while a clean repository collapses into a single status bar. Filter entries as you type, search file contents from the Search view, create/rename/drag-move inline, drop files in from your file manager, copy and paste files with the system clipboard, and undo these with <kbd>Ctrl</kbd>+<kbd>Z</kbd>. File and UI icons come from `awsome-icons` (Material file icons plus Phosphor SVGs shared by path across sibling mods).

### awsome-viewer

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/viewer-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/viewer-light.webp">
  <img alt="awsome-viewer code editor with syntax coloring, fold toggles, and AI edit entry" src="docs/assets/viewer-light.webp">
</picture>

Single-click any file in the tree to inspect it in the right-hand Preview column, or double-click / press <kbd>Enter</kbd> to promote it to its own tab. Unsaved edits survive restarts as hot-exit drafts, and <kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>Cmd</kbd>+<kbd>K</kbd> on macOS) sends selected lines to the active space agent for hunk-by-hunk **Keep / Revert** review.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/preview-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/preview-light.webp">
  <img alt="awsome-viewer rendering a Markdown file with a Mermaid diagram, callouts, and a task list" src="docs/assets/preview-light.webp">
</picture>

Markdown opens the way it looks on GitHub: Mermaid diagrams you can pan and zoom, callouts, task lists, footnotes, collapsible sections, and frontmatter as a table. Toggle back to the source whenever you want to edit.

### awsome-changes

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/changes-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/changes-light.webp">
  <img alt="awsome-changes staging panel alongside commit history lane graph and commit details" src="docs/assets/changes-light.webp">
</picture>

Stage files, commit or amend with <kbd>Ctrl</kbd>+<kbd>Enter</kbd>, undo the last commit without losing working changes, and generate commit messages from staged diffs. Discarding files prompts for confirmation and saves a hidden Git snapshot first, and the History tab switches between a multi-branch lane graph and a compact commit list with **Create branch**, **Cherry pick**, and **Checkout** actions.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/diff-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/diff-light.webp">
  <img alt="awsome-changes side-by-side Split Diff view with Stage, Discard, and Preview controls" src="docs/assets/diff-light.webp">
</picture>

Click any changed file to inspect it in Split or Inline diff mode. Hover `+` on any diff line (or drag / <kbd>Shift</kbd>+Click a range) to draft PR-style review notes, then click **Finish review** to send formatted Markdown comments straight to an active agent in the space; merge conflicts open in an inline 3-way editor with a live synchronized Result preview.

### awsome-statusline

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/statusline-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/statusline-light.webp">
  <img alt="awsome-statusline popups for agent usage, Git worktrees, and listening ports above the status bar" src="docs/assets/statusline-light.webp">
</picture>

See how much quota Claude, Codex, and Antigravity have left and when it resets. Open or clean up worktrees, stop whatever is holding a port, and find sessions running in the background. Every item is a separate widget: long-press to drag it into place, right-click to hide it.

### awsome-config

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/config-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/config-light.webp">
  <img alt="awsome-config unified settings modal with aligned controls and shortcut recorder" src="docs/assets/config-light.webp">
</picture>

Press <kbd>Alt</kbd>+<kbd>~</kbd> anywhere to configure all 9 mods and inspect **Installed mods**. Settings write straight to each mod's `mod.json`, the live shortcut recorder writes directly to `keys.json`, and the **Agents & templates** page edits how each installed agent starts. Paired `awsome-dark` and `awsome-light` themes ship in `config/themes/`.

### Themes: awsome-dark and awsome-light

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/themes-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/themes-light.webp">
  <img alt="Side-by-side diagonal split comparing awsome-dark and awsome-light themes inside Herdr" src="docs/assets/themes-light.webp">
</picture>

Both `awsome-dark` and `awsome-light` live in `config/themes/` and follow Herdr's light or dark appearance setting automatically.

### Workspace chrome: awsome-tabs and awsome-menu

| Mod | What it owns |
| :--- | :--- |
| `awsome-tabs` | Draggable wrapping tab strip, auto-named tabs, and the top-right **Files** / **Git** panel toggles with per-space panel memory. |
| `awsome-menu` | Workspace overlay host for the `+` terminal/agent/worktree launcher, space/group/agent/statusline menus, appearance color/icon picker, and shared confirm dialogs. |

## Install

Requires **Herdr 0.1.20+** (launch it once so `~/.config/herdr-app` exists), `git`, and `python3`. On Windows, run the shell script from **Git Bash** with `python3` on `PATH`.

### Ask your coding agent

Paste this prompt into Claude Code, Codex, Gemini, or Antigravity:

```text
Install https://github.com/ClydeShen/awsome-herdr.git into my Herdr setup:
1. Check prerequisites: confirm ~/.config/herdr-app (or $HERDR_APP_HOME) exists, and verify git and python3 are available (on Windows, use Git Bash).
2. Clone the repo and run ./install.sh.
3. Verify `herdr-app status` reports no errors and confirm the `awsome` layout is active (or tell me to switch with Ctrl+Shift+L / Cmd+Shift+L).
4. Summarize what was installed and where backups were saved.
```

### Manual install

```sh
git clone https://github.com/ClydeShen/awsome-herdr.git
cd awsome-herdr
./install.sh
```

> [!NOTE]
> `./install.sh` is safe to re-run. Anything it replaces moves into `~/.config/herdr-app/.awsome-herdr-backup-<timestamp>/`, and existing entries in `keys.json` or `settings.json` are never overwritten.

<details>
<summary>What install.sh touches</summary>

1. Copies all 9 mods from `mods/` into `~/.config/herdr-app/mods/` and backs up any replaced `better-*`, `filetree`, or `file-icons` folders.
2. Installs `config/layouts/awsome.json` into `layouts/`.
3. Installs `config/themes/awsome-dark.json` and `config/themes/awsome-light.json` into `themes/`.
4. Merges missing shortcuts from `config/keys.merge.json` (plus macOS overrides from `config/keys.merge.macos.json`) into `keys.json`.
5. Sets `"telemetry": false` from `config/settings.merge.json` in `settings.json` only if unset.
6. Validates every mod with `herdr-app check` and switches to the `awsome` layout (if Herdr is closed, switch later with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> or <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd>).

</details>

## First minute

1. Click **Files** in the top-right bar, single-click any file to inspect it in the Preview column, and double-click when you want it in its own tab.
2. Select a block of code in `awsome-viewer`, press <kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>Cmd</kbd>+<kbd>K</kbd> on macOS), enter an edit instruction, and accept or reject each changed hunk inline.
3. Click **Git** in the top-right bar, open a modified file, click `+` on a diff line to leave feedback, and click **Finish review** to pass the comments to your active agent.
4. Press <kbd>Alt</kbd>+<kbd>~</kbd> to adjust mod behavior or rebind shortcuts in place.

## Layout

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/overview-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/overview-light.webp">
  <img alt="Full awsome-herdr workspace window showing sidebar, file tree, terminal, and code viewer" src="docs/assets/overview-light.webp">
</picture>

The `awsome` layout coordinates 9 modular `awsome-*` mods across four zones:

```text
+------------------+------------------------------------------------------------------+
|  Brand           |  awsome-tabs (tab strip + Files/Git toggle)                      |
+------------------+-----------------------+-------------------+----------------------+
|  awsome-sidebar  |  Files / Changes      |  Preview Column   |  Terminals / Editor  |
|  Spaces, Groups  |  (awsome-filetree /   |  (awsome-viewer,  |  (active tab panes,  |
|  & Agents        |   awsome-changes)     |   hidden until    |   awsome-viewer)     |
|                  |                       |   opened)         |                      |
+------------------+-----------------------+-------------------+----------------------+
|  Sidebar Footer  |  awsome-statusline (Machine, Git, Trees, Usage, Ports, Editor)   |
+------------------+------------------------------------------------------------------+
```

| Mod | Role | Origin |
| :--- | :--- | :--- |
| `awsome-sidebar` | Collapsible space groups, drag-and-drop, branch and PR status (`pull_request_status: true` default), and live Agents rail | `better-sidebar` (`munza/herdr-mods`) |
| `awsome-tabs` | Draggable wrapping tab strip, auto-named tabs, and Files/Git panel toggles | `better-tabs` (`munza/herdr-mods`) |
| `awsome-menu` | Workspace overlay host for the `+` terminal/agent/worktree launcher, space/group/agent/statusline menus, appearance picker, and confirm dialogs | New |
| `awsome-changes` | Git staging, commit history lane graph, branch/stash/remote/conflict ops, AI commit messages, and inline diff review (`limits.files: 200`) | `better-changes` (`munza/herdr-mods`) |
| `awsome-viewer` | Code editor, diff and file tabs, inline AI edit (<kbd>Ctrl</kbd>+<kbd>K</kbd>), Markdown preview, and Preview column with hot-exit drafts | `better-files` (`munza/herdr-mods`) |
| `awsome-statusline` | Bottom bar of movable widgets: machine and phone pairing, folder, branch and sync, worktrees, sessions, agent usage, ports, zoom, and editor indicators | New, from Herdr `workspace-status` |
| `awsome-filetree` | File explorer with Git status colors, `+/-` line deltas, content search, trash/undo, and viewer integration | `filetree` ([`cybertron288/herdr-mods`](https://github.com/cybertron288/herdr-mods)) |
| `awsome-config` | Unified settings dialog (<kbd>Alt</kbd>+<kbd>~</kbd>) writing mod settings to `mod.json` and shortcuts directly to `keys.json` | `better-config` (`munza/herdr-mods`) |
| `awsome-icons` | Material file icon pack and Phosphor UI SVGs shared by path across sibling mods | `better-icons` (`munza/herdr-mods`) |

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for module boundaries, shared-state contracts, and trust rules.

## Shortcuts

Every shortcut below can be recorded in `awsome-config` (<kbd>Alt</kbd>+<kbd>~</kbd>). The full table lives in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#4-keyboard-shortcuts).

<details>
<summary>Quick shortcut reference</summary>

| Action | Windows / Linux | macOS | Scope |
| :--- | :--- | :--- | :--- |
| Open mod settings | <kbd>Alt</kbd>+<kbd>~</kbd> | <kbd>Alt</kbd>+<kbd>~</kbd> | Global |
| Parent folder / Enter folder / Follow pane | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Backspace</kbd> / <kbd>Enter</kbd> / <kbd>Home</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Backspace</kbd> / <kbd>Enter</kbd> / <kbd>Home</kbd> | File tree |
| Rename / Move to Trash / Undo file op | <kbd>F2</kbd> / <kbd>Delete</kbd> / <kbd>Ctrl</kbd>+<kbd>Z</kbd> | <kbd>F2</kbd> / <kbd>Cmd</kbd>+<kbd>Backspace</kbd> / <kbd>Cmd</kbd>+<kbd>Z</kbd> | File tree |
| Copy / Paste files | <kbd>Ctrl</kbd>+<kbd>C</kbd> / <kbd>Ctrl</kbd>+<kbd>V</kbd> | <kbd>Cmd</kbd>+<kbd>C</kbd> / <kbd>Cmd</kbd>+<kbd>V</kbd> | File tree |
| Commit staged changes | <kbd>Ctrl</kbd>+<kbd>Enter</kbd> | <kbd>Cmd</kbd>+<kbd>Enter</kbd> | Changes |
| Next repository with changes | <kbd>Alt</kbd>+<kbd>N</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>N</kbd> | Changes |
| Save / AI edit / Go to line | <kbd>Ctrl</kbd>+<kbd>S</kbd> / <kbd>Ctrl</kbd>+<kbd>K</kbd> / <kbd>Ctrl</kbd>+<kbd>G</kbd> | <kbd>Cmd</kbd>+<kbd>S</kbd> / <kbd>Cmd</kbd>+<kbd>K</kbd> / <kbd>Ctrl</kbd>+<kbd>G</kbd> | Editor |
| Toggle line / block comment | <kbd>Ctrl</kbd>+<kbd>/</kbd> / <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> | <kbd>Cmd</kbd>+<kbd>/</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> | Editor |
| Move line / Duplicate line | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Up/Down</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> | <kbd>Cmd</kbd>+<kbd>Ctrl</kbd>+<kbd>Up/Down</kbd> / <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> | Editor |
| Toggle word wrap | <kbd>Alt</kbd>+<kbd>Z</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Z</kbd> | Editor |

</details>

## Constraints and security

These mods run locally with no background telemetry. Two features do use the network: the usage widget asks each agent's own service for your quota using the login already on your computer, and Mermaid diagrams are drawn by [mermaid.ink](https://mermaid.ink) unless the `mmdc` CLI is installed.

Background Git polling uses read-only commands with `--no-optional-locks`. Write operations run only on explicit actions, with confirmation prompts on destructive steps. Mods invoke `git`, `sh`/`cmd`, `hc` (to send file paths or diff reviews to agents), and your OS file manager. `config/settings.merge.json` sets `"telemetry": false` if unset; delete that file before running `./install.sh` if you prefer Herdr's default.

Known limits and uninstall:

- Because Herdr aborts views that take too long to render, `awsome-changes` caps the listed changed files at `200` (`settings.limits.files` in `mods/awsome-changes/mod.json`) and shows the remaining count.
- On Windows, `install.sh`, `sync.sh`, and `npm run sync` require Git Bash (or another POSIX shell) and `python3` on `PATH`.
- To uninstall, delete `~/.config/herdr-app/mods/awsome-*` and `layouts/awsome.json`, restore from `~/.config/herdr-app/.awsome-herdr-backup-<timestamp>/`, and switch layouts with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> (<kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> on macOS).

## Development

Herdr hot-reloads mods whenever files change under `~/.config/herdr-app/mods/`.

```sh
npm install                    # Install devDependencies and enable .githooks
npm run check                  # oxfmt, oxlint + sonarjs, depcruise, knip, ui-check.py, node tests, herdr-app check
npm run sync -- <mod-name>     # Live-sync one mod from this repo into ~/.config/herdr-app/mods/
./sync.sh                      # Sync mods and layout from ~/.config/herdr-app back into this repo
```

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the quality-gate matrix, live UI check scripts (`ui-shot-check.py`, `ui-open-check.py`), and pull request expectations.

## License and credits

Released under the [MIT License](LICENSE). Built for [Herdr](https://herdr.dev/), drawing on upstream work from [`munza/herdr-mods`](https://github.com/munza/herdr-mods), [`cybertron288/herdr-mods`](https://github.com/cybertron288/herdr-mods), [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme), [Phosphor Icons](https://phosphoricons.com/), and [shadcn/ui](https://ui.shadcn.com/).
