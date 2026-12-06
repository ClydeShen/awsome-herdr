# Awsome Statusline

A 32px status bar along the bottom of the work area. On the left it shows where the active space runs (this computer or a remote machine), its git branch, and how many agents exist with how many need the person. Other mods add small chips to it: the editor's cursor position, indentation, encoding, line endings and word wrap, and the git sync state. On the right sit the chips that ask to be right aligned and a "commands" hint for the command palette. Chips shrink to icons and then disappear as the window narrows, and a right-click lists every item with a checkbox so the person can hide any of them.

![Awsome Statusline](preview.png)

## What you see

One bar: full width, 32px high (set by the layout node), background `chrome`, a 1px `border` line along the top, 14px padding left and right, text 11.8px in `muted`. Left group, a flexible gap, right group.

Built-in items (left, in this order):

1. **Machine:** a 13px icon (monitor for this computer, server for a remote) and the text `This computer` or the machine name. Tooltip: `<machine or This computer> · <space folder>`.
2. **Branch:** shown only when the active space has a branch. A 13px branch icon and the branch name. With `awsome-changes` installed it is a button: hover `hover` background and `foreground` text, tooltip `<branch>, Checkout branch…`.
3. **Agents:** a 6px `dim` dot, `N agents` (`1 agent` for one), and when any agent is blocked ` · N needs you` (`1 needs you`, then `N need you`) in `blocked` (`#ff6165` dark, `#e9152d` light). Tooltip: counts such as `2 working · 1 needs you · 1 done · 3 idle` (only non-zero parts).

Items added by other mods ("chips"): 6px horizontal and 2px vertical padding, rounded 5, 6px between icon and text, a 13px icon (`foreground` when the item is marked active, otherwise `dim`) and text. Hover gives `hover` background. A tooltip is shown when the item provides one. In this workspace they are:

- from `awsome-viewer` (left, orders 30 to 80, shown while an editor is focused): Cursor position (text `line:col`, plus ` (n)` with the number of selected characters, for example `12:3` or `12:3 (40)`; tooltip `Line X of Y, Col Z · Go to line`), Indentation (an indentation icon and the text `2`, `4` or `8` for spaces, `Tab 4` for tabs; tooltip `Spaces: 2 · Change indentation`, with choices), Encoding (text `UTF-8` or `UTF-8 BOM`, no tooltip), Line endings (text `LF` or `CRLF`; tooltip `LF (Unix) · Switch to CRLF` or `CRLF (Windows) · Switch to LF`, with choices), Wrap lines (icon only, tooltip `Word wrap: On` or `Word wrap: Off`, active when wrapping), Read-only (icon only, tooltip gives the reason, only for files that cannot be edited).
- from `awsome-changes` (left, order 25, between Branch and Agents): Sync. Text is `<behind>↓ <ahead>↑` (for example `2↓ 1↑`), empty when both are 0, with ` !` appended while automatic fetch is paused after a sign-in failure. Icons: `arrows-down-up` when there is an upstream, `cloud-arrow-up` (text empty, tooltip `Publish branch`) when the branch has no upstream but a remote exists, `arrows-clockwise` (static, text empty, tooltip `Synchronizing changes…`) while a fetch, pull, push, sync or publish runs. No chip when the branch has neither upstream nor remote.

Right group: chips with `side: "right"` sorted by `order`, then the **Command hint** (`dim`, hover `foreground`): the key bound to `app.palette` in the global section followed by two spaces and `commands` (for example `Ctrl+Shift+P  commands`), or just `commands` when no key is bound. Tooltip `Open command palette`.

Spacing: between two built-in items 16px; between a built-in item and a chip 10px; between two chips 4px (they carry their own padding).

## How it behaves

Statuses

- The mod itself shows agent state only as counts. `working`, `blocked`, `done` and `idle` are counted from the Herdr agent list: blocked drives the red ` · N needs you` text; working, done and idle appear only in the tooltip. There is no per-agent dot here.

Clicks

- A chip with no `choices`: writes `{item:"<mod>.<id>", at: now}` to the shared key `awsome-statusline.click`; the mod that owns the item decides what that means (for example `awsome-changes.sync` opens its sync or publish prompt).
- A chip with `choices` (for example Indentation, Line endings): opens an `awsome-menu` popup, scope `statusline`, above the bar (its bottom edge on the bar's top edge, left edge at the pointer, menu aligned to the bottom of its frame), listing the choices under the item's tooltip as title, with a check icon on the checked one. Picking one comes back to this mod as a request in `awsome-statusline.requests` and is re-published as `{item, choice, at}` on `awsome-statusline.click`.
- Branch (only when `awsome-changes` is installed): writes `{kind:"checkout"}` into `awsome-changes.requests`; the `awsome-changes` panel view reads it while it is drawn and opens its branch picker.
- Command hint: `app.palette`.
- Machine: always a button (hover `hover` background and `foreground` text, tooltip `<machine or This computer · folder>, Connect a phone…`). It opens an `awsome-menu` popup, scope `machine`, above the bar like every statusline popup, about THIS computer even when the active space is remote: the title "Connect the Herdr phone app", then rows that share one icon column, one value column and one right caption column: one row per address (Tailscale first with a globe, then Local network with a wifi icon), the login user, and a static password row (lock icon, caption "Password"); only when the SSH server is off a separator, a static "SSH server is off" row with a red warning icon, and a row that copies the command to turn it on (caption "PowerShell (admin)" or "Terminal (sudo)"; on macOS a static "Settings > Sharing > Remote Login" row instead). Addresses and the user are in the mono font. Clicking a row copies its value; hovering it (or the keyboard cursor) changes its caption to "Copy". Static rows are muted, not clickable and skipped by the arrow keys. The lookup is one `exec` per open.
- Agents is not clickable (it only shows a tooltip).
- Right-click anywhere on the bar: opens a menu titled "Status bar" listing every item (Machine, Branch, Agents, every chip, Command hint) with a check icon on the visible ones. Choosing one toggles it. Like the other statusline popups, it opens above the bar; the list of hidden item keys is the shared key `awsome-statusline.hidden`.

Narrow window

- Available width = bar width / zoom - 28. Item widths are estimated (6.6px per character, 13px icon, 6px dot, chip padding 12px). While the total does not fit, steps are tried in this order until it fits: chips on the right, then chips on the left, each in ascending `keep` order (default 50), are turned into icon only (chips without an icon are hidden); then any remaining icon-only chips are hidden. The first time a chip with `keep` 90 or more is hidden, Machine is turned into icon only first. Built-in items are never hidden by shrinking.
- The last measured width is saved in `localStorage` (`width`) and used at the next start before the first measurement.

Updates

- Chips are re-read every render from the shared key `awsome-statusline.items` (`{"<mod name>": [item, ...]}`), so a mod updates its chips by writing its own entry. An empty list removes them.

## Built from

- Layout: one block `status` (`content.mod: "awsome-statusline"`, `size.px` 32) at the bottom of the work column, below the row holding the panels and panes. The mod needs no props and no layout options.
- `mod.json`: `place: "none"`, title `Awsome Statusline`, no settings (`mod.schema.json` says "It has no settings yet").
- Item contract for other mods (`awsome-statusline.items[<mod>]` array): `id`, `name` (shown in the Status bar menu), `order` (sort key, built-ins use 10, 20, 100), `side` (`left` default, or `right`), `keep` (shrink priority, default 50), `icon` (SVG path), `text`, `tip`, `active` (boolean), `choices` (array of `{id, label, checked}` or `"-"` for a separator). Key of a chip is `<mod>.<id>`.
- Own art in `mods/awsome-statusline/icons/`: `branch.svg`, `monitor.svg`, `server.svg` (13px, tinted by the text color).
- Shipped mods: none. Other mods used: `awsome-menu` (choice menus and the Status bar menu), `awsome-changes` and `awsome-viewer` (publish chips), `awsome-icons` (they pass its SVGs as chip icons).
- Herdr functions: `spaces`, `agents`, `theme`, `run`, `window`, `shared`, `setShared`, `openOverlay`, `settings` (zoom), `keys`, `readTextFile`, `appHome`, `checking`.
- Commands: `app.palette`.
- Shared keys: written `awsome-statusline.click`, `awsome-statusline.hidden`; read `awsome-statusline.items`, `awsome-statusline.requests`; written to `awsome-changes.requests`. Requests are ignored when older than 5s before the mod started or already handled (per sender counter `n`).
- Reads `space.machine`, `space.branch`, `space.folder` of the active space.

## Watch out

- **Each Machine menu open runs one program.** It runs `powershell.exe` on Windows and `sh` on macOS and Linux to read this computer's addresses, login user and SSH server state; no network is used. One file outside its folder is read: `<appHome>/mods/awsome-changes/mod.json`, to decide whether the Branch chip is a button.
- **Hard dependency on `awsome-menu` for menus.** Chips with `choices` and the right-click "Status bar" menu both call `openOverlay({mod:"awsome-menu", ...})`. Without that mod Herdr cannot load the overlay's mod (its load error is `no mod folder ~/.config/herdr-app/mods/awsome-menu`), so no menu appears for these two; the bar itself, plain chips and the hint still work. Because hiding items is only possible through that menu, a bar without `awsome-menu` cannot hide items.
- **Without `awsome-changes`:** no Sync chip, and the Branch chip is plain text with no click. Nothing breaks.
- **Without `awsome-viewer`:** no editor chips; the bar shows Machine, Branch, Agents and the hint.
- **Chips are only as good as their owners.** This mod draws whatever is in `awsome-statusline.items`, so an owner that stops writing leaves its last chips on screen until it overwrites them. `awsome-viewer` clears its chips when no editor is shown.
- **The Branch click and the Sync chip need the `awsome-changes` panel view to be drawn.** Both the checkout request and the Sync chip are handled in that view's render, only in its panel mode (not in its diff tabs). In the layout the panel is a hidden column with `files` as the active tab, so the view is first created when the Changes tab is first shown; until then the Branch click has no effect and there is no Sync chip. Whether Herdr keeps drawing the view after the Files tab is selected again was not verified, so a Sync chip may keep its last value then.
- **Shrinking uses estimates, not measured text.** A chip's width is `6.6px x characters`, so narrow proportional glyphs leave a little room unused and wide ones may overflow slightly.
- **First width.** Before the first size event the bar uses the saved width, or no limit if none was saved.
- **Controls that do nothing:** Machine and Agents have tooltips only; the Encoding and Read-only chips write a click that `awsome-viewer` ignores; there is no setting in `mod.json`.
- **`keyFor("app.palette")` reads the global key section.** If the person rebinds it, the hint follows; with no binding only the word `commands` shows.
- Zoom: the width used for shrinking is divided by `settings().zoom`.

## Done when

- `herdr-app check mods/awsome-statusline` loads without errors.
- With the layout above, a 32px bar at the bottom shows `This computer` (or the machine name), the branch of a git space, and `N agents`; `herdr-app shot` shows a top border line and the `commands` hint at the right.
- With one agent blocked the text reads `1 agent · 1 needs you` and the second part is red; the tooltip lists the counts.
- With `awsome-viewer` and a file open in the editor, cursor position, indentation, encoding and line ending chips appear after the branch; clicking line endings opens a menu with LF and CRLF and a check on the current one.
- With `awsome-changes`, once the Changes tab has been shown, and a branch that has an upstream, a Sync chip appears between Branch and Agents; clicking Branch opens its checkout picker.
- Right-clicking the bar opens "Status bar" with a check next to every item; unchecking Agents removes it and checking it restores it.
- Narrowing the window first turns chips into icons (Machine becomes an icon when a high-priority chip is about to go), then removes icon-only chips; widening restores them.
- Clicking the hint opens the command palette.
