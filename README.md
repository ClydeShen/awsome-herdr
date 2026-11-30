# awsome-herdr

An all-in-one, VS Code-inspired workspace setup for [Herdr](https://herdr.dev/) that pairs AI coding agents in terminals with a cohesive file explorer, Git source control & inline diff review, built-in code editor and preview column, grouped spaces sidebar, draggable tabs, unified status bar, dark/light themes, and a single settings dialog (`Alt+~`).

## Highlights

- **File Explorer & Preview/Editor**: Single-click files to preview, double-click to open tabs, edit with `Ctrl+S` (`Cmd+S` on macOS), and keep unsaved drafts across restarts.
- **Git Source Control + AI Commit Messages**: Stage, unstage, commit, amend, stash, branch, sync/pull/push/fetch, browse the commit history graph, and generate commit messages with an AI agent.
- **GitHub-Style Inline Diff Review**: Hover `+` on any diff line (Inline or Split), drag or `Shift+Click` to select line ranges, add review comments, and click **Finish review** to send formatted Markdown feedback straight to an active agent in the space.
- **Safe, Non-Destructive Install**: One script installs all 9 mods, the `awsome` layout, themes, and keybindings—backing up everything it replaces so nothing is ever deleted.

---

## Quick Install with an AI Agent (Recommended)

If you already have an AI coding agent running (Claude Code, Codex, Gemini, Antigravity, etc.), paste this prompt to let it install and verify `awsome-herdr` for you:

```text
Install https://github.com/ClydeShen/awsome-herdr.git into my Herdr setup:
1. Check prerequisites: confirm ~/.config/herdr-app (or $HERDR_APP_HOME) exists, and verify git and python3 are available (on Windows, use Git Bash).
2. Clone the repo and run ./install.sh.
3. Verify `herdr-app status` reports no errors and confirm the `awsome` layout is active (or tell me to switch with Ctrl+Shift+L / Cmd+Shift+L).
4. Summarize what was installed and where backups were saved.
```

`install.sh` is idempotent and safe to re-run: any existing mods, layouts, or themes it replaces are moved to `~/.config/herdr-app/.awsome-herdr-backup-<timestamp>/`. Set `HERDR_APP_HOME` if your Herdr directory is in a custom location.

---

## Manual Install

Requires **Herdr 0.1.16+** (launch it once first so its config directory exists), `git`, and `python3`. On Windows, run from **Git Bash** with `python3` on `PATH`.

```sh
git clone https://github.com/ClydeShen/awsome-herdr.git
cd awsome-herdr
./install.sh
```

### What `install.sh` Does

1. **Installs 9 mods** from `mods/` into `~/.config/herdr-app/mods/` (backing up any legacy `better-*`, `filetree`, or `file-icons` folders first).
2. **Installs the layout** `config/layouts/awsome.json` into `layouts/`.
3. **Installs themes** `config/themes/awsome-dark.json` and `config/themes/awsome-light.json` into `themes/`.
4. **Merges keybindings** from `config/keys.merge.json` (and macOS `cmd` overrides from `config/keys.merge.macos.json`) into `keys.json`. Existing user bindings are never overwritten and any conflicts are reported.
5. **Merges settings** from `config/settings.merge.json` (`"telemetry": false`) into `settings.json` only if not already set.
6. **Validates and activates**: runs `herdr-app check` on every mod and switches to the `awsome` layout (if Herdr is not running, switch later with `Ctrl+Shift+L` or `Cmd+Shift+L` on macOS).

---

## How to Use

### Workspace Layout

The `awsome` layout arranges Herdr into four coordinated areas:
- **Left Sidebar (`awsome-sidebar`)**: Spaces grouped and organized with live Git branch info.
- **Side Panel (`awsome-filetree` / `awsome-changes`)**: Switch between **Files** and **Changes / History** from the panel header.
- **Center Area (`awsome-tabs` + `awsome-viewer` + Terminals)**: Draggable tab bar at the top, terminals and editor/diff tabs in the center, and an on-demand **Preview** column on the right.
- **Bottom Bar (`awsome-statusline`)**: Machine, branch, agent status, and live editor indicators (cursor line/column, indentation, encoding, line endings, word wrap, read-only).

### Core Workflows & Shortcuts

- **Settings (`Alt+~`)**: Opens `awsome-config` to configure every mod, bind settings to keys, and customize AI commit message instructions and agent selection.
- **Files (`awsome-filetree`)**:
  - Single-click to preview a file; double-click to open it in a tab.
  - `F2` rename, `Delete` move to Recycle Bin / Trash, `Ctrl+Z` (`Cmd+Z`) undo file operations.
  - `Ctrl+Alt+Backspace` parent folder, `Ctrl+Alt+Enter` open folder, `Ctrl+Alt+Home` follow active file, `Shift+F10` context menu.
- **Editor & Preview (`awsome-viewer`)**:
  - `Ctrl+S` save (unsaved changes persist as drafts if a tab or Herdr closes).
  - `Ctrl+G` go to line, `Ctrl+/` toggle line comment, `Alt+Shift+A` toggle block comment.
  - `Ctrl+Shift+Up/Down` move line, `Ctrl+Shift+D` duplicate line, `Ctrl+Enter` / `Ctrl+Shift+Enter` insert line below/above, `Ctrl+L` select line, `Ctrl+]` / `Ctrl+[` indent/outdent, `Ctrl+Shift+M` match bracket, `Ctrl+J` join lines, `Alt+Z` toggle word wrap.
- **Git Changes & Inline Diff Review (`awsome-changes`)**:
  - Stage, unstage, discard (with confirmation), commit, amend, undo last commit, stash/pop/apply/drop, switch/create branches, sync/pull/push/fetch, and browse the commit history graph.
  - Open any changed file diff (Inline or Split), hover `+` in the left gutter to comment on a line or drag/`Shift+Click` a range, then click **Finish review** in the header to send your review to an active agent in the space.

---

## What Is Included

| Mod | Role | Origin |
| --- | --- | --- |
| `awsome-sidebar` | Spaces list with grouping, drag-and-drop, and Git branch info (`pull_request_status: false` by default). | `better-sidebar` (munza/herdr-mods) |
| `awsome-tabs` | Draggable, wrapping tab bar and Files/Changes toolbar. | `better-tabs` (munza/herdr-mods) |
| `awsome-menu` | Shared pop-up menu and picker service for spaces, tabs, and status bar actions. | new |
| `awsome-changes` | Git Changes, History graph, remote/branch/stash ops, AI commit messages, and inline diff review (side-by-side by default; `limits.files: 200`). | `better-changes` (munza/herdr-mods) |
| `awsome-viewer` | Code editor, diff/file tabs, and preview column with draft persistence and syntax highlighting. | `better-files` (munza/herdr-mods) |
| `awsome-statusline` | Bottom status bar combining Herdr items with editor and Git sync status. | new, from Herdr's `workspace-status` |
| `awsome-filetree` | File explorer with Git status colors, line counts, search/filter, undo, and viewer integration. | `filetree` ([cybertron288/herdr-mods](https://github.com/cybertron288/herdr-mods)) |
| `awsome-config` | Unified settings dialog (`Alt+~`) validating and saving into each mod's `mod.json`. | `better-config` (munza/herdr-mods) |
| `awsome-icons` | Material icon pack read by path by the other `awsome-*` mods. | `better-icons` (munza/herdr-mods) |

---

## Transparency: What It Touches

- **Network**: None on its own. `awsome-viewer` fetches images with `curl` only when you preview a Markdown file containing remote image URLs; clicked links open in your browser.
- **Git Repositories**: Background polling uses read-only commands (`--no-optional-locks`). Write operations (stage, commit, amend, discard, stash, branch, push/pull/sync) only run when you explicitly trigger them, with confirmation prompts on destructive actions.
- **External Tools**: Uses `git`, `sh`/`cmd`, `hc` (to send file paths or diff reviews to agents), and your OS file manager (`Reveal in File Explorer` / `Reveal in Finder`).
- **Herdr Settings**: `config/settings.merge.json` sets `"telemetry": false` if unset. Remove that file before running `./install.sh` if you prefer Herdr's default.

---

## Developing, Syncing & Quality Checks

Herdr hot-reloads mods when files change in `~/.config/herdr-app/mods/`.

```sh
npm run check                  # oxfmt, oxlint, depcruise, knip, ui-check.py, node tests, herdr-app check
npm run sync -- <mod-name>     # live-sync a mod from this repo into ~/.config/herdr-app/mods/
./sync.sh                      # copy mods and layout from ~/.config/herdr-app back into this repo
```

Enable repository git hooks once after cloning:

```sh
git config core.hooksPath .githooks
```

- `python scripts/ui-check.py` verifies design tokens, contrast, layout alignment, shared file parity, English UI text, and icon semantics.
- `python scripts/ui-shot-check.py` and `python scripts/ui-open-check.py awsome-menu` validate live rendering.
- See [docs/RULES.md](docs/RULES.md) for engineering rules and [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) for design specifications.

---

## Undo / Uninstall

Delete `~/.config/herdr-app/mods/awsome-*` and `layouts/awsome.json`, restore your previous files from `~/.config/herdr-app/.awsome-herdr-backup-<timestamp>/`, and switch layouts with `Ctrl+Shift+L` (`Cmd+Shift+L` on macOS).

## Known Limitations

- **Windows shell requirement**: `install.sh`, `sync.sh`, and `npm run sync` require Git Bash (or another POSIX shell) and `python3` on `PATH`.
- **Large Git working trees**: Herdr aborts views that take too long to render. `awsome-changes` caps listed changed files at `200` (`settings.limits.files` in `mods/awsome-changes/mod.json`) and counts the rest so the panel stays responsive.
