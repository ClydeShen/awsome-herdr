<div align="center">

# awsome-herdr

**Turn [Herdr](https://herdr.dev/) into a complete AI-native workspace — file explorer, hot-exit editor, GitHub-style diff review, and full Git source control, built for terminal-first agent workflows.**

[![License: MIT](https://img.shields.io/badge/License-MIT-0F172A.svg?style=flat-square)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/ClydeShen/awsome-herdr/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/ClydeShen/awsome-herdr/actions/workflows/ci.yml)
[![Herdr](https://img.shields.io/badge/Herdr-0.1.16%2B-1E293B.svg?style=flat-square)](https://herdr.dev/)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-334155.svg?style=flat-square)](#quick-start)
[![Mods](https://img.shields.io/badge/Mods-9%20Coordinated-A16207.svg?style=flat-square)](#included-mods)
[![PRs Welcome](https://img.shields.io/badge/PRs-Welcome-1E293B.svg?style=flat-square)](CONTRIBUTING.md)

[Why awsome-herdr](#why-awsome-herdr) · [Features](#features) · [Quick Start](#quick-start) · [First 60 Seconds](#your-first-60-seconds) · [Included Mods](#included-mods) · [Shortcuts](#keyboard-shortcuts) · [Architecture](docs/ARCHITECTURE.md)

<br>

![awsome-herdr full workspace showing spaces sidebar, file explorer with Git deltas, terminal, and syntax-highlighted code viewer](docs/assets/hero-dark.png)

<sub>Coordinated 4-zone workspace: Spaces & Agents sidebar, File Explorer / Git Changes panel, Terminal & Code Viewer, and unified Statusline.</sub>

</div>

---

## Why awsome-herdr

Herdr gives terminal AI coding agents a fast multi-space home. `awsome-herdr` adds the IDE surface around those agents so you can inspect files, edit code, review diffs, and ship commits without leaving your workspace.

| Capability | Default Herdr | With awsome-herdr |
| --- | --- | --- |
| **Project Navigation** | Terminal tabs & basic spaces | Grouped spaces, drag-and-drop, branch/PR status, and live agent status dots (`working`, `needs you`, `done`) |
| **File Browsing & Editing** | External editor or CLI tools | File tree with Git colors & `+/-` deltas, content search, instant Preview column, hot-exit drafts, and Markdown preview |
| **AI Review & Inline Edits** | Copy-paste between editor and terminal | Select code + <kbd>Ctrl</kbd>+<kbd>K</kbd> to send edits to an agent with per-hunk Keep/Revert, plus PR-style diff comments sent straight to your agent |
| **Git Source Control** | Terminal `git` commands | Staged/unstaged list, snapshot-backed discard, AI commit messages, branch/stash/remote ops, 3-way conflict resolution, and commit graph |
| **Configuration** | Manual JSON edits | Unified settings dialog (<kbd>Alt</kbd>+<kbd>~</kbd>) with live shortcut recorder and native `awsome-dark` / `awsome-light` themes |

---

## Features

### Browse, Search, and Edit Without Leaving Herdr

![File explorer and built-in syntax-highlighted code editor in awsome-herdr](docs/assets/filetree-editor.png)

- **Git-Aware File Explorer (`awsome-filetree`)**: Spot modified and untracked files by color and `+/-` line deltas, toggle modified-time or byte-size columns, search file contents with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>, create/rename/drag-move entries inline, and undo accidental deletes with <kbd>Ctrl</kbd>+<kbd>Z</kbd>.
- **Instant Preview & Hot-Exit Editor (`awsome-viewer`)**: Single-click any file to inspect it in the dedicated right-hand Preview column, or double-click / press <kbd>Enter</kbd> to promote it to a tab. Unsaved drafts survive restarts automatically, and Markdown files switch cleanly between source and rendered preview.
- **Inline AI Code Edits (<kbd>Ctrl</kbd>+<kbd>K</kbd>)**: Highlight lines in the editor, describe the change you want, and let the active space agent edit the file on disk — then review every change inline with per-hunk **Keep / Revert** controls.

### Git Source Control and GitHub-Style Diff Review

![Source control staged and unstaged changes alongside side-by-side Split Diff](docs/assets/git-changes.png)

- **Focused Staging & Safe Discard (`awsome-changes`)**: Review staged, unstaged, and untracked files side by side with Split or Inline diffs, stage/unstage per file, and discard safely with snapshot recovery and confirmation prompts.
- **PR-Style Diff Comments → Agent**: Hover `+` on any diff line or drag / <kbd>Shift</kbd>+Click across a range to draft review feedback, edit pending comments inline, and click **Finish review** to dispatch formatted Markdown comments straight to an active agent in the space.
- **AI Commit Messages & Fast Actions**: Generate commit messages from your staged diff via the commit-box sparkle button, commit or amend (<kbd>Ctrl</kbd>+<kbd>Enter</kbd>), or undo the last commit cleanly.

### Commit History Graph, Stashes, and Conflict Resolution

![Commit history lane graph, commit details, changed files, and Split Diff](docs/assets/git-history.png)

- **Multi-Branch History Graph**: Inspect commits in a lane graph or compact list view, check author/hash/refs and per-file `+/-` stats, and trigger **Create branch**, **Cherry pick**, or **Checkout** directly from any commit.
- **Full Branch, Stash, and Remote Operations**: Pull, push, fetch, switch branches, or manage stashes from the Changes menu without breaking focus.
- **Inline 3-Way Conflict Resolution**: Resolve merge conflicts directly inside the diff view with a synchronized Result preview and undoable hunk decisions.

### Unified Settings, Live Shortcut Recorder, and Native Themes

![Unified settings modal with live shortcut recorder and aligned mod controls](docs/assets/settings.png)

- **One Dialog for Every Mod (`awsome-config`)**: Press <kbd>Alt</kbd>+<kbd>~</kbd> to configure all 9 mods, inspect **Installed mods**, and record custom shortcuts directly into `keys.json`.
- **Workspace Overlays & Statusline (`awsome-menu`, `awsome-statusline`)**: Launch terminals, agents, or worktrees from `+`, customize space colors and icons with the appearance picker, and jump to branch checkout or agent status from the bottom bar.
- **Paired Native Themes**: Ships with `awsome-dark` and `awsome-light` tuned to Herdr's native `gpui-kit` surfaces.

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
<summary>What install.sh does (safe, idempotent, with automatic backups)</summary>

1. **Installs 9 mods** from `mods/` into `~/.config/herdr-app/mods/` (moving any replaced `better-*`, `filetree`, or `file-icons` folders into `.awsome-herdr-backup-<timestamp>/`).
2. **Installs the layout** `config/layouts/awsome.json` into `layouts/`.
3. **Installs themes** `config/themes/awsome-dark.json` and `config/themes/awsome-light.json` into `themes/`.
4. **Merges keybindings** from `config/keys.merge.json` (plus macOS overrides from `config/keys.merge.macos.json`) into `keys.json` without overwriting existing user bindings.
5. **Merges settings** from `config/settings.merge.json` (`"telemetry": false`) into `settings.json` only if unset.
6. **Validates and activates** every mod with `herdr-app check` and switches to the `awsome` layout (or press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> / <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> if Herdr is closed).

</details>

---

## Your First 60 Seconds

1. **Open Files & Preview**: Click **Files** in the top-right toolbar and single-click any file to open it in the Preview column, or double-click to promote it to a tab.
2. **Try Inline AI Edit**: Select a few lines in `awsome-viewer`, press <kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>Cmd</kbd>+<kbd>K</kbd> on macOS), type an instruction, and review the resulting hunks with **Keep / Revert**.
3. **Review Diffs & Send to an Agent**: Click **Git** in the top-right toolbar, select a modified file, hover `+` on a diff line to leave a review note, and click **Finish review** to send it to your active space agent.
4. **Customize Everything**: Press <kbd>Alt</kbd>+<kbd>~</kbd> to tune mod settings, change icon/detail columns, or rebind shortcuts in place.

---

## Workspace Layout

The `awsome` layout coordinates 9 modular `awsome-*` mods across four synchronized zones:

```text
+------------------+-----------------------+------------------------------------------+
|                  |  Files / Changes      |  awsome-tabs (bar + Files/Git toggle)    |
|  awsome-sidebar  |  (awsome-filetree /   +----------------------+-------------------+
|  Spaces, Groups  |   awsome-changes)     |  Terminals / Editor  |  Preview Column   |
|  & Agents        |                       |  (awsome-viewer)     |  (awsome-viewer)  |
+------------------+-----------------------+----------------------+-------------------+
|  Sidebar Footer  |  awsome-statusline (Machine, Branch, Agent, Editor, Settings)    |
+------------------+------------------------------------------------------------------+
```

---

## Included Mods

| Mod | Role | Origin |
| --- | --- | --- |
| `awsome-sidebar` | Spaces list with collapsible groups, drag-and-drop, Git branch/PR status (`pull_request_status: true` default), and live Agents rail | `better-sidebar` (`munza/herdr-mods`) |
| `awsome-tabs` | Draggable, wrapping tab strip, auto-naming tabs, and Files/Git panel toolbar | `better-tabs` (`munza/herdr-mods`) |
| `awsome-menu` | Workspace overlay host for `+` terminal/agent/worktree launcher, space/group/agent/statusline menus, appearance picker, and confirm dialogs | New |
| `awsome-changes` | Git Changes, History lane graph, branch/stash/remote/conflict ops, AI commit messages, and inline diff review (`limits.files: 200`) | `better-changes` (`munza/herdr-mods`) |
| `awsome-viewer` | Code editor, diff/file tabs, inline AI edit (<kbd>Ctrl</kbd>+<kbd>K</kbd>), Markdown preview, and Preview column with hot-exit drafts | `better-files` (`munza/herdr-mods`) |
| `awsome-statusline` | Bottom bar combining Machine, clickable Branch picker, Agent status breakdown, Git sync indicator, and Editor status | New, from Herdr `workspace-status` |
| `awsome-filetree` | File explorer with Git status colors, `+/-` line deltas, content search, trash/undo, and viewer integration | `filetree` ([`cybertron288/herdr-mods`](https://github.com/cybertron288/herdr-mods)) |
| `awsome-config` | Unified settings dialog (<kbd>Alt</kbd>+<kbd>~</kbd>) saving mod settings to `mod.json` and shortcuts directly to `keys.json` | `better-config` (`munza/herdr-mods`) |
| `awsome-icons` | Material file icon pack and Phosphor UI icons shared by path across sibling mods | `better-icons` (`munza/herdr-mods`) |

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for module boundaries, shared-state contracts, and trust boundaries.

---

## Keyboard Shortcuts

All shortcuts can be customized in `awsome-config` (<kbd>Alt</kbd>+<kbd>~</kbd>). See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#4-keyboard-shortcuts) for the complete reference.

<details>
<summary>Quick shortcut reference</summary>

| Action | Windows / Linux | macOS | Scope |
| --- | --- | --- | --- |
| Open mod settings | <kbd>Alt</kbd>+<kbd>~</kbd> | <kbd>Alt</kbd>+<kbd>~</kbd> | Global |
| Parent folder / Enter folder / Follow pane | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Backspace</kbd> / <kbd>Enter</kbd> / <kbd>Home</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Backspace</kbd> / <kbd>Enter</kbd> / <kbd>Home</kbd> | File tree |
| Rename / Move to Trash / Undo file op | <kbd>F2</kbd> / <kbd>Delete</kbd> / <kbd>Ctrl</kbd>+<kbd>Z</kbd> | <kbd>F2</kbd> / <kbd>Cmd</kbd>+<kbd>Backspace</kbd> / <kbd>Cmd</kbd>+<kbd>Z</kbd> | File tree |
| Search file contents | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> | File tree |
| Commit staged changes | <kbd>Ctrl</kbd>+<kbd>Enter</kbd> | <kbd>Cmd</kbd>+<kbd>Enter</kbd> | Changes |
| Next repository with changes | <kbd>Alt</kbd>+<kbd>N</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>N</kbd> | Changes |
| Save / AI edit / Go to line | <kbd>Ctrl</kbd>+<kbd>S</kbd> / <kbd>Ctrl</kbd>+<kbd>K</kbd> / <kbd>Ctrl</kbd>+<kbd>G</kbd> | <kbd>Cmd</kbd>+<kbd>S</kbd> / <kbd>Cmd</kbd>+<kbd>K</kbd> / <kbd>Ctrl</kbd>+<kbd>G</kbd> | Editor |
| Toggle line / block comment | <kbd>Ctrl</kbd>+<kbd>/</kbd> / <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> | <kbd>Cmd</kbd>+<kbd>/</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> | Editor |
| Move line / Duplicate line | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Up/Down</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> | <kbd>Cmd</kbd>+<kbd>Ctrl</kbd>+<kbd>Up/Down</kbd> / <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> | Editor |
| Toggle word wrap | <kbd>Alt</kbd>+<kbd>Z</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Z</kbd> | Editor |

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

- **Uninstall**: Delete `~/.config/herdr-app/mods/awsome-*` and `layouts/awsome.json`, restore backups from `~/.config/herdr-app/.awsome-herdr-backup-<timestamp>/`, and switch layouts with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> (<kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> on macOS).
- **Windows shell requirement**: `install.sh`, `sync.sh`, and `npm run sync` require Git Bash (or another POSIX shell) and `python3` on `PATH`.
- **Large Git working trees**: Herdr aborts views that take too long to render. `awsome-changes` caps listed changed files at `200` (`settings.limits.files` in `mods/awsome-changes/mod.json`) and counts the remainder.

---

## License & Acknowledgments

Released under the [MIT License](LICENSE). Built for [Herdr](https://herdr.dev/), drawing inspiration and upstream foundations from [`munza/herdr-mods`](https://github.com/munza/herdr-mods), [`cybertron288/herdr-mods`](https://github.com/cybertron288/herdr-mods), [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme), [Phosphor Icons](https://phosphoricons.com/), and [shadcn/ui](https://ui.shadcn.com/).

If `awsome-herdr` improves your Herdr workflow, consider starring the repository or opening an issue with feedback.
