> 原始审计记录（英文，haiku 子代理 2026-11-28 生成，Opus 抽查）。汇总、优先级和已核实 / 不采纳的结论见 `docs/BASELINE.md`。

# Audit: mods/awsome-filetree against MOD-STANDARDS and the repo rules

Date: 2026-11-28. Read-only. Only this file was written. No mod, doc, or Herdr file was changed.
Not run: `herdr-app check`, `herdr-app status`, `herdr-app shot`, `scripts/ui-check.py`, `scripts/ui-open-check.py`. Nothing was measured live. Every finding below comes from reading the code, the official `files` mod (`herdr-app/defaults/mods/files/main.js`), and the API files (`~/.config/herdr-app/herdr.d.ts`, `gpui-kit.d.ts`).

Paths: the mod is `mods/awsome-filetree`. Bare file names such as `data.js` mean that folder. Line numbers refer to those files.

## 1. Metrics

JS files, excluding `gpui-kit.d.ts`: 16. Total lines: 2331.

| Rank | File | Lines |
|---|---|---|
| 1 | main.js | 1144 |
| 2 | menu.js (shared copy) | 165 |
| 3 | fileops.js | 141 |
| 4 | data.js | 132 |
| 5 | editcommit.js | 125 |

Others: file-icons.js 81 (shared), confirm.js 70 (shared), editundo.js 69, util.js 92, listing.js 66, settings.js 62 (shared), entries.js 46, gitread.js 45, trash.js 40 (shared), git-status.js 30 (shared), editrow.js 23.

Counts (real call sites; RegExp `.exec(` calls excluded):

- `cx.timer.every(`: 2 (main.js:256, 257)
- `cx.timer.after(`: 4 (main.js:181, 540, 706; file-icons.js:39)
- `setShared(`: 10 call sites (editcommit.js:84, 116; editundo.js:59; main.js:40, 69, 70, 72, 537, 575, 1014)
- `exec(`: 18 call sites (data.js:63; editcommit.js:15, 105; editundo.js:10; listing.js:18, 29, 38, 48, 55; main.js:151, 152, 153, 158, 159, 160, 477, 555, 770). Five more `.exec(` hits are RegExp calls (file-icons.js:58, gitread.js:40, settings.js:13, settings.js:21, util.js:77) and are not counted.
- `watchFolder(`: 2 (data.js:106; file-icons.js:37)
- `nextCommand(`: 1 (main.js:236)

## 2. Rule table (all 108 MOD-STANDARDS rules)

Verdict key: PASS, FAIL, N/A (rule does not apply), manual (needs a running app or a judgment; not decided here).

| ID | Verdict | file:line | One sentence |
|---|---|---|---|
| R1.1 | PASS | main.js:199, main.js:1144 | `class FileTree extends View` is exported as the default at 1144; the literal grep in the check prints nothing, but the meaning matches. |
| R1.2 | FAIL | listing.js:17-18; file-icons.js:9 | Module-scope mutable state: `let shRuns` caches the `sh` probe, and `let table` caches the icon table. |
| R1.3 | PASS | (all files) | No `globalThis` anywhere. |
| R1.4 | PASS | (all files) | No top-level `await`; every await is inside a function or spawn (e.g. data.js:54, 66, 73, 106). |
| R1.5 | PASS | main.js:206-258 | Per-copy state lives on `this`; the module caches in R1.2 are not per-copy state. |
| R1.6 | PASS | main.js:211, 216, 236, 1029 | No `cx` is stored for later; `cx.focus_handle()` results are stored, and event `cx` values go straight into spawns (editcommit.js:24-26). |
| R1.7 | manual | editcommit.js:24-25 | A copy's `cx.notify()` is used by that copy's own events; no cross-copy `cx` found. |
| R1.8 | N/A | (none) | No `close(cx)` on FileTree (optional); its absence matters for R4.3 and R4.6. |
| R1.9 | N/A | (none) | No `close()`, so no cleanup-time budget applies. |
| R1.10 | manual | main.js:206 | The copy and its timers keep running while hidden (see R3.5 and section 3). |
| R1.11 | manual | (none) | Not observable without a running app. |
| R1.12 | N/A | (none) | Own mod, trusted by definition. |
| R1.13 | FAIL | main.js:206-258 | No `checking()` guard: `init` starts timers (256-257), config reads (237-255) and the watch (data.js:103) during `herdr-app check`; official mods do not use it either, so severity is low. |
| R2.1 | manual | main.js:1020 | Redraw on live data is the framework's job; the mod does not poll it (see R2.2). |
| R2.2 | PASS | main.js:256-257 | The two timers read Git, files and sizes; none reads `spaces()`, `agents()`, `terminals()` or `focused()`. |
| R2.3 | PASS | main.js:254, 368, 396, 481, 511, 559; data.js:35, 48, 94 | Every spawn that does work ends with `cx.notify()`; data.js:92 returns before its notify for a stale `ctx`, which is harmless. |
| R2.4 | PASS | main.js:24, 138, 506, 1049 | `spaces()`, `panes()`, `focused()`, `layout()`, `theme()`, `settings()` are read as functions. |
| R2.5 | PASS | main.js:1020-1138 | `render` has no `exec` call; `exec` is reached only through spawns started from render (section 4), so it is deferred. |
| R2.6 | N/A | main.js:172-173 | The mod does not list agents for navigation; `agents()` only feeds `sendToAgent`. |
| R2.7 | PASS | main.js:1084 | `on_size_change` is on the root `v_flex().id(NAME)`. |
| R2.8 | manual | main.js:1082-1125 | The virtual list sits in a `flex_1` chain; needs `herdr-app check` and a screenshot (not run). |
| R2.9 | FAIL | main.js:1110, 1115 (width: main.js:1084) | `local_position.y` is compared with `rows * ROW + 4` with no division by `settings().zoom`; gpui-kit.d.ts:21385-21386 says event positions and `on_size_change` sizes are window px. herdr.d.ts:491 says `on_size_change` is logical px, so the two API files disagree; the check fails only at zoom other than 1. |
| R2.10 | N/A | main.js:218, 1125 | No `offset()`, `content_size()` or `viewport_size()` reads. |
| R2.11 | N/A | (none) | No `setWindowTitle`. |
| R3.1 | PASS | (all files) | No `setTimeout` or `setInterval`. |
| R3.2 | FAIL | main.js:256; data.js:16-19; main.js:257, 463-465 | The 10 s timer re-reads Git on every tick, changed or not (`refresh` calls `refreshGit` before its dirs check, data.js:19); the 1 s tick runs even when the size column is off. |
| R3.3 | PASS | main.js:256-257 | No timer below 30 ms and no timer-driven animation. |
| R3.4 | PASS | (grep) | No timer callback only calls `cx.notify()`; the 1 s tick notifies only after a real `du` (main.js:481). |
| R3.5 | FAIL | main.js:256, 257; file-icons.js:39 | None of the repeating timers or loops checks `window()?.visible` or `window()?.active`; the official files mod gates its work with `window()?.active !== false` (files/main.js:94, 99). |
| R3.6 | PASS | main.js:37, 150, 157, 634, 752, 844, 1060, 1061; listing.js:12; editcommit.js:8; editundo.js:7 | Every `window()` read uses `?.`. |
| R3.7 | PASS | main.js:181, 540, 706; file-icons.js:39 | Delayed one-shots use `cx.timer.after`. |
| R3.8 | N/A | (none) | The mod reads neither `visible` nor `active`; the gap is recorded under R3.5. |
| R4.1 | PASS | data.js:100 | `watch()` returns for remote roots (`this.on`); both `watchFolder` calls are local. |
| R4.2 | PASS | data.js:104-109; file-icons.js:35-42 | Both loops call `watchFolder` again after each result. |
| R4.3 | FAIL | data.js:99-112; main.js:333; file-icons.js:33-43 | There is no `.cancel()` anywhere; `reset()` sets `watched = null` (main.js:333) and starts a new root watch while the old loop stays pending until its next event (data.js:105-107). |
| R4.4 | manual | data.js:99-112 | Each copy holds one root watch and one icons watch; each navigation adds a root watch while the old one stays pending (R4.3), so the count grows; not measured. |
| R4.5 | FAIL | data.js:110; main.js:256 | On a watch error the loop stops and no fallback refreshes the listing: the 10 s timer refreshes Git only (`refresh(cx, [])`), so a rejected watch (Linux, 4096-directory limit) leaves the listing stale. |
| R4.6 | manual | (no close) | Pending calls are cancelled by Herdr when a copy closes (per the rule text); the mod has no `close()` and does not cancel itself. |
| R4.7 | N/A | (reference) | Reference only; the 10 s Git re-poll sits next to Herdr's own coalesced refresh (see section 3). |
| R4.8 | PASS | main.js:941, 1068 (`image`); main.js:86, 899, 902 (`svg`) | File icons use `image()` (full colour); UI icons use `svg()` (tinted). |
| R4.9 | N/A | (reference) | Reference only. |
| R5.1 | PASS | main.js:179, 180, 523, 524, 584, 589, 594, 970 | Actions go through `run(name, args)`. |
| R5.2 | manual | main.js:594 | Required arguments not checked against `herdr-app commands` (not run). |
| R5.3 | manual | (none) | Not checked against `herdr-app commands`. |
| R5.4 | manual | main.js:535, 569 | Space ids come from `spaces()`; tab ids come from the viewer's shared state. |
| R5.5 | N/A | main.js:179-180 | Not a terminal menu; `pane.focus` names the agent's terminal, then `terminal.paste` acts on that just-focused pane. |
| R5.6 | PASS | main.js:236 | The `nextCommand()` loop routes `awsome-filetree.*` commands to shown copies. |
| R5.7 | N/A | mod.json | No palette entries. |
| R5.8 | N/A | mod.json | No `focusable`. |
| R5.9 | PASS | main.js:216, 1083 | `cx.focus_handle()` in `init`, `track_focus` in render. |
| R5.10 | PASS | main.js:709, 859; main.js:234, 703 | `input.focus()` is used, and blur is handled through `on("blur")`. |
| R5.11 | PASS | mod.schema.json:129 | `ctrl-z` is bound because the user asked for it (CLAUDE.md rule 5). The `ctrl-alt-*` defaults are a separate concern (section 7). |
| R5.12 | N/A | (none) | No `keys.json`; bindings are schema defaults with `x-action` (mod.schema.json:70-130). |
| R5.13 | N/A | (none) | No `keys.json` to merge. |
| R5.14 | N/A | (none) | No terminal menu. |
| R6.1 | PASS | editcommit.js:84, 116; editundo.js:59; main.js:40, 69, 70, 72, 537, 575, 1014; reads main.js:229, 574, 784, 1026, 1031, 1036, 1042, 1044 | `shared` and `setShared` are used. |
| R6.2 | N/A | (reference) | Reference only. |
| R6.3 | N/A | (reference) | Reference only. |
| R6.4 | PASS | (keys) | Keys are namespaced; who owns them is a boundary question (section 6). |
| R6.5 | PASS | (grep `../`) | No cross-mod imports. |
| R6.6 | manual | main.js:221, 261 | `localStorage("prefs")` is per mod and props. |
| R6.7 | N/A | (none) | Agent order not published. |
| R7.1 | PASS | main.js:196, 605, 612, 619, 746 | `openOverlay` is called; the copies read `props().overlay`. |
| R7.2 | PASS | main.js:989, 999, 1012 | `closeOverlay(props().overlay)`. |
| R7.3 | manual | (none) | Esc behaviour is Herdr's; not observable statically. |
| R7.4 | PASS | main.js:196, 605, 612, 619, 746 | `frame: "none"` in every overlay. |
| R7.5 | N/A | (none) | No `kind: "window"`. |
| R7.6 | PASS | main.js:882, 897, 906, 1101 (also menu.js:132) | Controls inside clickable areas stop the press. |
| R7.7 | PASS | main.js:164, 174, 241, 558, 685, 744 | `notify({...})` is used. |
| R7.8 | N/A | (none) | No notify action. |
| R7.9 | N/A | (none) | Not a floating copy. |
| R7.10 | N/A | (none) | No `link.js`, no `link_handlers`. |
| R8.1 | PASS | (grep `#hex`) | No hex colour literals. |
| R8.2 | PASS | main.js:509 and all `t.*` uses | Colours are theme names. |
| R8.3 | manual | main.js:1082, 1100 | Uses `background` and `canvas`; the naming choice is for review. |
| R8.4 | PASS | (grep `t.`) | Tokens used: foreground, muted, dim, border, blocked, hover, background, raised, input, accent, popover, selected, canvas, ansi1-6, all in the R8.4 list. `t.entry`, `t.rel`, `t.id`, `t.h`, `t.folder` (main.js:757-779) are local objects, not tokens. |
| R8.5 | manual | main.js:90 (PANEL), `text_size` calls | Sizes are px; follow-zoom behaviour is for review. |
| R8.6 | PASS | (none) | `settings().zoom` is not multiplied in. |
| R8.7 | PASS | main.js:941, 1068; editrow.js:19 | `settings().dark` is read. |
| R9.1 | PASS | main.js:221, 261 | `localStorage` is used for `prefs`. |
| R9.2 | PASS | main.js:221, 261 | Both reads and writes are in `try`, with a fallback. |
| R9.3 | PASS | main.js:239, 243, 245, 247-249, 800 | Only `readTextFile` and `writeTextFile`; no `fs/promises`. |
| R9.4 | N/A | (reference) | Reference only. |
| R9.5 | FAIL | main.js:239-240 (config.json); main.js:243-249 (mod.json `settings`); settings.js:52 | Settings come from two files: an undocumented `config.json` (not in mod.schema.json) and `mod.json` `settings`. The key `open` means two things: a string in config.json (double-click action) and an object in the schema (`open.preview`, `open.previewDelay`). |
| R10.1 | PASS | (see R2.2) | No polling of what Herdr reports. |
| R10.2 | FAIL | main.js:256; main.js:257 | See R3.2: the Git re-read runs as often as its timer, and the 1 s tick runs with the size column off. |
| R10.3 | PASS | (grep) | No timer that only redraws. |
| R10.4 | FAIL | data.js:63; listing.js:18, 29, 38, 48, 55; main.js:151, 152, 153, 158, 159, 160, 477, 555 | 14 `exec` sites set no `timeout` (default 30 s). The four with a timeout are editcommit.js:15, 105, editundo.js:10 and main.js:770. |
| R10.5 | PASS | data.js:10, 62-79 | `--no-optional-locks` and `core.fsmonitor=false` are on every Git read. |
| R10.6 | PASS | main.js:1119 | `v_virtual_list` for the rows. |
| R11.1 | PASS | (folder) | `main.js` plus modules; no `link.js`. |
| R11.2 | PASS | mod.json:3 | `"place": "none"`. |
| R11.3 | manual | (none) | Layout behaviour not observed. |
| R11.4 | manual | (none) | `herdr-app check` not run (read-only audit). |
| R11.5 | manual | (none) | `herdr-app status` not run. |
| R11.6 | manual | (none) | The mod carries file tree, Git decorations, viewer opening, trash and search; see section 6. |
| R11.7 | manual | (none) | Not assessed. |
| R11.8 | N/A | (none) | Own mod. |
| R11.9 | manual | gpui-kit.d.ts (copy in folder) | A copy of the API file sits in the mod folder; it was not edited in this audit. |
| R11.10 | N/A | (none) | Not applicable. |
| R12.1 | PASS | (grep) | No `document.`, `require(`, `setTimeout`, `setInterval`. |
| R12.2 | manual | main.js:196, 605, 612, 619, 746 | Every popup and dialog is an overlay; the mod draws its own block. |
| R12.3 | N/A | (own mod) | Own mod; it runs its own `exec` sites and reads project files, by design. |
| R12.4 | PASS | (grep) | No `process.run`. |
| R12.5 | PASS | data.js:63; main.js:477; editcommit.js:15 | `on:` is passed for remote roots. |
| R12.6 | N/A | (none) | No `setBadge`. |
| R12.7 | N/A | mod.json | No `link_handlers`. |
| R12.8 | manual | gpui-kit.d.ts:21385-21386; herdr.d.ts:491 | The API files disagree on `on_size_change` units (see R2.9). |

## 3. Timers

| # | file:line | Interval | What it does | Class | Pauses when hidden or inactive (R3.5)? |
|---|---|---|---|---|---|
| T1 | main.js:256 | 10 s | `refresh(cx, this.on ? undefined : [])`. Local: `refreshGit` on every tick, i.e. `git status` and `git diff HEAD --numstat` (data.js:19, 62-79), changed or not. Remote: re-lists every open folder over `exec` (data.js:26, 32-36). | (b) external-data gate, with no comparison before the work | No. Official equivalent: files/main.js:90 is a 500 ms gate that does work only if dirty or `pollAt` is due (main.js:101), and skips when `window()?.active === false` (main.js:94, 99). Official reads `git status` only (files/main.js:27), not `diff --numstat`. |
| T2 | main.js:257 | 1 s | `tick` → `pumpSizes` runs `du -sk` on visible folders, at most 2 in flight, only when the size column is on and the view is the tree (main.js:463-465, 468-483). | (b) external data (sizes) | No. It fires every second even when the size column is off (no-op). |
| T3 | file-icons.js:39 | 10 s (fallback in loop) | If `watchFolder(mods/awsome-icons)` rejects (folder missing), re-reads `icons.json` every 10 s, per copy (file-icons.js:33-42). | (b) fallback gate | No. |
| T4 | main.js:181 | 600 ms, once | Restores the clipboard after paste. | (e) one-shot | n/a |
| T5 | main.js:540 | `previewDelay` (250 ms), once | Waits for a possible double-click before showing the preview. | (e) one-shot | n/a |
| T6 | main.js:706 | 60 ms, once | Focuses the rename input after render. | (e) one-shot | n/a |

Watch loops (not timers): data.js:105-109 (Herdr `watchFolder`, event-driven) and file-icons.js:35-42. Neither is cancelled (R4.3).

Classes not present: (a) Herdr live data read through a timer: none. (c) clock: none. (d) animation: none.

## 4. Render-path side effects

`render(cx)` at main.js:1020. The first lines return early for ask, trash and menu copies (1021-1023). Then:

| Step | file:line | Effect | Sync or deferred |
|---|---|---|---|
| `this.sync(cx)` | main.js:1024 → 340-345 | Reads `wanted()` → `location()` (spaces, focused, panes). | Sync (reads) |
| `reset()` on root or `on` change | main.js:324-336 (via 343) | Closes preview (`code.release`), `input.set_value("")` if a query is set, `watched = null`, new `ctx`, new state. | Sync |
| `refresh(cx)` on change | data.js:16-51 (via main.js:344) | Sets `loading`, `pendDirs`, `pendAll`. | Sync state; the listing read is in a spawn (deferred) |
| `refreshGit(cx)` | data.js:84-97 (via data.js:19) | With decorations off and a previous `git.top`: `this.git = emptyGit()` and **`cx.notify()` during render**. Otherwise spawns `readGit` (exec `git`). | Sync notify (data.js:85); exec deferred |
| `watch(cx)` | data.js:99-112 (via data.js:41) | Spawns the `watchFolder` loop. | Deferred |
| Shared `op` request | main.js:1026-1030 | Sets `seenOp`; `handOff` runs in a spawn. | Sync state; work deferred |
| Shared `preview` request | main.js:1031-1035 | If the preview column exists: spawn. Otherwise `show(rel, cx, true)`: `closePreview` (sync), `this.file = rel` (sync), spawns `readTextFile`. | Mixed; file read deferred |
| Shared `open` request | main.js:1036-1040 | Spawns `openFile`. | Deferred |
| Shared `goto` request | main.js:1042-1043 → 667-669 | `enterFolder` sets follow, pinned and cursor; with a query, `clearSearch` runs `input.set_value("")` and **`cx.notify()` during render** (main.js:401-403). | Sync (notify during render) |
| Shared `view` request, and view change | main.js:1044-1048 | Sets view, `closePreview`, `clearSelection`, **`savePrefs` → `localStorage.setItem`**. | Sync |
| `theme()` and `frameLook()` | main.js:1049 | Reads `theme()`; walks `layout()`. | Sync (reads) |
| `rows()` | main.js:1050 | Builds the full row list (O(n)). | Sync |
| `scroll_to_item` | main.js:1051-1055 | Scrolls the list. | Sync |
| Virtual-list row callback | main.js:1119-1125 | Writes `this.visible` (read by `pumpSizes`), calls `row()` per visible row (`settings()`, icon lookup). | Sync (no I/O) |

No `exec`, `setShared` or `run` is called directly in the render body. Through the spawns above, render starts the listing and Git `exec` calls (data.js:30, 90) and the `watchFolder` loop (data.js:103). Herdr's own rule to note: `show(..., inRender)` already avoids notify (main.js:492-513), so the code knows notify is refused during render; `clearSearch` and data.js:85 do not follow that rule.

## 5. Module scope state (R1.2, R1.3) and kept cx (R1.6)

- listing.js:17-18: `let shRuns;` and `hasSh`, a cached `sh` probe promise. Mutable module state (R1.2 FAIL).
- file-icons.js:9: `let table = null;`, the icon table cache, shared across copies. Mutable module state (R1.2 FAIL). The file is a byte-identical copy in three mods, so a fix must be made in all copies (ui-check C5).
- Constants only, no mutable state: data.js:10 (`READ`), main.js:26-107 (`NAME`, `DEFAULTS`, `LANG`, `FIND_LIMIT`), main.js:90 (`PANEL`, read-only), fileops.js:21-87, trash.js:7-18, util.js, settings.js:8-25.
- No `globalThis` (R1.3 PASS). Note: the official files mod does use `globalThis[Symbol.for(...)]` (files/main.js:7), so the official mod itself does not meet R1.3; this is not a reason to copy it.
- Kept cx: none found. `cx.focus_handle()` results are stored (main.js:211, 216), which is fine. Event `cx` values are handed into `cx.spawn` before they are used after an await: `commitEdit` (editcommit.js:24-26), `undoLast` (editundo.js:15-17), `trashRequest` (main.js:745), `startEdit` from `handOff` and `command` (main.js:683-706, 1029, 236). Those `cx` values come from spawns, so they stay valid.

## 6. Boundary (repo section 4.0), duplication, and the repo budget and rules (8b, 8c)

### 6a. Boundary per section 4.0

| Check | Verdict | Evidence |
|---|---|---|
| Owner: files, folders, rename, new, trash, undo | PASS | fileops.js, editcommit.js, editundo.js, trash.js |
| Git: read only; never stage, commit, history | PASS | Only `status`, `diff --numstat`, `rev-parse` with READ flags (data.js:10, 62-79); no write verb found |
| Git decorations are an optional layer (`auto`/`on`/`off`) | PASS | main.js:248-250; util.js:92; file-presence check only |
| Self-sufficient: no cross-mod import; checks other mods only by file presence | PASS | main.js:247-248 (`mod.json` presence); no `../` imports |
| One owner per shared key | FAIL | main.js:537 and 575 write `awsome-viewer.slot` and `awsome-viewer.viewers`; main.js:598, 784-785 read them. Section 4.0 "mod 之间的规矩" item 2 says only the prefix mod writes its keys, and cleanup item 3 already names `awsome-viewer.viewers`. |
| Identical shared copies hold only pure code | FAIL | file-icons.js:9 (state) and 33-43 (watcher loop) are in a byte-identical copy. Section 4.0 rule 4 and cleanup item 4 say identical copies are for pure functions only. The other shared copies (menu.js, confirm.js, settings.js, git-status.js, trash.js) are pure. |
| High-frequency data not on shared state | PASS | Only requests (`op`, `preview`, `open`, `goto`, `view`) |
| Region ownership: preview column (viewer's region) | FAIL | main.js:523-524 and 598 show and hide the layout's `preview` node; main.js:594 creates viewer tabs with `tab.new`. These belong to the viewer and tabs mods. |
| Duplicate ownership: viewer's job (preview and edit) | FAIL (partial) | main.js:1088-1091 and `show()` (main.js:493-514) render a read-only preview in the tree itself. Justified as a fallback when the viewer is absent (section 4.0 test 5), but it duplicates the viewer's job. |
| Summary click runs a command of another mod | PASS | main.js:970: `run("awsome-changes.changes")` is a command, which is an allowed channel. |
| Section 4.0 test 5 ("pull it out") | PASS | Without changes: decorations off (data.js:85); without viewer: falls back to in-panel preview (main.js:568). |

### 6b. Budget (section 4.0) and 8b / 8c

| Rule | Verdict | Evidence |
|---|---|---|
| Budget 1: hidden copies still run timers; poll only compares | FAIL | main.js:256-257 run while hidden; the 10 s timer reads Git without comparing (section 3) |
| Budget 2: `setShared` only when the value changed | FAIL (minor) | main.js:575 `set()` writes even when nothing changed (openViewer, main.js:583, 593) |
| Budget 3: process starts are the main cost | FAIL | `du` per folder (main.js:477), up to 2 per second; remote 10 s re-list of every open folder (data.js:26, 32-36); 14 `exec` sites with no timeout (R10.4) |
| Budget 4: one Git read at a time, `--no-optional-locks`, event-driven | PARTIAL | One at a time: PASS (data.js:84-97). Flags: PASS (data.js:10). Event-driven: FAIL, because the 10 s timer triggers Git reads (main.js:256). |
| Budget 5: optimistic UI | PASS | Holds and optimistic rows: editcommit.js:47-50, 98-101; trash path main.js:754-765 |
| Budget 6: normalise watcher paths | PASS | util.js:28-35 (`\\?\` prefix, drive case) |
| 8b: lists and Git separate | PASS | `refreshGit` is its own track (data.js:84-97) |
| 8b: only changed files are re-read | FAIL | The 10 s timer re-reads Git with no change (main.js:256) |
| 8b: Windows lists use `sh` first | PASS | listing.js:20-26 |
| 8c: off means no Git reads | PASS | data.js:85 returns before any read |
| 8c: "installed" is a file-presence check | PASS | main.js:248; util.js:92 |
| 8c: no other mod writes decorations | PASS | No registration found |

### 6c. Duplication outside the byte-identical shared list

The shared list (`scripts/ui-check.py` SHARED) is file-icons.js, settings.js, syntax.js, menu.js, confirm.js, git-status.js, trash.js. All seven copies that exist here are byte-identical (checked with md5sum across mods). The duplicates below are outside that list, except where noted.

| Helper | Copies | Locations |
|---|---|---|
| `platformOf(tree)` (`tree.on ? "linux" : window()?.platform`) | 3 | main.js:110; editcommit.js:8; editundo.js:7 |
| `psQuote` (PowerShell single-quote quoting) | 3 (2 outside the shared list) | listing.js:13; fileops.js:34 (exported, used internally); trash.js:7 (shared with awsome-changes) |
| `powershell(script)` process builder | 2 (1 outside the shared list) | fileops.js:87; trash.js:18 |
| Serial plan runner (`run` / `runPlans`) | 3 | editundo.js:9-12; editcommit.js:12-20; main.js:770 (inline try) |
| Manual settings parse, duplicating `loadSettings` | 1 | main.js:243-249 (reads `mod.json` three times) vs settings.js:52-61 (called at main.js:253); `mod.json` is read four times in `init` |
| `grouped` (thousands separator) | 1 in this mod | main.js:93 |

Structure: main.js is 1144 lines and mixes menu building, preview, viewer opening, rendering and key handling. No rule number applies; it is a refactor item (section 7, item 10).

## 7. Top 10 refactor items

Order: user-visible performance and smoothness first, then correctness, then structure. Effort: S = under half a day, M = about a day, L = several days.

1. **Gate the local 10 s Git poll on change and on visibility.** Cause: main.js:256 → data.js:16-19 and 62-79 read `git status` plus `diff HEAD --numstat` every 10 s per copy, changed or not, including while hidden. Fix: follow official `refreshIfDue` (files/main.js:90-101): refresh only when the watcher marks the tree dirty or `pollAt` is due, skip when `window()?.visible === false`, and read `status` only (drop `diff --numstat` from the periodic path, or run it only when status changed). Rules: R3.2, R3.5, R10.2; section 4.0 budget 1 and 4. Effort M.
2. **Stop the remote 10 s full re-list.** Cause: main.js:256 passes `undefined` for remote roots, so every open folder is re-listed over `exec` each 10 s (data.js:26, 32-36). Fix: back off by measured duration, as official does (files/main.js:32-34: `max(10 s, 5 × duration)` capped at 60 s), and skip when hidden. Rules: R10.2, R3.5, R4.1; section 4.0 budget 3. Effort M.
3. **Start the 1 s tick only when the size column is on.** Cause: main.js:257 fires every second even with the size column off (main.js:463-465 returns). Fix: start or cancel the timer when `showSize` changes (main.js:1063). Rules: R3.2, R10.2. Effort S.
4. **Bound the `du` work and add timeouts.** Cause: main.js:468-483 starts `du` per visible folder (2 in flight, every second; sizes are cached per tree, not shared across copies); 14 `exec` sites have no `timeout` (R10.4). Fix: one batched `sh` pass per visible set (as listing.js does), results cached on the tree, and a timeout on every `exec`. Rules: R10.4; section 4.0 budget 3. Effort M.
5. **Make search filter a precomputed index.** Cause: main.js:375-398 lowercases and filters the whole index (up to 40,000 entries from listing.js:44-66) on every keystroke. Fix: build the lowercase list once when the index is built (data.js:126 resets it), and debounce the query. No MOD-STANDARDS rule; CLAUDE.md ("write long lists after measuring") applies. Effort S.
6. **Move render-time side effects out of render.** Cause: `cx.notify()` and `input.set_value` run during render (main.js:401-403 via 1043; data.js:85), and `savePrefs` writes `localStorage` in render (main.js:1047). Fix: do these in the request handlers (spawn or event), as `show()` already does with its `inRender` flag (main.js:492-513). Rules: R2.1, R2.3; section 4.0 budget. Effort S.
7. **Cancel watches on reset and add a `close(cx)`.** Cause: reset() (main.js:333) starts a new root watch while the old loop stays pending (data.js:105-107); the icons loop (file-icons.js:33-43) never stops. Fix: keep the watch promise, call `.cancel()` on reset and on close (as files/main.js:106, 144), and add an optional `close(cx)` (R1.8). Rules: R4.3, R4.4, R1.8, R4.6. Effort S.
8. **Give a failed watch a listing fallback.** Cause: data.js:110 sets `watched = null` and stops; the only timer refreshes Git for local roots (main.js:256 with `[]`), so Linux (4096-directory limit) and Windows watch failures leave the listing stale. Fix: on a watch error, schedule a timer-based listing refresh with backoff. Rules: R4.5. Effort S.
9. **Check for double execution across copies that show the same root (suspected, not reproduced).** Cause: every copy whose `this.root === op.root` handles the same `op` (main.js:1026-1030), so two trees on one root may each open a confirm dialog, each start the same new-file editor, or each run a trash. Fix: tag `op` with the issuing copy and handle it only there. Verify with two tree copies on one root before changing. Rules: section 4.0 "一个键只有名字前缀那个 mod 写" (single owner for requests). Effort S.
10. **Move `awsome-viewer.*` writes to the viewer.** Cause: main.js:537, 575, 598, 784-785 write and read `awsome-viewer.slot` and `awsome-viewer.viewers`, and the tree opens viewer tabs itself (main.js:594). Fix: ask the viewer through its command (`awsome-viewer.open`, via `run`), and let the viewer own its keys. Rules: R6.4; section 4.0 rule 2 and cleanup item 3. Effort M (needs a viewer change, so coordinate).

Also found, not in the top 10:

- Module state: listing.js:17-18 and file-icons.js:9 (R1.2). Effort S. The file-icons.js fix touches all three copies (ui-check C5).
- Two settings files: config.json (main.js:239-240) and `mod.json` settings (main.js:243-249), with the same `open` key meaning two things (R9.5). Effort S. The unguarded `JSON.parse(...)` at main.js:243-251 throws if `mod.json` is missing, which stops the spawn before `refreshGit` and the decorations setting (main.js:251). That is a correctness risk.
- Zoom (R2.9): event positions and `on_size_change` sizes are not divided by `settings().zoom` (main.js:1084, 1110, 1115). Fails at zoom other than 1. Effort S. Check the API docs first: herdr.d.ts:491 and gpui-kit.d.ts:21385-21386 disagree.
- `checking()` (R1.13): init starts timers and watches without the guard. Effort S, low.
- Duplicated helpers (section 6c). Effort S.
- Keys: mod.schema.json:80, 88, 96 default to `ctrl-alt-backspace`, `ctrl-alt-enter`, `ctrl-alt-home`. CLAUDE.md rule 2 says to avoid `ctrl-alt` (AltGr on Windows). Reported only: the user's memory says keys are settled, so they were not touched.
- `openViewer` writes shared state even when nothing changed (main.js:575, 583), which breaks budget 2 (minor).
- Not verified in this audit: `herdr-app check`, `herdr-app status`, the screenshot checks (R2.8, R11.4, R11.5), and the ui-check.py rules. These need a run in Herdr.
