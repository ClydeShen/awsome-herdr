# Awsome Tabs

A 42px tab bar for the active space. Tabs wrap onto extra lines instead of scrolling, each shows the program icon, a name that follows what is running, and a status cue (spinner while an agent works, dot when it is blocked or done). At the right sit Files and Git buttons that show or hide the side panel, a "more" button, and on Windows and Linux the window buttons. Tabs are renamed automatically from the folder or the agent's topic, can be dragged to reorder, and the bar remembers per space which side panel was open.

![Awsome Tabs](preview.png)

## What you see

The bar uses theme tokens: background `chrome`, a 1px `border` line along the bottom, text 12.8px.

- **Bar:** 42px tall at minimum, 10px side padding (more on macOS when the window has no title bar and the sidebar is narrower than the traffic lights), 6px top padding, 6px gaps. When tabs wrap onto more lines the bar grows: height = lines + 13px.
- **Tab:** 29px tall, rounded 7, 10px horizontal padding, 7px between parts, 1px border. Active tab: `raised` background, `border` outline, `foreground` text. Inactive tab: `chrome` background and border (invisible outline), `muted` text, `hover` background on hover. Parts left to right: 14px icon, the name (max 170px, truncated; a tooltip with the full name appears when it is longer than the limit; a zoomed tab shows ` Z` after its name), status cue, and on the active tab only a 26px close button (12px x icon).
  - Icon: the logo of the tab's agent or program (a full color image, or a monochrome SVG tinted `muted`); for a tab holding only mod panes, the pane head icon or the mod's icon.
  - Status cue: working shows a 12px spinner in `working` (`#ff9230` dark, `#c55300` light) rotating once every 900ms; blocked shows a 6px dot in `blocked` (`#ff6165` / `#e9152d`); done shows a 6px dot in `done` (`#30d158` / `#008932`); idle shows nothing.
- **New tab button:** after the last tab, 26px, plus icon (14px), `dim`, tooltip `New tab (<key>)` when `tab.new` is bound to a key, else `New tab`.
- **Toolbar** (right, 29px high, 6px gaps): buttons 26px high, 8px padding, rounded 6, 12px text, 14px icon then label, `muted`; the button whose panel is open uses `selected` background and `foreground` text. Defaults: **Files** (file icon) and **Git** (git branch icon). Then a 26px "more" button with a 16px vertical dots icon.
- **Window buttons** (only when Herdr reports window buttons): minimize, maximize or restore, close window; 26px each, 16px Windows glyphs on Windows, text glyphs `−` and `□` elsewhere.
- **Show sidebar button:** a 26px sidebar icon at the far left, drawn only when the `sidebar` node is hidden.
- **More menu** (popup, 240px wide, up to 420px high, `popover` background): lists toolbar actions that do not fit or were hidden, sorted by label, each as a 32px row with its label and a pin button (22px) on the right. When empty it says "No hidden actions".
- **Drag preview:** a 29px, 90 to 200px wide chip with an `accent` border following the pointer, and a 2px `accent` drop line at the left or right edge of the target tab or button.

## How it behaves

Statuses (per tab, from Herdr's tab status)

- working: spinner. blocked: red dot. done: green dot. idle: no cue.

Tabs

- Click a tab: `tab.select` (fires on mouse up when the press did not become a drag). Double-click: `tab.rename {id}`. Middle-click: `tab.close {id}` (setting `tabs.middle_click_close`). Close button on the active tab: `tab.close {id}`.
- Right-click a tab: opens the shipped `menu` mod as a popup (width 200) with props `{tab:"tab", target:{id, space}}`.
- Mouse wheel over the bar: a step with `delta_lines.y > 0` runs `tab.prev`, any other step `tab.next`. Touchpad swipes (`delta.y > 0` runs `tab.prev`) are accumulated (first step at 20 units, later steps at 60, at least 100ms apart).
- Drag a tab: pressing and moving 6px, after the `tabs.drag_delay` hold (default `0ms`), starts a drag. The tab dims to 35% opacity. The drop line goes to the left or right half of the tab under the pointer; releasing runs `tab.move {id, index}`. Dropping on the "+" button counts as after the last tab. Leaving the bar or pressing outside it cancels.
- "+" click: opens the `awsome-menu` popup with scope `plus` for the active space, at the size `awsome-menu` last published (default 300x480).
- Wrapping: the bar measures its tab list and asks Herdr to resize the layout node `tabs-row` if it exists, otherwise `tabs`, with `layout.resize {id, px}`.

Auto naming (setting `tabs.auto_name`, default on)

- A tab's name is set with `tab.rename` from its panes: a shell pane gives its folder name (`~` for the home folder, `/` for root); another program gives its program name; an agent gives its terminal title when that title tells a topic (not empty, not the terminal id, not a path, not `user@host`, not the program key, not just the folder), else the program name. The strongest pane in the tab wins (agent over program over shell).
- A name the person typed is kept: if the tab's name is not the last name this mod set, it is marked manual and never changed again. After a rename the mod waits 2s for Herdr to confirm before trying again. Names are cut at 80 characters with `…`.

Toolbar

- Click Files or Git: if that panel is already showing, `layout.hide {id:"panel"}`; otherwise `layout.select {stack:"panel-body", child}` then `layout.show {id:"panel"}`. Tooltips read `Show Files panel` or `Hide Files panel` (same for Git).
- Files shows only when the layout has a node `files` that is not hidden and `awsome-filetree` is installed; Git only when node `changes` exists and `awsome-changes` is installed.
- Drag a toolbar button to reorder it (a drop line shows at its left or right half). Drag it onto the "more" button (it gets `selected` background and an `accent` border) to hide it. In the more menu, the pin button, or dragging a row out of the menu and onto the toolbar, puts it back. Preferences are kept per layout in the shared key `awsome-tabs.toolbar`.
- How many buttons show: `floor((bar width / zoom - 350) / 100)`; the rest go into the more menu. Clicking "more" opens that menu under the button, right aligned to it.
- Panel memory: the mod remembers for each space whether the panel was hidden or showing Files or Git (saved in `localStorage` key `panels`), and restores it when the active space changes (waits up to 1s for the layout to catch up).
- The window buttons run `window.minimize`, `window.maximize`, `window.close`. The show sidebar button runs `layout.show {id:"sidebar"}` and, if the sidebar is narrower than 160px, `layout.resize {id:"sidebar", px: shared "sidebar.width" or 268}`.

Commands and keys

- A key action written `awsome-tabs.<command>` in `keys.json` is delivered by Herdr to this mod's `nextCommand()` as the text after the first dot. The mod handles `space-menu` (opens the `awsome-menu` popup with scope `space` for the active space, default size 300x620), `button:<id>` (runs a toolbar button) and `overflow` (opens the more menu). So the action `awsome-tabs.space-menu` runs the space menu. The setting `keys.space_menu` (action `awsome-tabs.space-menu`, section `global`) lets `awsome-config` bind a key to it; it ships empty and `config/keys.merge.json` binds nothing for it, so no key opens the space menu by default. The mod listens only in the bar copy, not in the more menu copy.
- `check-open:<scope>` opens an `awsome-menu` popup for screenshots (a verification hook, not a user feature).

## Built from

- Layout nodes the mod looks for by id: `tabs` (this mod, `window_drag: true`, `size.px` 42; or `tabs-row` if present), `sidebar` (optional), `panel` (container) and `panel-body` (a `stack`) with children `files` and `changes` (blocks of `awsome-filetree` and `awsome-changes`). The mod takes no props in the layout; `config()` merges `props()` over the built-in defaults, which are: `rememberPanels {container:"panel", stack:"panel-body"}` and two buttons `files` (label Files, icon `mods/awsome-tabs/icons/file.svg`, shown when node `files`, action `{type:"panel", container:"panel", stack:"panel-body", target:"files"}`) and `changes` (label Git, icon `mods/awsome-icons/ui/git-branch.svg`, shown when node `changes`, target `changes`). Button action types are `panel` and `command {name, args}`.
- `mod.json`: `place: "none"`, version `3.3.0`. Settings (edited through `awsome-config` when installed; read from `<appHome>/mods/awsome-tabs/mod.json`): `tabs.max_width` (integer px, min 60, default 170), `tabs.drag_delay` (duration such as `300ms`, default `0ms`), `tabs.auto_name` (default true), `tabs.middle_click_close` (default true), `menu.width` (integer px, min 120, default 240), `keys.space_menu` (key, default empty).
- Overflow menu: the same mod opened as `openOverlay({mod:"awsome-tabs", kind:"popup", ...})` with props `{mode:"overflow", toolbarScope, allButtons, buttons, rememberPanels:false}`, so one class renders both the bar and the menu.
- Shipped Herdr mods and assets: `menu` (tab context menu), `workspace-chrome` icon `sidebar.svg`. Other mods: `awsome-menu` (the "+" and space menus), `awsome-icons` (git branch icon), `awsome-filetree` and `awsome-changes` (what the Files and Git buttons show).
- Art in `mods/awsome-tabs/icons/`: changes, close, file, more-vertical, pin, plus, spinner, win-min, win-max, win-restore (monochrome SVGs, tinted with `text_color`; `changes.svg` is not used by the default buttons).
- Herdr functions: `spaces`, `panes`, `agents`, `layout`, `shared`/`setShared`, `nextCommand`, `props`, `notify`, `openOverlay`, `closeOverlay`, `window`, `settings`, `home`, `theme`, `keys`, `readTextFile`, `appHome`, `checking`.
- Commands: `tab.select`, `tab.close`, `tab.rename`, `tab.move`, `tab.prev`, `tab.next`, `layout.show`, `layout.hide`, `layout.select`, `layout.resize`, `window.minimize`, `window.maximize`, `window.close`.
- Shared keys: `awsome-tabs.names` (auto name records), `awsome-tabs.toolbar`, `awsome-tabs.action-drag` (drag in flight between the bar and the more menu, dropped after 15s of inactivity); read `awsome-menu.size`, `awsome-sidebar.groups`, `sidebar.width`, `layout`, `pane-heads`, `mod-icons`.

## Watch out

- **No programs are run.** The mod reads files outside its folder: `<appHome>/mods/awsome-filetree/mod.json` and `<appHome>/mods/awsome-changes/mod.json`, only to know whether those mods are installed.
- **Layout contract.** Without nodes `panel` and `panel-body`, panel memory does nothing; without a `files` or `changes` node the matching button is not drawn, and with no buttons the bar shows only the "more" button. A panel action on a missing container, stack or child shows an error notification titled "Awsome Tabs".
- **`awsome-filetree` and `awsome-changes` are soft.** If either mod folder is missing the Files or Git button is hidden; nothing breaks.
- **`awsome-menu` is a hard link for "+" and the space menu.** Both open `awsome-menu` popups; without that mod the "+" button shows no menu: Herdr opens the overlay with no mod loaded in it and lists `mod awsome-menu: no mod folder ~/.config/herdr-app/mods/awsome-menu` in the errors of `herdr-app status`. Tab clicks, drag, wheel, close, rename and the toolbar work without it. The tab right-click menu belongs to Herdr's own `menu` mod, not to `awsome-menu`.
- **`awsome-icons`:** the Git button's icon is `mods/awsome-icons/ui/git-branch.svg`; missing it, that button has no icon.
- **Tab bar height is a layout resize.** The `size.px` 42 in the layout is only the starting size; the mod keeps resizing the node as tabs wrap. A node named `tabs-row` takes precedence if a layout provides it.
- **Window buttons and Show sidebar button depend on the window.** Window buttons are drawn only when `window().buttons` is truthy; macOS leaves room for the traffic lights only when `titlebar` is `none`, not fullscreen and the layout defines `traffic_lights`.
- **Auto naming fights manual naming only once.** A rename the person types sticks. Names that Herdr itself cannot confirm within 2s are retried; records of closed tabs are forgotten after 10s.
- **Width limits:** `tabs.max_width` has a minimum of 60; the toolbar count formula assumes about 350px for tabs and window buttons and 100px per button.
- Controls that do nothing: `keys.space_menu` has no default key; `check-open:` is a dev hook.

## Done when

- `herdr-app check mods/awsome-tabs` loads without errors and `herdr-app status` shows none for it.
- With the layout above the top bar is 42px high and shows one tab per tab of the active space with a plus button after them; the active tab has a close button.
- Opening enough tabs to fill the width wraps the plus button onto a second line and the bar grows (the `tabs` node's px changes).
- Running an agent in a tab shows a spinner while it works and a red dot when it blocks; a finished agent shows a green dot.
- A new tab with a shell in `~/project` is auto named `project`; renaming it by hand keeps that name afterwards.
- Dragging a tab onto another shows a 2px accent line and a preview chip; releasing moves it and the order in the bar changes.
- Middle-click closes a tab; with `tabs.middle_click_close` false it does not.
- Clicking Files shows the panel on Files and highlights the button; clicking it again hides the panel; Git switches to the Git panel. Switching to another space and back restores the panel state each space had.
- Dragging Git onto the "more" button hides it from the toolbar and lists it in the more menu; pinning it there returns it.
- Hiding the sidebar shows a "Show sidebar" button at the left of the bar.
