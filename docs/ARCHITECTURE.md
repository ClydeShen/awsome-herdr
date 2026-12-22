# Architecture & Design Reference

This document is the concise English architectural, boundary, and shortcut reference for `awsome-herdr`. Programmatic design tokens, icon meanings, navigation flows, and UI conventions live in [`design/`](../design/tokens.json) and are enforced by `scripts/ui-check.py`.

## 1. Workspace Layout (`config/layouts/awsome.json`)

`awsome-herdr` coordinates 9 mods across four layout zones plus shared overlay/resource services:

```text
+------------------+-----------------------+------------------------------------------+
|                  |  Files / Changes      |  awsome-tabs (bar + Files/Changes toggle)|
|  awsome-sidebar  |  (awsome-filetree /   +----------------------+-------------------+
|  (Spaces, Groups |   awsome-changes)     |  Terminals / Editor  |  Preview Column   |
|   & Agents)      |                       |  (awsome-viewer)     |  (awsome-viewer)  |
+------------------+-----------------------+----------------------+-------------------+
|  Sidebar Footer  |  awsome-statusline (Machine, Branch, Agent, Editor, Settings)    |
+------------------+------------------------------------------------------------------+
```

- **Region mods**: `awsome-sidebar`, `awsome-filetree`, `awsome-changes`, `awsome-tabs`, `awsome-statusline`, `awsome-viewer` (editor tabs & global preview column).
- **Service / Overlay mods**: `awsome-menu` (workspace overlay host for `+`/Spaces/Groups/Running Agents/Statusline context menus, Appearance picker, and Close/Kill confirmations), `awsome-config` (unified settings dialog on `Alt+~`).
- **Resource mod**: `awsome-icons` (Material file icons + Phosphor UI icons, read by path only).

## 2. Mod Boundaries & Ownership

Every feature belongs to the mod that owns the underlying data, never by UI label:

| Mod | Owns | Cross-Mod Protocol / Notes |
| --- | --- | --- |
| `awsome-sidebar` | Spaces, groups, ordering, agent list & order (`setAgentOrder`), PR status (`pull_request_status: true` default) | Uses `awsome-menu` via `awsome-menu.requests` |
| `awsome-filetree` | Directory tree, content search, file ops (create/rename/move/trash + scoped `Ctrl+Z` undo) | Read-only Git status via `gitread.js`; opens files via `awsome-viewer.requests` and diffs via `awsome-changes.requests` |
| `awsome-changes` | All Git write operations, working tree status (`limits.files: 200`), commit history graph, stash/branch/remote ops, AI commit generation, inline diff review | Exclusive Git writer (enforced by `C16`); opens `HEAD` / diff views via `awsome-viewer` / `tab.new` |
| `awsome-viewer` | Code editor, syntax highlighting, hot-exit drafts (`data/awsome-viewer/drafts`), AI edit bar (`Ctrl+K`) + hunk review, conflict compare, preview slot | Reads requests from `awsome-viewer.requests`; consumes status bar clicks via `lastStatusClickAt` |
| `awsome-tabs` | Draggable wrapping tab strip, Files/Changes toolbar visibility (probes `mods/awsome-*/mod.json`), per-space panel memory | Never imports sibling mods; delegates menus to `awsome-menu` |
| `awsome-statusline` | Bottom status bar combining Herdr host items, Git sync indicator, and active editor indicators | Opens item menus via `awsome-menu`; the Machine chip opens the `machine` scope (pairing info for the Herdr phone app); branch chip requests `awsome-changes.requests` (`kind: "checkout"`), and `awsome-changes` publishes the Git sync indicator via `awsome-statusline.items` |
| `awsome-menu` | Workspace overlay host (`menuView`, `pickerView`, `confirmView`) for `+`/Spaces/Groups/Running Agents/Statusline menus, Appearance picker, phone-pairing info (`machine` scope), and Close/Kill confirmations | Split cleanly by scope (`terminals`, `spaces-menu`, `agent-menu`, `statusline-menu`, `machine-menu`); the `machine` scope runs one `exec` per open and keeps the result in instance memory; forwards actions via `*.requests` and Herdr commands |
| `awsome-config` | Unified settings UI (`Alt+~`) reading/writing `mod.json` `settings` and `keys.json` | Single source of truth for shortcuts (`keys.json`) |
| `awsome-icons` | Material file icon pack + Phosphor regular UI SVGs (`mods/awsome-icons/ui/*.svg`) | Read by path; `awsome-filetree` watches icon folder only on the primary instance |

### Shared Pure Modules (`SHARED`)

Byte-identical pure-JS helpers placed at `mods/<mod>/<name>.js` (guarded by `ui-check.py` C5):
`agent-send.js`, `confirm.js`, `file-icons.js`, `git-status.js`, `host-os.js`, `hscroll.js`, `key-caption.js`, `later.js`, `layout.js`, `lru.js`, `menu.js`, `request-queue.js`, `settings.js`, `syntax.js`, `trash.js`, `wheel-zoom.js`.

### Runtime State & Overlay Protocols

- **Intentional module-scope state**:
  - `mods/awsome-changes/git/repo-cache.js`: shared scan cache across sidebar and diff instances.
  - `mods/awsome-viewer/main.js`: `cacheOwners` set and `cleanupDirty` flag coordinating shared `.cache` cleanup across viewer instances.
  - `mods/awsome-config/main.js`: one-shot `migration` promise for copying legacy kept settings once per Herdr start.
- **Shortcut capture protocol (`awsome-config`)**: `keys.json` `CAPTURE` section (`mod:awsome-config`) mirrors bound keys from other sections as `awsome-config.cap:<key>` so shortcut recording intercepts them and forwards non-recording presses back via `passOn`.
- **Overlay scopes (`awsome-menu`)**: `plus`, `space`, `spaces`, `group`, `looks`, `agent`, `statusline`, `machine`, `close`, `killagent`.
- **Phone pairing (`machine` scope)**: boundary first. The mods only consume the OS's own facts (network addresses, login user, SSH server state, read by one batched `exec` on this computer) and present them; they never read a password, change SSH, or run the enable step. `awsome-statusline` owns the Machine chip and only opens the popup; `awsome-menu` hosts the popup and runs the lookup.

## 3. Design System

- **Tokens (`design/tokens.json`)**: Layout gap `4px`, bar height `32px`, card radius `10px`; panel header `30px` (`PaneButton` 14px icon in `p3`, `radius 4`); tree row `22px` (`12px` indent/level); list row `28px` (`radius 8`); menu row `31px`; confirm dialog `420px` wide; scrolling lists end with `panel.end` (`12px`).
- **Themes (`config/themes/sources.json`)**: `awsome-dark.json` and `awsome-light.json` derived from shadcn/ui and Apple HIG tokens. Contrast floors: `4.5:1` normal text, `4.0:1` hover/selected text, `3.0:1` indicator bars.
- **Icons (`design/icons.json`)**: Every action icon is registered with one workspace-wide meaning (`C8`).
- **Flows & Conventions (`design/flows.json`, `design/conventions.json`)**: Every mode/view transition has symmetric mouse/keyboard forward and return paths (`C11`) backed by at least two mainstream software references (`C12`).

## 4. Keyboard Shortcuts

All shortcuts are user-configurable in `awsome-config` (`Alt+~`). `config/keys.merge.json` holds Windows/Linux defaults; `config/keys.merge.macos.json` holds macOS overrides merged by action during `./install.sh`.

| Action | Windows / Linux | macOS | Scope |
| --- | --- | --- | --- |
| Open mod settings | `` Shift+Alt+` `` (`alt-~`) | `` Shift+Alt+` `` | Global |
| File tree: parent folder | `Ctrl+Alt+Backspace` | `Ctrl+Alt+Backspace` | File tree |
| File tree: enter folder | `Ctrl+Alt+Enter` | `Ctrl+Alt+Enter` | File tree |
| File tree: follow active pane | `Ctrl+Alt+Home` | `Ctrl+Alt+Home` | File tree |
| File tree: undo file op | `Ctrl+Z` | `Cmd+Z` | File tree |
| File tree: copy / paste files (system clipboard) | `Ctrl+C` / `Ctrl+V` | `Cmd+C` / `Cmd+V` | File tree |
| File tree: move to Trash | `Delete` | `Cmd+Backspace` | File tree |
| Rename (file, space, group) | `F2` | `F2` | File tree / Sidebar |
| Changes: commit | `Ctrl+Enter` | `Cmd+Enter` | Commit input |
| Changes: next repo with changes | `Alt+N` | `Ctrl+Alt+N` | Changes |
| Cancel / clear selection | `Esc` | `Esc` | Active panel |
| Editor: save | `Ctrl+S` | `Cmd+S` | Viewer |
| Editor: AI edit | `Ctrl+K` | `Cmd+K` | Viewer |
| Editor: go to line | `Ctrl+G` | `Ctrl+G` | Viewer |
| Editor: toggle line comment | `Ctrl+/` | `Cmd+/` | Viewer |
| Editor: toggle block comment | `Alt+Shift+A` | `Ctrl+Shift+A` | Viewer |
| Editor: move line up / down | `Ctrl+Shift+Up/Down` | `Cmd+Ctrl+Up/Down` | Viewer |
| Editor: duplicate line | `Ctrl+Shift+D` | `Cmd+Shift+D` | Viewer |
| Editor: insert line below / above | `Ctrl+Enter` / `Ctrl+Shift+Enter` | `Cmd+Enter` / `Cmd+Shift+Enter` | Viewer |
| Editor: select line | `Ctrl+L` | `Cmd+L` | Viewer |
| Editor: indent / outdent | `Ctrl+]` / `Ctrl+[` | `Cmd+]` / `Cmd+[` | Viewer |
| Editor: match bracket / join lines | `Ctrl+Shift+M` / `Ctrl+J` | `Cmd+Shift+M` / `Cmd+J` | Viewer |
| Editor: toggle word wrap | `Alt+Z` | `Ctrl+Alt+Z` | Viewer |

**Herdr-reserved keys (never bind)**: `alt-up/down`, `alt-1..9`, `alt-h/j/k/l`, `alt-left/right`, `ctrl-1..`, most `ctrl-shift-*`, and `ctrl-alt-shift-escape` (emergency reset).

## 5. Open Architectural Decisions & Deferred Features

- **Resolved architectural decisions** (from the 2026-12-02 codebase audit):
  1. Pruned dead and internal tuning constants from `mod.schema.json`.
  2. Formalized `awsome-menu` as the workspace overlay host, split cleanly by scope (`terminals`, `spaces-menu`, `agent-menu`, `statusline-menu`).
  3. Removed unmounted `Lists` / `PanelToggle` views from `awsome-sidebar`.
- **Deferred feature**: **Batch Rename** in `awsome-filetree` (find/replace, prefix/suffix, sequential numbering with live conflict preview and single-step `Ctrl+Z` undo).
