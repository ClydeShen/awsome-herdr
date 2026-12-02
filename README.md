<div align="center">

# awsome-herdr

**A cohesive, VS Code-inspired workspace suite for [Herdr](https://herdr.dev/) that pairs terminal AI coding agents with a file explorer, Git source control, inline diff review, built-in editor, and unified settings.**

[![License: MIT](https://img.shields.io/badge/License-MIT-0F172A.svg?style=flat-square)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/ClydeShen/awsome-herdr/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/ClydeShen/awsome-herdr/actions/workflows/ci.yml)
[![Herdr](https://img.shields.io/badge/Herdr-0.1.16%2B-1E293B.svg?style=flat-square)](https://herdr.dev/)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-334155.svg?style=flat-square)](#quick-start)
[![Mods](https://img.shields.io/badge/Mods-9%20Coordinated-A16207.svg?style=flat-square)](#included-mods)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-0F172A.svg?style=flat-square)](https://www.conventionalcommits.org/)
[![PRs Welcome](https://img.shields.io/badge/PRs-Welcome-1E293B.svg?style=flat-square)](CONTRIBUTING.md)

[Quick Start](#quick-start) · [Workspace Layout](#workspace-layout) · [Included Mods](#included-mods) · [Shortcuts](#keyboard-shortcuts) · [Architecture](docs/ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md)

</div>

---

## Workspace Layout

The `awsome` layout coordinates 9 modular `awsome-*` mods across four synchronized zones:

```text
+------------------+-----------------------+------------------------------------------+
|                  |  Files / Changes      |  awsome-tabs (bar + Files/Changes toggle)|
|  awsome-sidebar  |  (awsome-filetree /   +----------------------+-------------------+
|  Spaces, Groups  |   awsome-changes)     |  Terminals / Editor  |  Preview Column   |
|  & Agents        |                       |  (awsome-viewer)     |  (awsome-viewer)  |
+------------------+-----------------------+----------------------+-------------------+
|  Sidebar Footer  |  awsome-statusline (Machine, Branch, Agent, Editor, Settings)    |
+------------------+------------------------------------------------------------------+
```

## Key Features

### File Explorer, Preview & Built-In Editor

Single-click any file to preview it in the dedicated right-hand column, or double-click (`Enter`) to promote it to a tab. Edit with `Ctrl+S` (`Cmd+S` on macOS), jump to lines (`Ctrl+G`), toggle comments (`Ctrl+/`), invoke AI-assisted hunk edits (`Ctrl+K`), and keep unsaved drafts automatically across restarts (hot exit).

### Git Source Control & AI Commit Messages

Stage, unstage, discard (with snapshot recovery and confirmation), commit, amend, undo last commit, manage stashes and branches, sync/pull/push/fetch, resolve conflicts inline, browse the commit history graph, and generate commit messages with an active AI agent.

### GitHub-Style Inline Diff Review

Inspect diffs in Split or Inline mode, hover `+` on any diff line or drag/`Shift+Click` across line ranges to draft review comments, edit pending feedback inline, and click **Finish review** to send formatted Markdown straight to an active agent in the space.

### Safe, Non-Destructive Install

A single idempotent script (`./install.sh`) installs all 9 mods, the `awsome` layout, dark/light themes, and platform keybindings—moving anything it replaces into a timestamped backup folder so nothing is ever lost.

---

## Quick Start

### Option 1: Install with an AI Agent (Recommended)

Paste this prompt into Claude Code, Codex, Gemini, or Antigravity:

```text
Install https://github.com/ClydeShen/awsome-herdr.git into my Herdr setup:
1. Check prerequisites: confirm ~/.config/herdr-app (or $HERDR_APP_HOME) exists, and verify git and python3 are available (on Windows, use Git Bash).
2. Clone the repo and run ./install.sh.
3. Verify `herdr-app status` reports no errors and confirm the `awsome` layout is active (or tell me to switch with Ctrl+Shift+L / Cmd+Shift+L).
4. Summarize what was installed and where backups were saved.
```

### Option 2: Manual Install

Requires **Herdr 0.1.16+** (launch once first so its config directory exists), `git`, and `python3`. On Windows, run from **Git Bash** with `python3` on `PATH`.

```sh
git clone https://github.com/ClydeShen/awsome-herdr.git
cd awsome-herdr
./install.sh
```

<details>
<summary>What install.sh does</summary>

1. **Installs 9 mods** from `mods/` into `~/.config/herdr-app/mods/` (backing up any replaced `better-*`, `filetree`, or `file-icons` folders to `.awsome-herdr-backup-<timestamp>/`).
2. **Installs the layout** `config/layouts/awsome.json` into `layouts/`.
3. **Installs themes** `config/themes/awsome-dark.json` and `config/themes/awsome-light.json` into `themes/`.
4. **Merges keybindings** from `config/keys.merge.json` (and macOS overrides from `config/keys.merge.macos.json`) into `keys.json` without overwriting existing user bindings.
5. **Merges settings** from `config/settings.merge.json` (`"telemetry": false`) into `settings.json` only if unset.
6. **Validates and activates** every mod with `herdr-app check` and switches to the `awsome` layout (or press `Ctrl+Shift+L` / `Cmd+Shift+L` if Herdr is closed).

</details>

---

## Included Mods

| Mod | Role | Origin |
| --- | --- | --- |
| `awsome-sidebar` | Spaces list with grouping, drag-and-drop, and Git branch info (`pull_request_status: false` default) | `better-sidebar` (`munza/herdr-mods`) |
| `awsome-tabs` | Draggable, wrapping tab strip and Files/Changes toolbar | `better-tabs` (`munza/herdr-mods`) |
| `awsome-menu` | Shared pop-up menu and appearance picker service for spaces, tabs, and status bar | New |
| `awsome-changes` | Git Changes, History graph, remote/branch/stash/conflict ops, AI commit messages, and inline diff review (`limits.files: 200`) | `better-changes` (`munza/herdr-mods`) |
| `awsome-viewer` | Code editor, diff/file tabs, AI edit (`Ctrl+K`), and preview column with hot-exit drafts | `better-files` (`munza/herdr-mods`) |
| `awsome-statusline` | Bottom status bar combining Herdr host items with editor and Git sync status | New, from Herdr `workspace-status` |
| `awsome-filetree` | File explorer with Git status colors, line counts, content search, trash/undo, and viewer integration | `filetree` ([`cybertron288/herdr-mods`](https://github.com/cybertron288/herdr-mods)) |
| `awsome-config` | Unified settings dialog (`Alt+~`) saving mod settings to `mod.json` and shortcuts directly to `keys.json` | `better-config` (`munza/herdr-mods`) |
| `awsome-icons` | Material file icon pack and Phosphor UI icons read by path by sibling mods | `better-icons` (`munza/herdr-mods`) |

---

## Keyboard Shortcuts

All shortcuts can be customized in `awsome-config` (`Alt+~`). See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#4-keyboard-shortcuts) for the complete reference.

<details>
<summary>Quick shortcut reference</summary>

| Action | Windows / Linux | macOS | Scope |
| --- | --- | --- | --- |
| Open mod settings | `` Shift+Alt+` `` (`alt-~`) | `` Shift+Alt+` `` | Global |
| Parent folder / Enter folder / Follow pane | `Ctrl+Alt+Backspace` / `Enter` / `Home` | `Ctrl+Alt+Backspace` / `Enter` / `Home` | File tree |
| Rename / Move to Trash / Undo file op | `F2` / `Delete` / `Ctrl+Z` | `F2` / `Cmd+Backspace` / `Cmd+Z` | File tree |
| Search file contents | `Ctrl+Shift+F` | `Ctrl+Shift+F` | File tree |
| Commit staged changes | `Ctrl+Enter` | `Cmd+Enter` | Changes |
| Next repository with changes | `Alt+N` | `Ctrl+Alt+N` | Changes |
| Save / AI edit / Go to line | `Ctrl+S` / `Ctrl+K` / `Ctrl+G` | `Cmd+S` / `Cmd+K` / `Ctrl+G` | Editor |
| Toggle line / block comment | `Ctrl+/` / `Alt+Shift+A` | `Cmd+/` / `Alt+Shift+A` | Editor |
| Move line / Duplicate line | `Ctrl+Shift+Up/Down` / `Ctrl+Shift+D` | `Cmd+Ctrl+Up/Down` / `Cmd+Shift+D` | Editor |

</details>

---

## Transparency & Security

- **Network**: None on its own. `awsome-viewer` fetches images with `curl` only when previewing a Markdown file that references remote image URLs; clicked links open in your browser.
- **Git Repositories**: Background polling uses read-only commands with `--no-optional-locks`. Write operations run only when explicitly triggered, with confirmation prompts on destructive actions.
- **External Tools**: Uses `git`, `sh`/`cmd`, `hc` (to send paths or diff reviews to agents), and your OS file manager.
- **Telemetry**: `config/settings.merge.json` sets `"telemetry": false` if unset. Remove that file before running `./install.sh` if you prefer Herdr's default.

---

## Development & Quality Gates

Herdr hot-reloads mods when files change in `~/.config/herdr-app/mods/`.

```sh
npm install                    # Installs devDependencies and enables .githooks
npm run check                  # oxfmt, oxlint + sonarjs, depcruise, knip, ui-check.py, node tests, herdr-app check
npm run sync -- <mod-name>     # Live-sync a mod from this repo into ~/.config/herdr-app/mods/
./sync.sh                      # Sync mods and layout from ~/.config/herdr-app back into this repo
```

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the full quality-gate matrix, live UI verification scripts (`ui-shot-check.py`, `ui-open-check.py`), and pull request guidelines.

---

## Uninstall & Known Limitations

- **Uninstall**: Delete `~/.config/herdr-app/mods/awsome-*` and `layouts/awsome.json`, restore backups from `~/.config/herdr-app/.awsome-herdr-backup-<timestamp>/`, and switch layouts with `Ctrl+Shift+L` (`Cmd+Shift+L` on macOS).
- **Windows shell requirement**: `install.sh`, `sync.sh`, and `npm run sync` require Git Bash (or another POSIX shell) and `python3` on `PATH`.
- **Large Git working trees**: Herdr aborts views that take too long to render. `awsome-changes` caps listed changed files at `200` (`settings.limits.files` in `mods/awsome-changes/mod.json`) and counts the remainder.

---

## License & Acknowledgments

Released under the [MIT License](LICENSE). Built for [Herdr](https://herdr.dev/), drawing inspiration and upstream foundations from [`munza/herdr-mods`](https://github.com/munza/herdr-mods), [`cybertron288/herdr-mods`](https://github.com/cybertron288/herdr-mods), [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme), [Phosphor Icons](https://phosphoricons.com/), and [shadcn/ui](https://ui.shadcn.com/).
