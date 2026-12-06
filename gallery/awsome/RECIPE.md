# awsome

awsome-herdr is a Herdr layout for reviewing agent work without keeping VS Code open beside it. The sidebar groups spaces by colour and shows which agent is waiting for input. The file tree marks changed files, the Git panel commits and draws the branch graph, and diff comments go back to the agent. Built from nine mods, most of which also install on their own.

![awsome](preview.png)

## What you see

The window has no native title bar (`titlebar: "none"`). The canvas behind everything is `#0a0a0a` in dark and `#fafafa` in light. Dividers are 1px in the `border` color (`#ffffff1a` dark, `#e5e5e5` light). Text runs from 11px to 13px.

Left to right:

- **Sidebar**, 268px wide, `chrome` background (`#171717` dark, `#ffffff` light). Not drag-resizable. Top to bottom:
  - Brand row, 46px, with the Herdr logo, the word "Herdr", a search icon and a sidebar toggle icon. It is a window drag area.
  - **Spaces** list (top half). A header row "Spaces" with a sort button and a `+` button. Each space is a 28px row with a small muted dot, the space name and its git branch in dim text. The active row has a `selected` fill and a 4px `accent` bar on its left edge. Spaces can sit in collapsible groups.
  - **Agents** list (bottom half). A header row "Agents" with a sort button. By default rows are grouped by space; the sort menu also offers Priority (headings "Needs you", "Done", "Working" and "Idle"), main space and name prefix. Each row has a status dot, the program icon, the agent's name, its space name and a status word. Each half of the sidebar has weight 1 and a minimum of 90px.
  - Footer, 32px, with a settings gear on the left (a small `accent` dot appears on it when a Herdr update is ready), then a sliders button for the awsome-config settings dialog (only when `awsome-config` is installed), and on the right an "Add machine" button with plus and server icons.
- **Work column**, top to bottom:
  - **Tab strip**, 42px, also a window drag area. Tabs are rounded chips with the program's icon and a label. The active tab has a raised fill and a close x. A `+` button follows the last tab. Right-aligned are the **Files** and **Git** panel toggles, a "more" button, then the window buttons (drawn only where the system draws none, which Herdr documents as Windows and Linux).
  - **Work body**, a row with 4px padding and a 4px gap between cards. Every card has a 10px radius and a 1px `border`. From left to right:
    - **Panel**, 368px (280 to 900), `surface` background. Hidden until you open Files or Git.
      - Files: a 30px header with the folder name, Tree and Search view buttons, and small icons for up, home (follow the focused pane), eye (dotfiles), details and collapse all. Below it a change summary bar ("1 new", "2 modified", +7 -5, with a colored underline). Then a "Filter files" box, then the tree. Tree rows are 22px with Material file icons. Modified files are colored and show +N -N counts. A clean file shows a date (the details column default). A 24px footer line shows the cursor path.
      - Git: a commit box, staged and unstaged change lists, and a history view.
    - **Preview**, weight 4 (minimum 280), `background` color. Hidden until you click a file. It shows the file with line numbers and syntax colors.
    - **Main**, weight 3 (minimum 360). It holds the terminal panes of the active tab. Each pane has a 30px header (always visible), drawn by Herdr's shipped `pane` mod: the program icon, the agent's name or the terminal title, the folder, the agent's status, and split, zoom and close buttons. It has a 1px border, a 10px radius and a 4px gap between splits. The focused pane's border is `accent` (`#0091ff` dark, `#1e6ef4` light). A single pane still gets this chrome (`lone: true`). Terminal text is inset 14px horizontally and 12px vertically (`terminal_padding` is `[x, y]`).
  - **Status bar**, 32px. On the left it shows the machine ("This computer"), the git branch, a sync indicator (from `awsome-changes`, only when the branch has an upstream or can be published) and an agent count such as "0 agents" (with "· N need you" when agents are blocked). While an editor is active, the editor items (line:col, indent, encoding, EOL, wrap) also sit on the left. On the right it shows a command-palette hint: the key bound to `app.palette` followed by "commands" (Herdr's default binding is `ctrl-shift-p`). Clicking it runs `app.palette`. The hint belongs to `awsome-statusline`; the palette itself is Herdr's.

Status colors, dark / light: working `#ff9230` / `#c55300`, blocked `#ff6165` / `#e9152d`, done `#30d158` / `#008932`, idle `#737373` / `#a1a1a1`. Selection is `#113651` dark and `#c7dbfc` light.

## How it behaves

- **Agent statuses.** In the Agents list a dot shows each agent's state, with a status word at the right of the row. Working is an orange dot that pulses (opacity 0.35 to 1) with the elapsed time (for example "5m") as the word. Blocked is a red dot with "needs you", and sorts into "Needs you" at the top in Priority sort. Done is a green dot with "done" while Herdr reports the agent as done. Idle is a gray dot with "idle". In the tab strip a tab shows an orange spinner while working, a red dot when blocked and a green dot when done, and nothing when idle. The status bar shows the agent count, with "· N need you" when any are blocked, and a tooltip with the counts per status.
- **Spaces.** Click a row to switch space. Drag rows to reorder or to move them into groups (with the Manual sort). Click a group heading to fold it. Right-click opens the space menu. The `+` in the Spaces header runs `space.new`. The `+` after the last tab opens a menu of shells, agents and worktrees.
- **Sidebar button.** By default it folds the sidebar to a 44px rail (76px on macOS), which `awsome-sidebar` draws as a compact rail whenever the sidebar is narrower than 160px. The `sidebar_button` option can switch it to hide the sidebar instead.
- **Panels.** Files and Git in the tab strip toggle the side panel. They never show at the same time, because the panel is one stack (`panel-body`) with `files` active by default. Each space remembers its own panel.
- **Preview.** A single click on a file in the tree opens the Preview card. A double click or Enter promotes the file to its own editor tab. A click on a changed file in Git opens its diff in an editor tab instead (inline by default, with a split layout available).
- **Editor.** Edits are drafts that survive a restart. Ctrl+S saves. Ctrl+K sends the selected lines to the space's agent for a Keep or Revert review.
- **Git.** Stage, commit (Ctrl+Enter), amend, branch and checkout from the panel. The status bar branch chip opens a branch picker. Review notes written on diff lines are sent to an active agent in the space.
- **Keys.** Alt+~ opens the awsome-config settings dialog. The file tree uses F2 (rename), Delete (trash), Ctrl+Z (undo), Shift+F10 (menu) and Ctrl+Alt+Backspace, Ctrl+Alt+Enter, Ctrl+Alt+Home (up, into, follow). The editor and Git keys are listed in keys.json.
- **Settings.** The layout declares four options (Pane gaps off, 4, 8 or 12; Sidebar button; Space marks as color or letter; Helpers show or folded). Herdr shows them in its layout options. Each mod's own settings live in awsome-config.

## Built from

Folder: `layouts/awsome.json`, `mods/awsome-*/`, `themes/awsome-dark.json`, `themes/awsome-light.json`, `keys.json`. The layout sets `theme: {light: "awsome-light", dark: "awsome-dark"}`, `background: "canvas"`, `terminal_padding: [14, 12]`, `divider: {width: 1, color: "border"}`, `titlebar: "none"` and `traffic_lights: [12, 16]`.

Node tree (`root` is a row):

```text
root (row)
  sidebar (column, 268px, min 44, max 480, background chrome, resizable false)
    brand           block awsome-sidebar {view: "brand"}   46px, window_drag
    sidebar-lists (column)
      spaces        block awsome-sidebar                   weight 1, min 90
      agents        block awsome-sidebar {view: "agents"}  weight 1, min 90
    sidebar-footer  block awsome-sidebar {view: "footer"}  32px
  work (column, resizable false)
    tabs            block awsome-tabs                      42px, window_drag
    work-body (row, padding 4, gap 4)
      panel (column, 368px, min 280, max 900, hidden, background surface, border 1 border, radius 10)
        panel-body (stack, active "files")
          files     block awsome-filetree
          changes   block awsome-changes
      preview       block awsome-viewer {mode: "slot"}     weight 4, min 280, hidden, background background, border, radius 10
      main          block {tab: "active", pane: {...}}     weight 3, min 360
    status          block awsome-statusline                32px
```

`main` pane props: `header {content: {mod: "pane"}, reveal: "always", height: 30, position: "top"}`, `background: "background"`, `border {width 1, color "border"}`, `focus {width 1, color "accent"}`, `radius: 10`, `gap: 4`, `lone: true`. The header uses the shipped `pane` mod.

The four layout `options` (`pane_gaps`, `sidebar_button`, `space_marks`, `helpers`) are `choice` options. `pane_gaps` rewrites `work-body.gap` and `main.content.pane.gap`. The other three are read by awsome-sidebar. Keep the defaults `4`, `rail`, `color` and `show`.

Mods and roles:

| Mod | Role |
| --- | --- |
| `awsome-sidebar` | Brand, Spaces, Agents and footer views, chosen by `props.view`. Owns space groups, order and agent order. |
| `awsome-tabs` | Tab strip and the Files and Git panel toggles. |
| `awsome-filetree` | The Files panel: tree, filter, content search, file operations and undo. |
| `awsome-changes` | The Git panel: status, staging, commits, history, branches and the diff review. It is the only mod that writes to git. |
| `awsome-viewer` | Preview card and the editor tabs, with highlighting and draft saving. |
| `awsome-statusline` | The bottom bar. |
| `awsome-menu` | Popup host for the `+`, space, group, agent and statusline menus, the appearance picker and the confirm dialogs. Not placed in the layout. |
| `awsome-config` | Settings dialog (860x620). Writes each mod's `mod.json` `settings` and `keys.json`. Not placed in the layout. |
| `awsome-icons` | Material file icons and Phosphor UI SVGs, read by path by the other mods. No view. |

Herdr pieces used: the shipped `pane` mod, `tab: "active"` content, and Herdr commands such as `mod.open:awsome-config` plus the tab, space and pane commands the mods call. `keys.json` defines these sections:

- `global`: `alt-~` runs `mod.open:awsome-config`.
- `mod:awsome-filetree`: ctrl-alt-backspace (`awsome-filetree.up`), ctrl-alt-enter (`.into`), ctrl-alt-home (`.follow`), shift-f10 (`.menu`), f2 (`.rename`), delete (`.trash`), ctrl-z (`.undo`), ctrl-c (`.copy`), ctrl-v (`.paste`).
- `mod:awsome-viewer`: ctrl-s (`.save`), ctrl-k (`.aiEdit`), ctrl-g (`.goto`), ctrl-/ (`.comment`), ctrl-shift-up and ctrl-shift-down (`.moveUp` and `.moveDown`), ctrl-shift-d (`.duplicate`), ctrl-enter (`.insertBelow`), ctrl-shift-enter (`.insertAbove`), ctrl-l (`.selectLine`), ctrl-] and ctrl-[ (`.indent` and `.outdent`), alt-shift-a (`.blockComment`), ctrl-shift-m (`.matchBracket`), ctrl-j (`.joinLines`), alt-z (`.wrap`).
- `mod:awsome-changes`: alt-n (`awsome-changes.nextRepo`).

Programs the mods run through `exec`: `git` (status, stage, commit, branch, history, diffs, and fetch, pull and push in `awsome-changes`), `gh` (pull request status in the sidebar; optional), `rg` and `fd` (file listing and content search outside Git repositories), `sh`, `du`, `cat` (`/etc/shells`), `open` or `xdg-open` (reveal and open files), `curl` (remote images in Markdown previews), on Windows also `explorer.exe`, `where.exe`, `wsl.exe` and `powershell`, and the agent CLI chosen for commit messages (`claude`, `codex`, `gemini`, `opencode`, `agent`, `copilot`, or a custom command). Through `hc` they run `hc machine ls`, and `hc send` and `hc keys` to reach an agent. Editor drafts are written to `data/awsome-viewer/drafts` and settings to `data/awsome-config`.

Themes are full Herdr themes. Key tokens, dark / light: `background` `#171717` / `#ffffff`, `canvas` `#0a0a0a` / `#fafafa`, `chrome` and `surface` `#171717` / `#ffffff`, `raised` `#262626` / `#f5f5f5`, `foreground` `#fafafa` / `#0a0a0a`, `muted` `#a1a1a1` / `#737373`, `dim` `#737373` / `#a1a1a1`, `border` `#ffffff1a` / `#e5e5e5`, `hover` and `selected` `#ffffff10` / `#0000000a`, `accent` and `ring` `#0091ff` / `#1e6ef4`. The status colors are listed above.

## Watch out

- **Copy the themes.** The layout names `awsome-dark` and `awsome-light`. Copy `themes/awsome-*.json` into the user's `themes/` folder, or the layout falls back to the stock look.
- **Mods depend on each other.** The other eight mods read icons from `mods/awsome-icons` by path, so copy that folder too. Copy all nine `mods/awsome-*` folders. `awsome-sidebar`, `awsome-tabs` and `awsome-statusline` open `awsome-menu` popups, so without it the space, group, agent, "+" and status bar menus do not appear (Herdr lists `no mod folder` for it in `herdr-app status` errors). `awsome-filetree` and `awsome-changes` talk to `awsome-viewer`; without it `awsome-filetree` shows the file inside the Files panel instead.
- **The panel and the preview start hidden** (`hidden: true`). A fresh window shows only the sidebar, tabs, terminals and status bar. This is correct; open Files or Git from the tab strip.
- **Settings.** Open awsome-config with `alt-~` (Shift+Alt+backtick). It needs the `global` key in `keys.json`. `alt-~` is not reserved by Herdr. Do not bind Herdr-reserved keys (`alt-1..9`, `alt-h/j/k/l`, `alt-up/down/left/right`, `ctrl-1..`, most `ctrl-shift-*`).
- **Merge keys, do not replace.** Merge `keys.json` into the user's keys file and ask before replacing a key they already use. The shipped keys are Windows and Linux defaults; on macOS, Cmd replaces Ctrl for most editor keys.
- **Programs and files outside the mod folders.** The mods run `git`, `rg`, `fd`, `sh`, `du`, `gh`, `hc`, `open` and `xdg-open` (plus agent CLIs, see Built from) and read and write files in the user's project folders (file tree operations, trash and undo, saving edited files, git commits, discard snapshots). Tell the user before installing.
- **Network.** `gh` queries GitHub for pull request status when `pull_request_status` is on (the default). `awsome-changes` runs `git fetch` automatically every 3 minutes while the window is active (setting `fetch.auto`, default on) and runs `git pull` and `git push` when the person syncs or publishes. `awsome-viewer` downloads remote image URLs in a Markdown preview with `curl` (`curl.exe` on Windows). The agent CLI that writes a commit message runs with the staged diff in its prompt and talks to its own service. The editor's AI edit and the diff review comments are sent with `hc send` to an agent already running in the space.
- **Required tools.** `git` must be on `PATH`. Inside a Git repository the file list and content search use `git`. Outside one, content search needs `rg`, and the file list uses `rg`, then `fd`, then `find` (PowerShell on Windows). `gh` is optional.
- **Limits.** The changes list is capped at 200 files for render speed. The sidebar cannot be dragged (`resizable: false`); it folds to 44px. The agent list only works for agents Herdr itself reports.
- **Render timeouts.** A view that takes too long to render shows "This view could not be re-rendered" with no log. Keep the 200 file cap on the changes list.
- **Names.** If a layout or mod named `awsome` or `awsome-*` already exists, rename the layout file, the `mod` values in the layout and the folder names together.
- **Version.** The layout file records `cloned_from: {name: "main", version: "0.1.18"}`.

## Done when

- `herdr-app check mods/<name>` passes for each of the nine mods: `awsome-sidebar`, `awsome-tabs`, `awsome-filetree`, `awsome-changes`, `awsome-viewer`, `awsome-statusline`, `awsome-menu`, `awsome-config`, `awsome-icons`.
- `layout.switch awsome` shows the 268px sidebar on the left, the 42px tab strip, the terminals with 30px pane headers and the 32px status bar. The panel and the preview are not shown.
- `herdr-app status` lists no `errors`.
- Both themes load: switching Herdr's appearance changes the canvas from `#0a0a0a` to `#fafafa` and the focused pane border from `#0091ff` to `#1e6ef4`.
- Clicking Files in the tab strip opens a 368px panel with the tree; clicking Git swaps it for the changes panel. Clicking a file in the tree opens the Preview card to the right of the panel.
- Starting an agent in a space adds a row to the Agents list and the dot color follows its status (orange pulsing, red, green, gray).
- `alt-~` opens the 860x620 settings dialog, and `layout.select` of `files` and `changes` in `panel-body` switches the panel.
- The sidebar button folds the sidebar to a 44px rail, and the Pane gaps option changes the gap between panes.
