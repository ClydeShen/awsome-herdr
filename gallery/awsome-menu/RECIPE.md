# Awsome Menu

The popups of the Awsome workspace in one mod: the "+" new tab menu (terminals, agents, worktrees), the right-click menus of a space, several spaces, a group and an agent, the Appearance picker (color and icon grid), the Close confirmations, and the little choice menu behind a status bar item. It is never placed in a layout. Other mods open it as a frameless popup next to the pointer, and it closes on Esc or on a click outside.

![Awsome Menu](preview.png)

## What you see

Everything is drawn with the active theme tokens: `popover` background, `border` outline, `foreground` text, `muted` icons, `hover` row highlight, `blocked` for danger. The popup is transparent around a 6px margin; inside it sits one rounded-8 card (1px `border`, `popover`, medium shadow) with 5px padding.

- **Menu card:** rows are 31px tall, rounded 7, 8px horizontal padding, 9px between icon and label, text 12.8px. Icon column 14px (monochrome `muted`, or `blocked` for danger rows; agent logos may be full color images). Section titles are 24px rows (11px, medium, `muted`). Separators are 1px `border` lines inset 7px with 4px vertical margin. A right-aligned hint in 11px `dim` shows a key, a digit, "Default", "WSL", or "Not installed". A submenu arrow (14px caret) replaces the hint on rows that open a submenu; the submenu is a second card placed at the right of its row, overlapping by 4px.
- Card width: computed from the longest label (7.2px per character) and hint, clamped between 180px and 340px. Height: 12px margin + 2px border + 10px padding + rows x 31 + titles x 24 + separators x 9.
- **Disabled rows** are drawn at 50% opacity with a tooltip giving the reason.
- **Danger rows** (Close space, Close agent) are `blocked` colored and highlight with `blocked` at 20% alpha in dark themes, 10% in light.
- **"+" menu** (title rows "Terminals" and "Agents"): one row per shell, then installed agents, then a "More agents" submenu (title "Not installed"), then "New worktree…" and "Open worktree…".
- **Space menu** (right-click a space): the same list as the "+" menu, followed by Rename (with its bound key as hint), Appearance…, Group (submenu), "Reveal in File Explorer" / "Reveal in Finder" / "Open in file manager", Copy path, and a red "Close space…".
- **Several spaces:** Appearance…, Group, Copy path, red "Close N spaces…".
- **Group menu:** Rename, Appearance…, Collapse or Expand, separator, Ungroup.
- **Agent menu:** Focus, optionally "Open in its own tab", Rename pane, Pin or Unpin, optionally "Send back to `<parent>`", "Copy working directory", red "Close agent…".
- **Status bar item menu:** a title row and the item's choices, with a check icon on checked ones.
- **Appearance picker:** a 7 column grid of 31px cells (rounded 7). First row: a "Default (no color)" cell (14px hollow circle with a `border` outline) and the six hue swatches (14px filled circles: teal `#22a99a`, orange `#e3814f`, blue `#5b8def`, purple `#8b7cf6`, green `#3fae6a`, pink `#d9649a`; the current one has a 2px `foreground` ring). A separator, then four rows holding 28 icons (14px): folder, code, terminal window, globe, database, server, cloud, rocket, flask, bug, book, shield, CPU, robot, cube, package, wrench, settings, chart, lightning, star, house, briefcase, paint brush, game controller, git branch, lock, chat. The current icon cell has `selected` background. Tooltips name each cell. For a group, only the color row is shown; for spaces that belong to a group, the color row is hidden and only icons show.
- **Confirm dialog:** 420px wide, 18px padding, 8px radius. A 15px semibold title ("Close 3 spaces?" or "Close `<agent>`?"), an optional bordered list of up to 8 names in mono (then "+N more" with the rest as tooltip), an optional note in `muted`, and a bottom row: flexible gap, "Cancel" (`raised`), and the action button ("Close spaces" or "Close agent") filled with `blocked`, 32px high.

## How it behaves

Opening and closing

- Opened by other mods with `openOverlay({mod:"awsome-menu", kind:"popup", frame:"none", ...})`; the confirm dialogs are `kind:"dialog"`. `props.scope` picks the content: `plus` (default when unknown), `space`, `spaces`, `group`, `agent`, `statusline`, `looks`, `close`, `killagent`. Herdr's `mod.open {name}` takes no props, so `mod.open:awsome-menu` would only show the `plus` scope at the `mod.json` size (300x620).
- Esc closes. A click outside the card closes (the root swallows left mouse down and dismisses; the card stops propagation).
- Choosing a row first closes the popup, then runs its action.
- The mod measures its content and publishes the size per scope in the shared key `awsome-menu.size`; callers read that to size the next popup. Measured size is also written to `awsome-menu.rendered`. Without a previous measurement callers fall back to their defaults (`plus` 300x480, `space` 300x620, `spaces` 220x140, `group` 200x160, `agent` 260x300).

Keyboard

- Up/Down move the highlight over live rows (skipping titles, separators and disabled rows, wrapping). Enter runs the row. Right or Enter on a submenu row opens it and puts the highlight on its first live row; Left or Esc closes the submenu; Esc again closes the popup.
- In the "+" and space menus, digits `1` to `9` run the installed agent that carries that digit (the digit is shown as the hint).
- Picker: arrow keys move over the grid (left/right by one, up/down by 7), Enter picks, Esc closes. Confirm dialogs: Enter confirms, Esc cancels.
- Hovering a submenu row opens its submenu; hovering an enabled plain row closes the open submenu. Hover only tints the row under the pointer; it does not move the keyboard highlight.

"+" and space menus

- Terminals: the shells found on the machine of the space. A terminal row runs `tab.new` with `{name, space, argv}`; the default shell (hint "Default") runs `tab.new {space}`. While discovery runs, a disabled "Looking for shells…" row shows.
  - Windows: `PowerShell 7` (`pwsh`), `Windows PowerShell`, `Command Prompt`, `Git Bash` (`bash.exe --login -i` from a `git` path), and each WSL distro (hint "WSL", docker-desktop distros skipped). The first found is the default.
  - Linux, macOS, WSL and remote machines: each shell from `/etc/shells`, de-duplicated by name, the one equal to `$SHELL` first and marked "Default". If none is found, a single "Default terminal".
- Agents: the agents Herdr knows (`knownAgents`) that are installed, each with its logo, run as `tab.new {name, space, argv}`. Not installed agents sit in "More agents" as disabled rows with the reason "`<name>` is not installed" and hint "Not installed". While loading: "Checking installed agents…".
- "New worktree…" opens the shipped `worktree` mod as a 460x280 dialog with props `{space, folder, action:"new"}`; "Open worktree…" opens it at 560x480 with `action:"open"`. Both are disabled with the reason "Not a Git repository" (or "Checking Git…") unless `git rev-parse --is-inside-work-tree` succeeds in the space's folder.
- Space scope extras: Rename runs `space.rename`; Appearance… opens the picker next to the pointer; Group submenu lists the groups of the same machine (check icon on the current one), "New group…", and "Remove from group" when applicable, and is disabled with "The spaces are on different machines" for a mixed selection; Reveal runs the OS file manager (`explorer.exe`, `open`, `xdg-open`, or `explorer.exe` through `wslpath` under WSL) and is disabled for remote spaces or spaces without a folder; Copy path writes the folder to the clipboard and shows a 2s "Copied" toast; Close space… runs `space.close {id}`.
- Which folder: the cwd of the first pane of the space that has one, else the space folder.

Spaces, groups, looks, close

- Group, Rename, Appearance on a group, Collapse/Expand, Ungroup, and every Appearance pick do not change state here; they write a request to `awsome-sidebar.requests` (`join`, `newGroup`, `rename`, `fold`, `ungroup`, `groupColor`, `look`) which the sidebar acts on. Picking an icon that every selected space already has clears it.
- "Close N spaces…" opens the confirm dialog; its note, when any tab of the chosen spaces is working or blocked, reads "N agents are still working." ("1 agent is still working."). Confirming runs `space.close {id, confirmed:true}` for each space.
- Copy path for several spaces copies one path per line and toasts "N paths".

Agent menu

- Focus: `agent.focus {terminal}`. Open in its own tab (only for a helper that has no pane): `terminal.keep {terminal, place:"tab"}`. Rename pane: `pane.rename {pane}` (disabled with "It has no pane to rename" without a pane). Pin/Unpin: `terminal.pin {terminal, pinned}`. Send back to `<parent>` (helper with a pane): `terminal.park {terminal}`. Copy working directory: clipboard plus toast. Close agent…: `terminal.kill {terminal}` directly when idle or done; when working or blocked a confirm dialog first says "It is working. Closing stops it." or "It needs you. Closing stops it.".

Status bar item menu

- Each choice writes a request to `awsome-statusline.requests` `{kind:"click", item, choice}`.

## Built from

- Not placed in the layout. `mod.json`: `place: "none"`, `overlay: {kind:"popup", width:300, height:620, frame:"none"}`, `version` `1.0.0`. One `View` class; `scope` from `props()`.
- Settings under `mod.json` `settings` (read once per open from `<appHome>/mods/awsome-menu/mod.json`; edited through `awsome-config` when installed): `terminals.hide` (list of shell labels to hide, case insensitive, placeholder `Command Prompt`) and `terminals.extra` (list of `Label: command args` lines, split on whitespace into argv).
- Herdr functions: `spaces`, `panes`, `agents`, `terminals`, `knownAgents`, `props`, `openOverlay`, `closeOverlay`, `shared`, `setShared`, `exec`, `notify`, `run`, `window`, `settings`, `theme`, `keys`, `readTextFile`, `appHome`, `checking`.
- Commands: `tab.new`, `space.rename`, `space.close`, `agent.focus`, `terminal.keep`, `terminal.pin`, `terminal.park`, `terminal.kill`, `pane.rename`.
- Programs (all through `exec` with a 10s timeout): on the space's machine `where.exe pwsh powershell cmd bash` and `wsl.exe -l -q` (local Windows), `cat /etc/shells`, `sh -c 'printf %s "$SHELL"'` (everywhere else, including remote machines and WSL), and `git rev-parse --is-inside-work-tree`; for Reveal, always on this computer, `explorer.exe`, `open`, `xdg-open`, or `sh -c ... wslpath ... explorer.exe`.
- Shipped Herdr mods and assets: `worktree` (dialogs), the Herdr icon `icons/shell.svg` for shell rows.
- Art: no folder of its own. All icons are `mods/awsome-icons/ui/*.svg` (arrow-u-up-left, arrows-in-line-vertical, caret-down, caret-right, check, copy, crosshair-simple, dots-three, folder-open, folder-simple, git-branch, paint-brush, pencil-simple, plus, tabs, tree-structure, x, plus the 28 picker icons). Two agent menu rows use `mods/awsome-sidebar/icons/pin.svg` and `pin-off.svg`.
- Shared keys: written `awsome-menu.size`, `awsome-menu.rendered`, `awsome-menu.cache` (per machine `{terminals, agents, at}`, valid 10 minutes, refreshed when stale on open); read `awsome-sidebar.groups`, `awsome-sidebar.looks`, `awsome-sidebar.hues`. Requests are written as `{<from>: {...body, n}}` to `awsome-sidebar.requests` and `awsome-statusline.requests` with `n` strictly increasing.
- Callers that exist in this workspace: `awsome-tabs` (the "+" button, the space-menu command), `awsome-sidebar` (right-click on spaces, groups and agents), `awsome-statusline` (item choices and the "Status bar" visibility menu).

## Watch out

- **Runs programs and reads outside its folder.** See the program list above. It reads only its own `mod.json` as a file; everything else is `exec`.
- **Depends on `awsome-icons`** (`mods/awsome-icons/ui/`) for nearly all icons. Missing files draw empty icon slots.
- **Pin rows borrow two icons from `awsome-sidebar`** (`mods/awsome-sidebar/icons/pin.svg`, `pin-off.svg`). Without that mod those two rows have no icon; they still work.
- **Group and Appearance only take effect with `awsome-sidebar` installed.** They only write `awsome-sidebar.requests`. Without the sidebar nothing reads them; the menus still open. The color row of the picker is built from the shared key `awsome-sidebar.hues`, which the sidebar writes at start; without it the picker's color row holds only the "Default (no color)" cell, and the Group submenu lists no groups until the sidebar has written some.
- **If this mod is missing,** callers still run `openOverlay({mod:"awsome-menu", ...})`. Herdr opens the overlay with no mod loaded in it and lists `mod awsome-menu: no mod folder ~/.config/herdr-app/mods/awsome-menu` in the errors of `herdr-app status`; no menu appears.
- **Status bar menus only act with `awsome-statusline`** (reads `awsome-statusline.requests`).
- **Sizes are decided by the caller.** The popup opens at the size passed by whoever opens it. A first open uses the callers' defaults; a wrong size clips or leaves empty space until the menu has published its measurement. Keep `menuFrame` math (row 31, title 24, separator 9, margin 6, pad 5) in step with what is drawn.
- **Close the popup before running the action**; the actions open new overlays (worktree dialog, confirm dialog) and a still open popup would sit on top.
- **First-open discovery is async.** Shells and agents appear after `exec` and `knownAgents` return; rows named "Looking for shells…" and "Checking installed agents…" cover the gap. A cached result (10 minutes) fills them immediately.
- **Backslashes:** Windows `.exe` suffix matching uses `String.fromCharCode(92)`; do not write the backslash literally in strings that go through a shell.
- **Remote spaces:** shells come from the remote's `/etc/shells`; Reveal is disabled; the Git check for the worktree entries runs `git` on the remote.
- Digits 1-9 cover only the first nine installed agents.
- Conditional rows: Appearance only offers the color row if at least one chosen space is not in a group; Reveal and Copy path are disabled without a folder, and Reveal also for remote spaces.

## Done when

- `herdr-app check mods/awsome-menu` loads without errors.
- With `awsome-tabs` in the layout, clicking "+" shows the "+" menu with a Terminals title, at least one shell row, an Agents title, "New worktree…" and "Open worktree…".
- Inside a git folder both worktree rows are enabled; in a non-repository folder they are disabled with the tooltip "Not a Git repository".
- Down, Enter on the first shell row opens a new tab in the active space; pressing `1` runs the first installed agent.
- Right-clicking a space (with `awsome-sidebar`) shows Rename, Appearance…, Group and a red "Close space…"; with Group highlighted, the Right arrow opens the submenu to the right.
- Appearance… shows a 7 column grid with a "Default (no color)" cell, six color swatches and 28 icons; picking a color tints that space's row in the sidebar.
- Selecting two spaces and choosing "Close 2 spaces…" opens a 420px dialog listing both names; Esc cancels and Enter closes both.
- Right-clicking an agent and choosing "Close agent…" on a working agent shows "It is working. Closing stops it."; on an idle one it closes immediately.
- Esc, and a click outside the card, dismiss any popup.
