# Herdr mod standards

This is the checklist of the official rules and best practices for writing Herdr mods, each with its source. The rules come from `defaults/AGENTS.md` and the official mods in the Herdr app repository (`D:\Repos\herdr-app`, extracted at commit `1180a5c`). Use it to check every mod in this repo, and every new mod or refactor, against the rules. When unsure, read the cited source in `D:\Repos\herdr-app` rather than guessing.

Source keys: `AGENTS.md:<line>` is `D:\Repos\herdr-app\defaults\AGENTS.md`, with a verbatim quote that is on that line or the next. `defaults/mods/<mod>/<file>:<line>` is an official mod, and "pattern" means an observed habit, not a written rule. `herdr.d.ts` and `src/mods.rs` are cited the same way.

## 1 Lifecycle and module scope

- R1.1 The view is `main.js`, whose default export is a class extending `View`; `init(props, cx)` runs once per copy and `render(cx)` runs again after a redraw. Source: AGENTS.md:1063 "default-exports a class extending `View`". Check: `grep -n "export default class .* extends View" <mod>/main.js`.
- R1.2 Module code runs once per source version and is shared by all copies, so keep instance state and host calls in `constructor`/`init`, not at module scope. Source: AGENTS.md:1067 "Module code runs once per source version and is shared by copies". Check: manual: no `exec(`, `watchFolder(`, `localStorage` or mutable state at top level outside the class.
- R1.3 Do not write side effects on `globalThis` at the module's top level. Source: AGENTS.md:947 "on `globalThis` out of the module's top level". Check: `grep -n "globalThis" <mod>/*.js`.
- R1.4 No top-level `await`; start async work with `cx.spawn` in `init`. Source: AGENTS.md:1074 "no top-level `await` (use". Check: `grep -nE "^await |^const .*= await" <mod>/*.js`.
- R1.5 Each copy gets its own instance and its own tasks. Source: AGENTS.md:1069 "Each copy gets its own instance and tasks." Check: manual: no shared mutable module variables for per-copy state.
- R1.6 Never keep a `cx` and use it later; every callback gets its own `cx`. Source: AGENTS.md:1071 "Never keep a `cx` and use it later." Check: manual: no `cx` stored on `this` or captured from an earlier callback.
- R1.7 A `cx` belongs to the copy that started the task, so `cx.notify()` redraws that copy. Source: AGENTS.md:1300 "A task's `cx` belongs to the copy that started it". Check: manual.
- R1.8 Optional `async close(cx)` on the exported `View` gets one final call when its pane, tab, slot or overlay goes, and on app quit; it is not called for a hidden copy or an inactive tab. Source: AGENTS.md:1080 "an optional `async close(cx)` on the exported `View`". Check: `grep -n "close(cx)" <mod>/main.js`.
- R1.9 Cleanup in `close()` has at most 250 ms, so start cleanup there and do not await work started earlier or begin long-lived work. Source: AGENTS.md:1085 "cleanup has at most 250 ms". Check: manual.
- R1.10 A copy starts the first time it shows and stays alive while its block is in the layout, shown or not. Source: AGENTS.md:948 "A copy starts the first time it shows". Check: manual.
- R1.11 Saving a file reloads every copy in place; the old build's tasks and timers stop. Source: AGENTS.md:944 "The old build's tasks and timers stop". Check: manual.
- R1.12 Mods are trusted code: commands and network access, including `fetch`, are unrestricted. Source: AGENTS.md:1281 "Mods are trusted code". Check: manual (before installing someone else's mod, see R12.3).
- R1.13 `init()` runs for real during `herdr-app check`; guard helpers and file writes with `checking()`. Source: AGENTS.md:1021 "use `if (checking()) return;` before starting helpers or writing files". Check: `grep -n "checking()" <mod>/*.js` (none of the official mods uses it; see Observed).

## 2 Rendering and live data

- R2.1 `render` runs again after `cx.notify()` and whenever Herdr's live data changes (spaces, agents, terminals, focus, theme, shared state). Source: AGENTS.md:1064 "whenever Herdr's live data changes (spaces, agents, terminals, focus,". Check: manual.
- R2.2 Do not poll live data; Herdr already redraws when it changes. Source: AGENTS.md:1066 "Don't poll those." Check: manual: no `cx.timer` that only reads `spaces()`, `agents()`, `terminals()` or `focused()`.
- R2.3 After async work finishes, call `cx.notify()` so the copy redraws. Source: pattern, `defaults/mods/spaces/main.js:173` and `defaults/mods/files/main.js:207`. Check: `grep -n "cx.spawn" <mod>/*.js` and confirm each spawn ends with `cx.notify()`.
- R2.4 Live data is read through functions: `spaces()`, `agents()`, `terminals()`, `panes()`, `focused()`, `layout()`, `theme()`. Source: AGENTS.md:1197 "Live data: `spaces()`". Check: `grep -noE "\b(spaces|agents|terminals|panes|focused|layout)\(\)" <mod>/*.js`.
- R2.5 Anything slow goes through `exec` or `fetch`, never through the render path. Source: AGENTS.md:1075 "Anything slow goes through `exec` or `fetch`." Check: manual: no `exec` call inside `render(`.
- R2.6 A mod that shows agents calls `setAgentOrder(...)` on render so `agent.next` and `agent.prev` use its order. Source: AGENTS.md:177 "`setAgentOrder(list.map(a => a.address))`". Check: `grep -n "setAgentOrder" <mod>/*.js` when the mod lists agents. Observed: `defaults/mods/agents/main.js:249`.
- R2.7 Read a root element's size with `.id("root").on_size_change(...)`; it reports `{width, height}` in logical pixels and does not change `props()`. Source: AGENTS.md:1077 "on the root `div()`, `h_flex()` or `v_flex()`". Check: `grep -n "on_size_change" <mod>/*.js`. Observed: `defaults/mods/tabs/main.js:148`.
- R2.8 Lists that use `v_virtual_list` or `h_virtual_list` need a definite height from their container; a `flex_1()` chain with no `h(n)` anywhere draws nothing. Source: AGENTS.md:1133 "They need a definite height from their container". Check: manual: `herdr-app check`, then look at the screenshot.
- R2.9 Event positions and `on_size_change` sizes are window pixels; divide by `settings().zoom` before mixing them with scroll-handle values. Source: AGENTS.md:1130 "Event positions and `on_size_change` sizes are window px". Check: manual.
- R2.10 Scroll positions are read as `offset()`, `content_size()` and `viewport_size()` from a `ScrollHandle` or `VirtualListScrollHandle`; they are zero before the first frame. Source: AGENTS.md:1123 "a virtual list's `VirtualListScrollHandle`". Check: `grep -n "ScrollHandle" <mod>/*.js`.
- R2.11 Put `setWindowTitle` only where the title changes, not on every render. Source: AGENTS.md:1272 "title changes, not on every render." Check: `grep -n "setWindowTitle" <mod>/*.js`.

## 3 Timers and animation

- R3.1 Use `cx.timer`; `setTimeout` and `setInterval` do not exist in mods. Source: AGENTS.md:1074 "No `setTimeout`/`setInterval` (use `cx.timer`)". Check: `grep -nE "setTimeout|setInterval" <mod>/*.js` must print nothing. Observed: 0 hits in all official mods.
- R3.2 Timers are for data (a clock, a fetch), and should run only as often as what they show changes. Source: AGENTS.md:1100 "Timers are for data (a clock, a fetch), and only as often". Check: manual: list each `cx.timer.every` and its interval; see Observed.
- R3.3 Animate natively, never with a timer: `.frames([...], ms)` for text, `svg(...).spin(ms)` for a turning icon, `.loop(prop, {...})` and `.transition(...)` for changes. Source: AGENTS.md:1092 "Animate natively, never with a timer." Check: `grep -nE "cx.timer.every\((3[0-9]|[4-9][0-9])\b" <mod>/*.js` (short intervals; see Observed for the one official exception).
- R3.4 Every redraw redraws the whole window, so a timer that only calls `cx.notify()` for animation costs battery. Source: AGENTS.md:1092 "Every redraw of a mod redraws". Check: `grep -n "cx.timer.every(.*cx.notify" <mod>/*.js`.
- R3.5 A timer keeps running while the window is hidden, so poll gently; to pause, check `window()?.visible` and stop when it is false. Source: AGENTS.md:1101 "Mod timers keep running while the window is". Check: `grep -n "window()" <mod>/*.js` in each timer callback.
- R3.6 `window()` is null during `herdr-app check`; read it with `?.`. Source: AGENTS.md:1104 "`window()` is null when there is no window". Check: `grep -n "window()\." <mod>/*.js` (must be `window()?.`).
- R3.7 Use `cx.timer.after(ms, ...)` for a one-shot action, such as focusing an input after render. Source: pattern, `defaults/mods/prompt/main.js:17` and `defaults/mods/help/main.js:30`. Check: `grep -n "timer.after" <mod>/*.js`.
- R3.8 Herdr's own window check is `window()?.visible` (AGENTS and herdr.d.ts); several official mods check `window()?.active` instead. Source: herdr.d.ts line 308 "read it as `window()?.visible`" and pattern `defaults/mods/files/main.js:94`. Check: `grep -n "window()?.active" <mod>/*.js`; decide which field the mod means, and note the difference.

## 4 Files and watching

- R4.1 `watchFolder(dir)` is local only; for a remote space's folder, poll on a timer instead. Source: AGENTS.md:1256 "(here only; poll a remote space's folder)". Check: `grep -n "watchFolder" <mod>/*.js` and check each one is a local folder.
- R4.2 `watchFolder` resolves with the changed paths the next time anything under `dir` changes; it is one-shot, so await it again in a loop. Source: AGENTS.md:1267 "for (;;) { await watchFolder(dir); this.reload(); cx.notify(); }". Check: manual: the loop re-calls `watchFolder` after each result. Observed: `defaults/mods/files/main.js:109-113`, `defaults/mods/spaces/main.js:283-296`.
- R4.3 Keep the promise and call `.cancel()` when the folder is no longer shown; cancellation resolves with `[]`. Source: AGENTS.md:1263 "The returned promise also has `cancel()`". Check: `grep -n "cancel()" <mod>/*.js`. Observed: `defaults/mods/files/main.js:106`.
- R4.4 At most 64 folders can have pending watches at once, and idle watches can be reclaimed, so reload when starting a watch. Source: AGENTS.md:1261 "At most 64 folders can have pending watches at once". Check: manual.
- R4.5 On Linux, Git-ignored directories are skipped, and a tree with more than 4096 non-ignored directories rejects the watch; use a timer fallback. Source: AGENTS.md:1258 "trees above 4096 non-ignored directories reject the watch; use a timer fallback." Check: manual on Linux.
- R4.6 Closing a copy cancels its pending calls. Source: AGENTS.md:1266 "Closing a mod copy cancels its pending calls." Check: manual.
- R4.7 Herdr's own Files and Changes coalesce watch events and poll while the window is focused, starting at 10 seconds. Source: AGENTS.md:1268 "coalesce watch events and poll while the window is focused." Check: reference only; a mod that re-polls should not duplicate this.
- R4.8 Images and SVGs are referenced from `~/.config/herdr-app`: `image("mods/<name>/logo.svg")` gives full color, and `svg("mods/<name>/icon.svg")` is tinted with the text color. Source: AGENTS.md:956 "tinted with the text color". Check: `grep -nE "image\(|svg\(" <mod>/*.js`.
- R4.9 Saving an asset under `mods/` updates every mod that shows it. Source: AGENTS.md:956 "Saving an asset under `mods/` updates every". Check: reference only.

## 5 Commands, keys and focus

- R5.1 Change anything through commands: `run(name, args)`; keys, menus and mods use the same list. Source: AGENTS.md:590 "The one way to change anything". Check: `grep -n "run(" <mod>/*.js`.
- R5.2 Pass every required argument; a command never shows a dialog to ask for one. Source: AGENTS.md:732 "**You never get a dialog**". Check: manual: each `run(...)` call has its required arguments (see `herdr-app commands`).
- R5.3 Unknown argument names are errors; they never fall back to the current target. Source: AGENTS.md:592 "Unknown argument names are errors and list". Check: manual.
- R5.4 Target IDs (`id`, `pane`, `space`, `terminal`) must be strings. Source: AGENTS.md:595 "Target IDs (`id`, `pane`, `space`, `terminal`) must be strings." Check: manual.
- R5.5 In a terminal menu, act on `target.terminal` or `target.pane`, never the focused terminal. Source: AGENTS.md:310 "`target.terminal` or `target.pane` in actions". Check: `grep -n "target" <mod>/*.js`.
- R5.6 A command for this mod (`<mod>.<command>`) reaches shown copies only, through `nextCommand()`. Source: AGENTS.md:953 "`<mod>.<command>` reaches shown copies only." Check: `grep -n "nextCommand" <mod>/*.js`. Observed: `defaults/mods/win98/taskbar.js:91`.
- R5.7 A palette entry for a mod command needs a shown copy listening with `nextCommand()`. Source: AGENTS.md:934 "A mod command needs a shown copy listening". Check: `grep -n "palette" <mod>/mod.json`. Observed: none of the official mods adds palette entries.
- R5.8 `"focusable": true` in `mod.json` lets `pane.go` give a shown copy the keyboard; the copy then gets `"focus"` from `nextCommand()`. Source: AGENTS.md:925 "lets `pane.go` give a shown copy the keyboard." Check: `grep -n "focusable" <mod>/mod.json`. Observed: none of the official mods uses it.
- R5.9 Keyboard focus: create `this.h = cx.focus_handle()` in `init`, attach `.track_focus(this.h).on_key_down(...)`, then `this.h.focus()`. Source: AGENTS.md:1116 "Keyboard: `this.h = cx.focus_handle()`". Check: `grep -n "focus_handle\|track_focus" <mod>/*.js`. Observed: `defaults/mods/changes/main.js:302`.
- R5.10 A text field takes the keyboard with `focus()` and gives it back with `blur()`; Herdr then hands the keyboard back to the dialog or pane. Source: AGENTS.md:1162 "Text states (`InputState`, `TextareaState`, `EditorState`) take the". Check: `grep -n "\.focus()\|\.blur()" <mod>/*.js`. Observed: `defaults/mods/prompt/main.js:14-15`.
- R5.11 Plain ctrl+letters go to the program unless bound; do not bind them without the person asking. Source: AGENTS.md:566 "Plain ctrl+letters go to the program unless bound." Check: `grep -nE "\"ctrl-[a-z]\"" <mod>/keys.json`.
- R5.12 A mod's key bindings live in `keys.json` under the `mod:<name>` section; the more specific section wins. Source: AGENTS.md:550 "Sections: `global`, `layout:<name>`". Check: `grep -n "mod:" <mod>/keys.json`.
- R5.13 When adding a mod that brings its own `keys.json`, merge it into the person's file and ask before replacing a key they already use. Source: AGENTS.md:503 "ask before replacing a key they already use." Check: manual.
- R5.14 A terminal menu replaces the whole menu; it does not merge items. Source: AGENTS.md:304 "A personal terminal menu replaces the whole menu". Check: manual.

## 6 Shared state and talking between mods

- R6.1 `shared(key)` reads and `setShared(key, value)` writes state that every mod sees; setting it redraws all mods. Source: AGENTS.md:1277 "`shared(key)` / `setShared(key, value)` (every mod". Source: src/mods.rs:488 "Sets a value every mod can read (persisted in shared.json); mods re-render." Check: `grep -n "setShared\|shared(" <mod>/*.js`.
- R6.2 Shared state is saved atomically in the background, and the latest change wins. Source: AGENTS.md:93 "Shared state is saved atomically in the background, with the latest change winning." Check: reference only.
- R6.3 If `shared.json` is invalid, Herdr keeps it as `shared.json.corrupt-<time>` and starts empty. Source: AGENTS.md:95 "`shared.json.corrupt-<time>` before starting empty." Check: reference only.
- R6.4 Shared keys are namespaced by mod or feature (`space.colors`, `win98.run`, `workspace.panels`, `sidebar.width`). Source: pattern, `defaults/mods/spaces/main.js:468`, `defaults/mods/win98/dialog.js:60`, `defaults/mods/tabs/main.js:132`. Check: `grep -noE "(shared|setShared)\(\"[^\"]+\"" <mod>/*.js`.
- R6.5 A mod cannot read or change another mod's code at run time. Source: AGENTS.md:40 "read or change other mods' code at run time". Check: `grep -nE "from \"\.\./|from \"\.\./\.\./" <mod>/*.js` (cross-mod imports are not allowed).
- R6.6 `localStorage` is shared by a mod's views that have the same props, and by its link handler (with null props). Source: AGENTS.md:1069 "Views with the same mod" Check: manual.
- R6.7 Agent navigation order is published through `setAgentOrder`, which Herdr keeps until the next call or restart. Source: AGENTS.md:179 "keeps the last published order until the next call or app restart". Check: see R2.6.

## 7 Overlays, popups and dialogs

- R7.1 `openOverlay({ mod, props, kind, width, height, at, frame })` returns an id, and the new copy reads it from `props().overlay`. Source: AGENTS.md:1223 "openOverlay({ mod, props, kind:". Check: `grep -n "openOverlay" <mod>/*.js`.
- R7.2 An overlay closes itself with `closeOverlay(props().overlay)` or `closeOverlay(id)`. Source: AGENTS.md:1224 "closes itself with". Check: `grep -n "closeOverlay" <mod>/*.js`. Observed: `defaults/mods/menu/main.js:115`, `defaults/mods/confirm/main.js:31`.
- R7.3 Esc closes the top dialog or popup without the mod doing anything. Source: AGENTS.md:1225 "Esc closes the top dialog or popup." Check: manual.
- R7.4 `frame: "none"` drops Herdr's border, corners and shadow, so the mod draws its own. Source: AGENTS.md:1226 "drops Herdr's border, corners and shadow". Check: `grep -n "frame" <mod>/*.js`.
- R7.5 A window (`kind: "window"`) stays open until closed, sits over the layout and under dialogs; a press the mod does not stop drags it. Source: AGENTS.md:1229 "stay open until closed". Check: manual.
- R7.6 A mod's own control inside a draggable area stops the press so it does not drag. Source: AGENTS.md:270 "A mod's own control inside opts out by stopping the press". Check: `grep -n "stop_propagation" <mod>/*.js`. Observed: `defaults/mods/toast/main.js:45`.
- R7.7 Post a notification with `notify({ title, body, level, icon, timeout })`; the layout's toast mod draws it. Source: AGENTS.md:1227 "`notify({ title, body, level, icon, timeout })` posts a notification". Check: `grep -n "notify(" <mod>/*.js`.
- R7.8 A `notify` action runs the command when the toast is clicked, with `action: { name, args }`. Source: AGENTS.md:1276 "`notify({ ..., action: { name, args } })`: the toast runs the command when clicked." Check: manual.
- R7.9 `placement()` tells a floating copy where it sits; it is null unless the copy floats. Source: AGENTS.md:1221 "`placement()` (null unless this copy floats)." Check: `grep -n "placement()" <mod>/*.js`.
- R7.10 A link handler exports `handleLink(click)` from `link.js`, returns `"handled"` or `"pass"`, and has 30 seconds to answer. Source: AGENTS.md:1003 "to try the next matching mod."; AGENTS.md:1005 "A handler has 30 seconds to". Check: `test -f <mod>/link.js && grep -n "handleLink" <mod>/link.js`. None of the official mods has a `link.js`.

## 8 Theme and look

- R8.1 Use `theme()` colors so the mod follows the user's theme; do not write hex colors. Source: AGENTS.md:1091 "Use `theme()` colors so the mod follows the user's theme." Check: `grep -nE "#[0-9a-fA-F]{3,8}\b" <mod>/*.js` (should be empty or only theme-independent values).
- R8.2 Colors are theme names (`border`, `accent`, `surface`, ...) or `#rrggbb[aa]`. Source: AGENTS.md:302 "Colors are theme names (`border`, `accent`, `surface`, ...)". Check: manual.
- R8.3 In a layout that should work in light and dark, name theme colors such as `chrome` and `canvas` rather than hex. Source: AGENTS.md:350 "name theme colors (`chrome`, `canvas`) rather than". Check: manual.
- R8.4 The `theme()` names are: `background`, `canvas`, `chrome`, `surface`, `popover`, `raised`, `hover`, `selected`, `border`, `input`, `foreground`, `muted`, `dim`, `accent`, `solid`, `working`, `blocked`, `done`, `idle`, `unknown`, `ansi0..15`. Source: AGENTS.md:1203 "`theme()` (every color by". Check: `grep -noE "t\.[a-z_0-9]+" <mod>/*.js` and compare with the list (herdr.d.ts is the truth).
- R8.5 A mod's text sizes are its own, in px, and follow zoom. Source: AGENTS.md:367 "their text sizes are their own". Check: manual.
- R8.6 Write sizes as designed at zoom 1; `settings().zoom` scales the whole app. Source: AGENTS.md:757 "Write sizes as designed at zoom 1." Check: manual.
- R8.7 Read the current appearance from `settings().dark`. Source: AGENTS.md:1209 "`settings()` (with `dark`: the". Check: `grep -n "settings()" <mod>/*.js`.

## 9 Settings and storage

- R9.1 `localStorage` is a built-in: it is per mod and props, and survives restarts for that viewer. Source: AGENTS.md:1282 "`localStorage` (shared by mod and props)". Check: `grep -n "localStorage" <mod>/*.js`. Observed: `defaults/mods/agents/main.js:89`.
- R9.2 Wrap JSON reads from `localStorage` in `try`, with a fallback value. Source: pattern, `defaults/mods/agents/main.js:89-91` and `defaults/mods/tabs/main.js:34`. Check: `grep -n "localStorage.getItem" <mod>/*.js` and confirm each is in a `try`.
- R9.3 The mod can read files in the home folder and write only under `~/.config/herdr-app`, with `fs/promises`. Source: AGENTS.md:1283 "(read in home, write under `~/.config/herdr-app`)". Check: `grep -n "fs/promises\|writeTextFile" <mod>/*.js`.
- R9.4 Mod state lives under `~/.config/herdr-app` (`shared.json`, `data/`) and is written by Herdr. Source: AGENTS.md:91 "`shared.json`, `data/`, `seen.json`". Check: reference only.
- R9.5 The person's settings are read with `settings()`; per-user look overrides belong to `settings.json`, not to the mod. Source: AGENTS.md:750 "What's about the user, never a look". Check: manual.

## 10 Performance

- R10.1 Do not poll what Herdr already reports; redraw on live data (R2.2). Source: AGENTS.md:1066 "Don't poll those." Check: see R2.2.
- R10.2 Keep each timer's interval as long as the data allows. Source: AGENTS.md:1101 "as what they show changes". Check: see Observed for the intervals used by official mods.
- R10.3 A `cx.timer.every` callback that only redraws is a cost (R3.4). Source: AGENTS.md:1092 "Every redraw of a mod redraws". Check: see R3.4.
- R10.4 Use `exec` with `cwd` and the `timeout`; the default is 30,000 ms and the cap is 600,000 ms. Source: AGENTS.md:1241 "`timeout` is milliseconds, defaults to 30,000 and is capped at 600,000". Check: `grep -n "exec(" <mod>/*.js`.
- R10.5 Run `git` with `--no-optional-locks` and `core.fsmonitor=false` in read-only status scans. Source: pattern, `defaults/mods/files/main.js:27` and `defaults/mods/changes/main.js:26`. Check: `grep -n "\"status\"" <mod>/*.js`.
- R10.6 Use a `ScrollHandle` or a virtual list for long lists instead of rendering every row. Source: AGENTS.md:1118 "`ScrollHandle` from `gpui-base` scrolls a plain". Check: manual; measure with `herdr-app check` (an official mod uses `v_virtual_list`: `defaults/mods/changes/main.js`).

## 11 Structure and size of a mod

- R11.1 A mod folder holds `main.js` (the view), optionally `link.js`, `mod.json`, and more modules and icons referenced as `./ui.js` or `mods/<name>/...`. Source: AGENTS.md:919 "the mod's view, if it has one". Check: `ls <mod>`.
- R11.2 `mod.json` `place` is `"right"`, `"left"`, `"top"`, `"bottom"` or `"none"`; a mod shipped as a piece of another layout uses `"none"`. Source: AGENTS.md:921 "where it first appears:". Check: `grep -n "\"place\"" <mod>/mod.json`.
- R11.3 A mod with `place` other than `"none"` is docked once into the shown layout when Herdr first sees its folder. Source: AGENTS.md:940 "The first time Herdr sees a folder, it docks one copy per `mod.json`". Check: manual, see `layouts/` after a new mod appears.
- R11.4 Run `herdr-app check <folder>` after every change; never call a mod done without a passing check. Source: AGENTS.md:1018 "Run it after every change." and AGENTS.md:61 "Never call a mod done without a passing check". Check: `herdr-app check <mod folder>`.
- R11.5 Check `herdr-app status`; its `errors` list shows broken mods and files. Source: AGENTS.md:945 "A broken save keeps the old version running and shows in". Check: `herdr-app status`, then read `errors`.
- R11.6 One mod per idea. Source: AGENTS.md:1302 "One mod per idea." Check: manual.
- R11.7 Do not touch other mods unless the request needs it. Source: AGENTS.md:1303 "Don't touch other mods unless the request". Check: manual.
- R11.8 Shipped mods are read-only; to change one, clone it first with `mod.clone`. Source: AGENTS.md:200 "**Herdr's own layouts and mods are read-only.**" and AGENTS.md:972 "duplicate with `mod.clone` before editing". Check: a shipped mod name must not be edited in place.
- R11.9 Do not edit `AGENTS.md` or the `.d.ts` files; the app rewrites them. Source: AGENTS.md:1302 "Don't edit `AGENTS.md` or the `.d.ts` files". Check: manual.
- R11.10 Example mods and their shapes are in `defaults/mods/`; the look and the API are in `gpui-kit.d.ts` and `herdr.d.ts`. Source: AGENTS.md:958 "The defaults are mods too, read them as examples". Check: manual.

## 12 Anything else the guide insists on

- R12.1 Mods cannot use HTML, CSS, a web view, Node APIs or `setTimeout`. Source: AGENTS.md:39 "You can't: use HTML, CSS, a web view, Node APIs or `setTimeout`". Check: `grep -nE "document\.|require\(|setTimeout|setInterval" <mod>/*.js` must print nothing; the repo lint (`scripts/lint.sh`, no-undef with the globals Herdr declares) also catches them. Note `window` is a Herdr global (`window.paint_path`, `herdr.d.ts`/`gpui-kit.d.ts`), and `process` is declared too, so neither is a violation by itself.
- R12.2 A mod draws only inside its own block, and outside it only through overlays. Source: AGENTS.md:40 "outside your block except through overlays". Check: manual.
- R12.3 Before adding someone else's mod, tell the person if it reaches the network, runs programs (`exec`, `hc`) or reads files outside its own folder. Source: AGENTS.md:491 "tell the person if a mod reaches the network". Check: `grep -nE "fetch\(|exec\(|hc\(|readTextFile|fs/promises" <mod>/*.js`.
- R12.4 Use `exec`, not `process.run`, to run programs in the user's real environment. Source: AGENTS.md:1239 "(the user's real environment; use this,". Check: `grep -n "process\.run" <mod>/*.js` (must be empty).
- R12.5 `exec` runs on another machine when `on` is the space's `machine`. Source: AGENTS.md:1239 "`on: space.machine` runs there, omitted means local". Check: `grep -n "on:" <mod>/*.js`.
- R12.6 `setBadge(text)` sets the Dock icon badge on macOS only; `null` or `""` clears it. Source: AGENTS.md:1273 "`setBadge(text)` puts `text` on the app's Dock icon (macOS; other platforms". Check: `grep -n "setBadge" <mod>/*.js`.
- R12.7 A link handler (R7.10) and a `link.js` are only used when `mod.json` declares `link_handlers`. Source: AGENTS.md:976 "In `mod.json`, declare what the mod can open:". Check: `grep -n "link_handlers" <mod>/mod.json`.
- R12.8 Mods are shipped with `herdr.d.ts`, `gpui-kit.d.ts`; they are the truth for the API. Source: AGENTS.md:49 "so **the type files here are the truth**". Check: manual.

## Observed in the official mods

Official mods: 21 folders under `defaults/mods/` (`agents`, `changes`, `confirm`, `files`, `help`, `machine-add`, `menu`, `new-menu`, `pane`, `peek`, `picker`, `prompt`, `spaces`, `tabs`, `terminals-bar`, `terminals-pane`, `toast`, `win98`, `workspace-chrome`, `workspace-status`, `worktree`). Every one has a `main.js` and a `mod.json`, and the mods that draw icons ship their own `.svg` files. Only `win98` splits its code into more modules (`kit.js`, `menu.js`, `mines.js`, `sol.js`, `taskbar.js`, `window.js`, `desktop.js`, `dialog.js`, `clippy.js`; 10 JS files with `main.js`). No official mod uses `link.js`, `keys.json`, `palette` or `focusable`.

`main.js` sizes (`wc -l`), in the mods the guide named: `spaces` 573, `files` 285, `changes` 331, `tabs` 157, `menu` 161, `confirm` 53, `toast` 49, `workspace-status` 31. The largest mod is `spaces` at 573 lines. Other mods: `machine-add` 368, `worktree` 402, `agents` 474, `picker` 285, `terminals-bar` 188, `help` 91, `pane` 93, `peek` 102, `prompt` 50, `new-menu` 74, `workspace-chrome` 55, `terminals-pane` 62, `win98/main.js` 37.

`cx.timer.every` in the official mods (every hit, all of them):

| Location | Interval | Purpose |
|---|---|---|
| `defaults/mods/agents/main.js:95` | 30000 ms | Calls `cx.notify()` so the "changed N min ago" labels update; no new data is read |
| `defaults/mods/changes/main.js:104` | 500 ms | `refreshIfDue` checks whether the Git status is due (watch event, poll time, or window refocused) |
| `defaults/mods/files/main.js:90` | 500 ms | `refreshIfDue`, the same gate as Changes |
| `defaults/mods/machine-add/main.js:83` | 3000 ms | Re-reads the machine list only while a machine is pending or was just added |
| `defaults/mods/spaces/main.js:106` | 15000 ms | `refreshMachines`: re-reads machine state |
| `defaults/mods/spaces/main.js:108` | 250 ms | `checkNew`: refreshes Git state only for repos whose refs may have changed (`due`) |
| `defaults/mods/win98/dialog.js:74` | 1000 ms | Clock in the date/time dialog: `cx.notify()` each second |
| `defaults/mods/win98/mines.js:64` | 1000 ms | Mines game elapsed-seconds counter (stopped by `this.timer.cancel()`) |
| `defaults/mods/win98/sol.js:42` | 1000 ms | Solitaire game clock and time-based score penalty |
| `defaults/mods/win98/sol.js:113` | 33 ms | Victory animation, one frame per tick, ends at `launched === 52`. This is the only official use of a short timer for animation, and it contradicts R3.3 |
| `defaults/mods/win98/taskbar.js:79` | 60000 ms | Clock tick, started on the next whole minute with `cx.timer.after` |

`cx.timer.after` (one-shot) is used in `help`, `machine-add`, `picker`, `prompt`, `worktree` (focus an input after render), `win98/dialog.js` (boot and welcome sequence), and `win98/taskbar.js:77` (align the clock).

Other observed habits: `window()?.active !== false` gates the Git polls (`files/main.js:94`, `changes/main.js:108`); the field `visible` is what AGENTS.md documents for timers (R3.5, R3.8). `setShared`/`shared` is used with namespaced keys (R6.4). `localStorage` reads are wrapped in `try` (R9.2). `stop_propagation()` is used on controls inside clickable rows (`toast/main.js:45`, `spaces/main.js:426`). No official mod calls `checking()` (R1.13), `setTimeout` or `setInterval` (R3.1 holds).

Counts of API use across the 21 mods (number of files that use each): `theme()` 19, `exec(` 10, `notify(` 21 (calls and the toast copy), `run(` 22, `props()` 19, `spaces()` 15, `agents()` 7, `terminals()` 6, `layout()` 8, `openOverlay` 11, `closeOverlay` 16, `cx.spawn` 10, `cx.notify` 21, `hc(` 4, `placement()` 1, `checking()` 0, `fetch(` 0.

## Rules count

Total rules: 108 (sections 1 to 12). Each rule ID is `R<section>.<n>`.
