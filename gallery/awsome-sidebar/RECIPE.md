# Awsome Sidebar

A 268px left sidebar for Herdr made of four stacked pieces: a brand row (Herdr logo, search, fold button), a Spaces list with collapsible color-tinted groups, git worktrees nested under their main repo, branch and pull request status, and a live Agents list below it, then a footer with Settings, Mod settings and Add machine. Every agent shows a status dot and a "needs you" cue, so the person sees which space or agent wants attention without opening it. It folds to a 44px rail of numbers and dots.

![Awsome Sidebar](preview.png)

## What you see

All four pieces use the theme token `chrome` as background (`#171717` dark, `#ffffff` light in the awsome themes). Body text is 13px; small labels are 11px. Space names and branch names use JetBrains Mono.

1. **Brand row**, 46px tall: left padding 14px (76px on macOS when not fullscreen, to clear the traffic lights). A 20px Herdr logo (rounded 5), the word "Herdr" (13.5px, semibold, `foreground`), then two 26px icon buttons (rounded 6, `muted`, hover `hover` background): search (15px) and sidebar toggle (15px).
2. **Spaces**, header 32px: "Spaces" label (11px, medium, `muted`), then a sort button and a "New space" plus button (26px, 14px icons). Below, a scrolling list with 8px side padding and 4px gaps.
   - Space row: 28px tall, rounded 8, 8px padding. Left to right: a 16px mark, the space name (JetBrains Mono, max 150px, truncated), an 8px `blocked` dot when any agent in the space needs the person, the branch name (11px mono, `muted`, right aligned, truncated), then a tail with the pull request badge and, on the active space only, `↑n` / `↓n` ahead and behind badges (20px high, 11px).
   - Mark, default ("color" mode): an 8px `muted` dot centered in a 16px box. A color chosen in Appearance tints the whole row background with that color at alpha `14` (dark theme) or `0a` (light).
   - Mark, "letter" mode: a 16px rounded-5 square filled with one of six hues, holding the first letter of the name (or the name's leading emoji) in 10px bold `ansi0`; the name is then shown without that emoji. Hues: teal `#22a99a`, orange `#e3814f`, blue `#5b8def`, purple `#8b7cf6`, green `#3fae6a`, pink `#d9649a`. They are handed out round robin to the least used hue; a space named `~` gets none.
   - A custom icon picked in Appearance replaces the mark with a 16px icon from `mods/awsome-icons/ui/`.
   - The active space has `selected` background and a 4px wide, 24px tall `accent` bar on its left edge.
   - Worktrees: a space whose folder is a linked git worktree of a repo that also has a main space is nested directly under that main space, indented with a 24px rail (`├─` / `└─` drawn as 1.5px `input` lines) and a 13px branch icon instead of a mark.
   - Group: a rounded-8 block behind its member rows, tinted with the group color (or `hover` if none). Its header is 28px: chevron (12px), the group name (13px, medium), and an 8px `blocked` dot if any member needs the person.
   - Pull request badge: a 13px icon and `#number` (11px) colored by state: open `ansi2`, ready to merge `ansi2` with a trailing `✓`, conflicts or failed checks `ansi1`, changes requested `ansi3`, draft `dim`, merged `ansi5`, closed `ansi1`. When two or more PRs match, `+n` follows. If the last PR lookup failed, the row grows 22px and shows "PR may be stale" or "PR unavailable" (11px, `dim`).
   - When at least one machine is known (see below), rows are split under machine headers (26px, 11px, `dim`): "This computer" and each remote name.
3. **Agents**, separated from Spaces by a 1px `border` line, header 32px: "Agents" and a sort button. Each agent row is 28px, rounded 8: an 8px status dot, the agent program icon (16px), the tab name (max 140px, truncated, `foreground`, or `muted` when idle and unfocused), the space name (11px, `muted`), the machine name (11px mono) for remote agents, a helper fold button when the agent has helper terminals, and at the right either the status text or, while hovered, a pin button. The focused agent has `selected` background.
   - Status dot colors: working `working` (`#ff9230` dark, `#c55300` light), blocked `blocked` (`#ff6165` / `#e9152d`), done `done` (`#30d158` / `#008932`), idle `dim`.
   - Status text (11px): working shows elapsed time (`<1m`, `5m`, `2h`, `3d`) in `muted`; blocked shows `needs you` in `blocked`; done shows `done` in `done`; idle shows `idle` in `dim`.
   - Group headers (28px, 11px, medium, chevron + label): default grouping is by space (label in mono). Priority sort uses the sections `Needs you`, `Done`, `Working`, `Idle`, colored with the matching status color.
   - Helpers are drawn as 28px sub rows under their agent, indented 12px per level with 1px `border` guide lines, each with a status dot, name and status text.
4. **Footer**, 32px, 1px top `border`: a Settings gear, a "Mod settings" sliders button, a flexible gap, and an "Add machine" button (small plus and server icons). Buttons are 26px high, 6px horizontal padding, `muted`, hover `foreground` on `hover`. When a Herdr app update is ready the gear gets a 6px `accent` dot.

Folded rail (sidebar narrower than 160px): the brand row drops the logo, name and search and keeps only the toggle. Spaces become 26px rows showing the space number (`muted`, `foreground` when active; with letter marks an 18px letter square instead) and then the PR icon or a status glyph: `●` colored by status for blocked and done, `·` otherwise. Agents become 26px rows with a right aligned number and an 8px status dot centered in a 14px box, plus a 28px `»` row at the bottom ("Expand sidebar").

## How it behaves

Statuses

- working: dot pulses between opacity 0.35 and 1 over 1200ms, elapsed time on the right. Counts as urgency 2.
- blocked: red dot and `needs you`. A blocked agent also puts an 8px dot (tooltip "An agent needs you") on its space row and its group header. Urgency 4, listed first in Priority sort. A space is marked blocked when Herdr reports its status as blocked.
- done: green dot, `done`. Urgency 3.
- idle: dim dot, `idle`, dimmed name when unfocused. Urgency 1. Herdr's `done` on a tab is treated as `idle` for the elapsed-time bookkeeping, and a helper's `done` is shown as `idle`.
- The elapsed time counts from the agent's own `since`, otherwise from when this mod first saw its current status (kept in `localStorage`, entries older than 30 days dropped). The list redraws every 30s while the window is active.

Brand row

- Search button: `mod.open` the shipped `picker` mod. Toggle button: if the sidebar is wide, it remembers the width in the shared key `sidebar.width`, then either folds to a rail (`layout.resize` `sidebar` to 44px, 76px on macOS) or, when the layout option `sidebar_button` is `hide`, runs `layout.hide` on `sidebar`. If already narrow it resizes back to the remembered width (268 if none). On macOS the toggle is not drawn in the rail.

Spaces

- Click: `space.select`. Right-click: opens the `awsome-menu` popup (scope `space`, or scope `spaces` for a multi selection) at the size `awsome-menu` last published.
- Multi select: Ctrl-click (Cmd on macOS) toggles a space; Shift-click selects the range from the anchor, only among spaces on the same machine. Esc clears. Selected rows (two or more) get the `selected` background.
- Drag and drop (only when sort is Manual): press and move 6px to start. A 2px `accent` line shows the drop position; dropping on a group header, or between rows of a group, joins that group; dropping between top-level rows removes the space from its group. Linked worktrees nested under a main space are not draggable on their own. Esc cancels. Dragging a group header moves the whole group. Moves are applied with `space.move {id,index}`. Drops across machines are refused.
- Group header click folds or unfolds. Right-click opens the `awsome-menu` popup (scope `group`). Groups fold out automatically when the active space is inside a folded group. Groups with no members disappear. A new group starts in rename mode (text field with `accent` border, Enter saves, Esc cancels).
- Sort menu (popover): Manual, Recent, Name. Recent orders by last status change in any tab of the space. Saved in shared key `spaces.sort`.
- "+" in the header: `space.new`.
- New spaces appear after at most about 1.5s so the list does not jump while git info loads.
- Active space scroll: when the active space changes by something other than a click in this list, the list scrolls to it.
- Pull request badge: Ctrl-click (Cmd on macOS) the `#number` opens the PR URL in the browser; tooltip shows `repo#number · state`, title, URL and the hint. The status is taken from `git config branch.<name>.herdr-pr` (`owner/repo#N`) if present, otherwise matched by branch name among the GitHub remotes' PRs (open ones preferred, else the most recent).
- Remote machines: shown when `hc machine ls --json` lists non temporary machines (refreshed every 15s while the window is in front). A header click folds that machine (remembered in `localStorage`). The header "+" runs `space.new {machine}`. Not-connected machines show their state in words; `needs_login` shows `needs a login: run hc machine login <name>` with a Copy button; a machine whose core was replaced shows "Connect", which runs `hc machine rm <name>` then `hc machine add ... --name <name>`; a machine that stops agents on logout shows a `⚠` that opens the `machine-add` dialog (560px). An empty machine shows "New space there". In the rail, clicking a header of a machine that needs login opens `app.settings` at section `machines`.

Agents

- Click a row: `pane.focus {pane}`. Right-click: `awsome-menu` popup (scope `agent`). Hover shows a pin button (tooltip "Pin to the top" or "Unpin") that runs `terminal.pin {terminal, pinned}`; pinned agents form a "Pinned" group at the top in every sort.
- Sort menu: Priority, Grouped by space (default), Grouped by main space (uses the shared key `awsome-sidebar.space-parents`, which the Spaces list writes), Grouped by prefix (prefix like `ABC-123` or `ABC-fix` found in the space or tab name, shown as `ABC-`; others under "No prefix"). Saved in `agents.sort`. The order shown is also passed to Herdr with `setAgentOrder`.
- Group header click folds. A folded group shows a dot for its most urgent status (not in Priority sort) and a tooltip such as `2 working · 1 needs you`.
- Helpers (child terminals of an agent): shown under the agent unless folded. The fold chevron on the agent row (or a click on the agent icon) toggles them; when folded it shows the helper count, tinted with the most urgent helper status. Helpers that are blocked force the list open. The layout option `helpers` (`show` or `folded`) sets the starting state. Click a helper: `pane.focus {terminal}` if it is a listed agent, otherwise `terminal.peek {terminal}`. Right-click: agent menu for that terminal.
- Names: by default the tab name; with setting `agent_name` = `title` the cleaned terminal title (leading symbols and `[ ! ]` markers stripped).
- Rail: click `pane.focus`, tooltip `<name> · <status>`, right-click agent menu.

Footer

- Settings: `app.settings`. Mod settings: `mod.open awsome-config`, shown only when `mods/awsome-config/mod.json` exists. Add machine: `mod.open machine-add`. Tooltips append the bound key when one is bound (for example `Mod settings (Alt+~)`), and `· Update ready` on Settings when an update is ready.

## Built from

Layout (the sidebar expects these node ids):

- `sidebar`: a `column`, `size.px` 268, `min` 44, `max` 480, `background: "chrome"`, `resizable: false`. The mod reads its `size.px` to decide folded (< 160).
- Children: `brand` (block, mod `awsome-sidebar`, props `{view:"brand"}`, `size.px` 46, `window_drag: true`), `sidebar-lists` (column) holding `spaces` (block, mod `awsome-sidebar`, no props, weight 1, min 90) and `agents` (block, props `{view:"agents"}`, weight 1, min 90), and `sidebar-footer` (block, props `{view:"footer"}`, `size.px` 32).
- Layout options read through `layoutOptions()`: `sidebar_button` (`rail` | `hide`, default `rail`), `space_marks` (`color` | `letter`, default `color`), `helpers` (`show` | `folded`, default `show`). `layoutOptions()` always returns an object (empty when the layout declares none, and only declared keys otherwise), so an undeclared option reads as `undefined` and the mod behaves as the default: `undefined` is not `hide`, `letter` or `folded`.

Mod `awsome-sidebar` (`mod.json`: `place: "none"`, no overlay; one `View` class, `props.view` selects `brand`, `agents`, `footer`, anything else is the Spaces list).

- Settings in `mod.json` under `settings`: `pull_request_status` (boolean, default `true`, needs GitHub CLI `gh`), `agent_name` (`tab` | `title`, default `tab`). Read with `readTextFile` from `<appHome>/mods/awsome-sidebar/mod.json`; unknown keys or wrong types are logged with `console.warn` and ignored. If `awsome-config` is installed it edits these through the schema in `mod.schema.json`.
- Shipped Herdr mods and assets used: `picker` (search), `machine-add` (Add machine and the logout warning), `workspace-chrome` icons `search.svg` and `sidebar.svg`, the image `frame/welcome/herdr.png`. Other mods: `awsome-menu` (popups), `awsome-config` (Mod settings button), `awsome-icons` (`mods/awsome-icons/ui/<icon>.svg` for custom space icons).
- Own art in `mods/awsome-sidebar/icons/`: arrow-down-a-z, branch, check, chevron-down, chevron-right, clock, closed, draft, git-branch, grip-vertical, layers, merged, monitor, panel-right, pin-off, pin, plus, pull-request, server, settings, sliders, spinner, tag (23 monochrome SVGs, tinted by `text_color`).
- Herdr functions: `spaces`, `panes`, `agents`, `terminals`, `machines`, `focused`, `theme`, `window`, `layout`, `layoutOptions`, `run`, `openOverlay`, `shared`/`setShared`, `setAgentOrder`, `updates`, `keys`, `exec`, `hc`, `watchFolder`, `readTextFile`, `appHome`, `checking`.
- Commands run: `space.select`, `space.new`, `space.move`, `pane.focus`, `terminal.pin`, `terminal.peek`, `layout.resize`, `layout.hide`, `app.settings`, `mod.open`.
- Programs run (see Watch out): `git`, `gh`, `hc`.
- Shared keys written: `awsome-sidebar.groups` (`{list:[{id,name,color,folded,machine}], of:{"<machine>|<folder>": groupId}}`), `awsome-sidebar.looks` (`{"<machine>|<folder>": {color, icon}}`), `awsome-sidebar.hues` (the six hex colors above), `awsome-sidebar.space-parents`, `space.colors`, `sidebar.width`, `sidebar.collapsed`, `spaces.sort`, `agents.sort`. Read: `awsome-sidebar.requests`, `awsome-menu.size`.
- Requests from `awsome-menu` arrive in `awsome-sidebar.requests`, one slot per sender `{kind, ..., n}`; kinds: `join`, `newGroup`, `ungroup`, `fold`, `rename`, `groupColor`, `look`. A request older than 5s before the mod started, or with an `n` already handled, is ignored. Handling is deferred one tick so it does not run during render.
- Git status per space: `git rev-parse --show-toplevel` and `--git-common-dir` (linked worktree = common dir is not `<root>/.git`), `git symbolic-ref -q HEAD`, `git rev-list --left-right --count HEAD...@{upstream}`, 10s timeout, at most 6 at once, run `on` the space's machine. Refreshed when the branch changes, on revisiting a space, when a terminal finishes work, when a machine reconnects, when the repo folder changes (`watchFolder`), and every 60s for a place already read whose machine is not folded. The check pass that decides this runs every 10s on a timer and, at most once a second, after a re-render, only while the window is in front.
- Pull request status: `git config --get branch.<b>.herdr-pr`, `git remote -v`, then `gh pr view` or `gh pr list --repo <r> --head <b> --state all --limit 100 --json ...`, 20s timeout, cached 60s per query, repolled every 60s per space.

## Watch out

- **Runs programs.** `git` (read only, with `exec`, on the space's machine), `gh` (only when `pull_request_status` is true; executed on this computer, not on the remote, and talks to GitHub over the network), and `hc machine ls --json` every 15s while the window is in front, plus `hc machine rm|add` when the person presses Connect.
- **Reads files outside its folder:** `<appHome>/mods/awsome-config/mod.json` (only to know whether to show the Mod settings button).
- **Needs `awsome-icons` in `mods/awsome-icons/`.** Custom space icons are loaded from `mods/awsome-icons/ui/<name>.svg`. Without it, a chosen icon draws nothing. Everything else uses the mod's own `icons/`.
- **`awsome-menu` is a hard link for right-click and for Group and Appearance.** Right-click opens `openOverlay({mod:"awsome-menu", ...})`; without that mod there is no space, group or agent menu: Herdr opens the overlay with no mod to draw in it and lists `mod awsome-menu: no mod folder ~/.config/herdr-app/mods/awsome-menu` in the errors of `herdr-app status`. Left-click, drag and drop, folding and sorting work without it. The menu also reads the sidebar's shared keys (`awsome-sidebar.groups`, `.looks`, `.hues`).
- **`awsome-config` is optional.** Without it the Mod settings button is not drawn; settings are then edited by hand in `mod.json` `settings`.
- **Layout dependence.** The Brand and Agents views read the folded state from the layout node `sidebar`'s `size.px` (below 160 is folded); a layout without a node of that id never counts as folded for them. The Spaces list uses its own measured width first and the node's `size.px` only before it has been measured. The toggle button, `layout.resize` and `layout.hide` all address `sidebar`. A layout without the three options works with the defaults.
- `awsome-tabs` reads the shared key `sidebar.width` and the layout node `sidebar` to offer a "Show sidebar" button when the sidebar is hidden; this mod only writes `sidebar.width`.
- **Row event handlers.** Each space row owns left mouse down/move/up for drag; a click is recognised in the mouse-up handler (`pressRow` + `click`), not with `on_click`. The PR link stops propagation only on Ctrl/Cmd so a plain click still selects the space.
- **Truncation is estimated, not measured.** The branch label room is the sidebar width minus fixed gutters and the name length (7.8px per character, capped at 150); tooltips appear when that estimate overflows.
- **Slow or missing `gh`.** Failures show as "PR unavailable" or "PR may be stale"; the git parts still work. Detached HEAD shows `detached` and no PR.
- `awsome-sidebar.requests` needs `awsome-menu` to write it; `awsome-sidebar` never writes it itself.
- Status vocabulary is Herdr's: `working`, `blocked`, `done`, `idle`. Herdr's `error` status on a helper is shown as `blocked`.
- Controls that do nothing: with sort Recent or Name, dragging spaces is disabled (rows do not start a drag).
- Platform: macOS adds 76px left padding to the brand row and uses Cmd instead of Ctrl for multi select and PR links; elsewhere Ctrl.

## Done when

- `herdr-app check mods/awsome-sidebar` loads without errors and `herdr-app status` lists no errors for the mod.
- With the layout above, a 268px sidebar shows brand row (46px), Spaces, Agents and a 32px footer; `herdr-app shot` shows the logo, "Spaces", "Agents" headers and three footer buttons (two if `awsome-config` is missing).
- Clicking the toggle changes `sidebar` to 44px (76px on macOS) and back to 268px; with option `sidebar_button` set to `hide` it hides the node instead.
- Creating a second space in a git repo shows its branch name in mono on the row (unless it is `main`, `master` or equals the name) and the `↑`/`↓` badges when the active space is ahead of or behind its upstream.
- A linked worktree of a repo that also has a main space appears indented under it with a branch icon.
- An agent that becomes blocked shows a red dot and `needs you` in Agents and an 8px red dot on its space row; a working agent shows the pulsing dot and a growing `Nm` timer.
- Sorting Agents by Priority shows the sections Needs you, Done, Working, Idle in that order.
- Shift-click selects a range of spaces; Esc clears it; dragging a space (sort Manual) onto a group header joins it and a 2px accent line follows the pointer.
- With `awsome-menu` installed, right-click on a space opens its menu; choosing Group > New group creates a group whose name field is focused.
- Setting `settings.pull_request_status` to `false` in `mod.json` stops `gh` calls (no PR badge appears).
