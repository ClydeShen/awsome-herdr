> 原始审计记录（英文，haiku 子代理 2026-11-28 生成，Opus 抽查）。汇总、优先级和已核实 / 不采纳的结论见 `docs/BASELINE.md`。

# Audit: awsome-menu

Read-only audit. Paths are relative to the repo unless marked. Rules: `docs/MOD-STANDARDS.md` (R-IDs) and `docs/REQUIREMENTS.md` 4.0 (boundary), 2.6 (menu look). Official refs: `herdr-app/defaults/mods/menu/main.js`, `.../confirm/main.js`, `~/.config/herdr-app/herdr.d.ts`, `AGENTS.md`. Static audit only: `herdr-app check` and `status` were not run.

## 1. Metrics

| File | Lines |
|---|---|
| mods/awsome-menu/main.js | 387 |
| mods/awsome-menu/menu.js | 165 (byte-identical to awsome-statusline, awsome-sidebar, awsome-tabs, awsome-changes, awsome-filetree) |
| mods/awsome-menu/picker.js | 82 (unique) |
| mods/awsome-menu/confirm.js | 70 (byte-identical to 3 other mods) |
| mods/awsome-menu/settings.js | 62 (byte-identical to 5 other mods) |
| **Total (.js, excl. gpui-kit.d.ts)** | **766** |

Largest: `main.js` (387 lines; five scopes, group logic, appearance logic, close-confirm, terminal/agent discovery).

| API | Count | Where (real calls) |
|---|---|---|
| `cx.timer.every` | 0 | |
| `cx.timer.after` | 0 | |
| `setShared(` | 13 | main.js:44, 116, 187, 195, 198, 210, 223, 224, 265, 331, 344, 364, 373 |
| `exec(` | 8 | main.js:61, 69, 75, 76, 111, 383, 384, 385 |
| `watchFolder(` | 0 | |
| `nextCommand(` | 0 | |
| `openOverlay(` | 5 | main.js:141, 146, 248, 306, 308 (7 grep hits; two are comments) |
| `cx.spawn(` | 1 | main.js:105 |

## 2. Rule table

| Rule | Verdict | file:line | Note |
|---|---|---|---|
| R1.1 | PASS | main.js:92 | `export default class AwsomeMenu extends View`. |
| R1.2 | PASS | main.js:21-47, 348-378; menu.js:24-25; picker.js:16-25; confirm.js:17 | Module scope has constants and functions; `Object.assign(AwsomeMenu.prototype, ...)` at main.js:348 adds methods, no state. |
| R1.3 | PASS | (grep) | No `globalThis`. |
| R1.4 | PASS | (grep) | No top-level await. |
| R1.5 | PASS | main.js:94-103 | Per-copy state in `init`. |
| R1.6 | PASS | main.js:245, 332, 342, 359 | Callbacks use the `cx` they receive; none stored. |
| R1.7 | PASS | main.js:105 | Task started by this copy. |
| R1.8 | FAIL | main.js:126 | `close()` has the name of Herdr's cleanup hook (`async close(cx)`, herdr.d.ts:492). Herdr calls it at teardown; it re-calls `closeOverlay(props().overlay)`. Rename (item 8). |
| R1.9 | manual | main.js:126 | One synchronous call; the hook slot question is R1.8. |
| R1.10 | manual | | Popup copy per open. |
| R1.11 | manual | | |
| R1.12 | manual | main.js:61-88, 381-386 | Runs `where.exe`, `wsl.exe`, `cat`, `sh`, `git`, `explorer.exe`, `open`, `xdg-open`. Trusted code. |
| R1.13 | FAIL | main.js:105-118 | `init` spawns five processes and calls `setShared` (main.js:116) with no `checking()` guard. |
| R2.1 | manual | main.js:323-345, menu.js:128-165 | Redraw after `cx.notify()`; check on a real open. |
| R2.2 | PASS | (grep) | No timers. |
| R2.3 | PASS | main.js:117 | The spawn ends with `cx.notify()`. |
| R2.4 | PASS | main.js:50, 58, 123, 133 | `panes()`, `spaces()`, `window()`, `shared()`. |
| R2.5 | PASS | main.js:381-386 | `exec` is in handlers and `init`, not in `render`. |
| R2.6 | N/A | main.js:110 | Lists installable agent kinds for the menu, not live agents in an order. Note for manual review. |
| R2.7 | PASS | menu.js:160-161; main.js:372-373 | Root `div` uses `on_size_change` (menu.js) and the close dialog root (main.js). |
| R2.8 | N/A | | Menus are at most about 40 rows; no virtual list. |
| R2.9 | manual | menu.js:161; main.js:344, 364, 373 | Sizes reported by `on_size_change` are window px; they are compared with design px (`expected`, main.js:344) without dividing by `settings().zoom`. Check at zoom != 1. |
| R2.10 | N/A | | |
| R2.11 | PASS | (grep) | No `setWindowTitle`. |
| R3.1 | PASS | (grep) | No `setTimeout` / `setInterval`. |
| R3.2 | N/A | | No timers. |
| R3.3 | N/A | | No timers. |
| R3.4 | N/A | | No timers. |
| R3.5 | N/A | | No timers. |
| R3.6 | PASS | main.js:58, 272, 382 | `window()?.platform`. |
| R3.7 | N/A | | No `cx.timer.after`. |
| R3.8 | N/A | | |
| R4.1 | N/A | | No `watchFolder`. |
| R4.2 | N/A | | |
| R4.3 | N/A | | |
| R4.4 | N/A | | |
| R4.5 | N/A | | |
| R4.6 | N/A | | |
| R4.7 | N/A | | |
| R4.8 | PASS | menu.js:9, 151 (`mods/awsome-icons/ui/...`); main.js:23 (`icons/shell.svg`) | `icons/shell.svg` resolves to `~/.config/herdr-app/icons/shell.svg` (present), so it is a Herdr icon, not a mod path. |
| R4.9 | N/A | | |
| R5.1 | PASS | main.js:291, 297, 311, 318, 370 | Actions go through `run(...)`. |
| R5.2 | manual | main.js:291, 297, 311, 318, 370 | `tab.new {name, space, argv}`, `space.rename {id}`, `space.close {id, confirmed}`. Check arg names with `herdr-app commands`. |
| R5.3 | manual | | |
| R5.4 | manual | main.js:270, 311, 318 | `sid = s?.id` can be undefined when `space()` returns null (main.js:121-123); the target then is not a string. |
| R5.5 | N/A | | Popup, not a terminal menu. |
| R5.6 | N/A | | No `nextCommand`. |
| R5.7 | PASS | mod.json | No palette entry. |
| R5.8 | N/A | | |
| R5.9 | PASS | main.js:94-95, 334, 357, 372 | `focus_handle` in `init`, `track_focus` on each root, `.focus()` called. |
| R5.10 | N/A | | No text field. |
| R5.11 | PASS | main.js:336 | Digits 1-9 act only inside the menu; no keys are bound. |
| R5.12 | N/A | | No keys.json. |
| R5.13 | N/A | | |
| R5.14 | N/A | | |
| R6.1 | PASS | main.js:38, 99, 116, 180, 213, 216, 230, 231, 330, 350 | `shared` / `setShared` calls; see the boundary section for who writes what. |
| R6.2 | manual | | Reference. |
| R6.3 | manual | | Reference. |
| R6.4 | PASS | main.js:31, 35, 36, 216, 265, 331 | Keys are prefixed (`awsome-sidebar.*`, `awsome-menu.*`, `awsome-statusline.*`) or Herdr's `space.colors`. Ownership is a 4.0 problem (section 5), not a naming one. |
| R6.5 | PASS | main.js:16-19; picker.js:14; settings.js:6 | Imports only same-folder files and `gpui-kit` / `gpui-base` / `herdr`. |
| R6.6 | N/A | | |
| R6.7 | N/A | | |
| R7.1 | PASS | main.js:141, 146, 248, 306, 308 | `openOverlay({ mod, kind, frame, props, ... })`. |
| R7.2 | PASS | main.js:126 | `closeOverlay(props().overlay)`. |
| R7.3 | manual | menu.js:118; main.js:338 | Esc closes the popup through the mod's nav (`menuNav` escape). Herdr would close it too. |
| R7.4 | PASS | main.js:141, 146, 248; mod.json | `frame: "none"`. |
| R7.5 | N/A | | |
| R7.6 | N/A | menu.js:132; picker.js:72 | Popups are not draggable; `stop_propagation` present anyway. |
| R7.7 | PASS | main.js:245, 284, 316 | `notify({ title, body, level, timeout })`. |
| R7.8 | N/A | | |
| R7.9 | N/A | | |
| R7.10 | N/A | | |
| R8.1 | PASS | menu.js:96-97, 130 | No hex literals; `alpha()` builds `#rrggbbaa` from theme colours. |
| R8.2 | PASS | menu.js:130 | Colours come from `theme()`. |
| R8.3 | PASS | menu.js:133; confirm.js:54 | `popover`, `border`, `foreground`. |
| R8.4 | PASS | menu.js; confirm.js; picker.js | Tokens used: `popover`, `foreground`, `hover`, `selected`, `border`, `muted`, `blocked`, `accent`, `input`, `raised`, `background`, `dim`. (`t.argv`, `t.default` etc. in grep hits are object fields named `t`, not tokens.) |
| R8.5 | manual | menu.js:24 | Text 13 px (see the menu-look item, section 6). |
| R8.6 | manual | | |
| R8.7 | N/A | | |
| R9.1 | N/A | | No localStorage. |
| R9.2 | PASS | main.js:106; settings.js:55-60 | Settings read in `try` with defaults. |
| R9.3 | PASS | settings.js:56 | Reads `mods/<name>/mod.json` from `appHome()`; writes nothing to disk. |
| R9.4 | PASS | | State is in Herdr's shared state only. |
| R9.5 | manual | settings.js:7-9; main.js:26 | Settings are terminal hide/extra lists in `mod.json`. |
| R10.1 | PASS | (grep) | No polling. |
| R10.2 | N/A | | |
| R10.3 | N/A | | |
| R10.4 | FAIL | main.js:383-385 | `revealFolder` calls `exec` with no `timeout` (default 30 s). The discovery calls (main.js:61, 69, 75, 76) also pass no `cwd`; the rule asks for `cwd` and `timeout`. |
| R10.5 | N/A | main.js:111 | `rev-parse`, not a status scan. |
| R10.6 | N/A | | Short menus. |
| R11.1 | PASS | folder | `main.js`, `menu.js`, `picker.js`, `confirm.js`, `settings.js`, `mod.json`, `mod.schema.json`. |
| R11.2 | PASS | mod.json | `"place": "none"`. |
| R11.3 | N/A | | |
| R11.4 | manual | | Not run by this audit. |
| R11.5 | manual | | |
| R11.6 | manual | main.js:1-12 | One folder hosts five scopes plus two appearance popups and a confirm (see section 5). |
| R11.7 | manual | main.js:306, 308 | Opens the `worktree` mod's dialog by name (its props). |
| R11.8 | PASS | | Not a shipped mod. |
| R11.9 | PASS | folder | Ships a copy of `gpui-kit.d.ts`; not edited. |
| R11.10 | manual | | |
| R12.1 | PASS | (grep) | No `document`, `require(`, `setTimeout`. |
| R12.2 | PASS | main.js:334-377 | Popups and dialogs only. |
| R12.3 | N/A | | Own mod. Runs programs (see R1.12). |
| R12.4 | PASS | (grep) | No `process.run`. |
| R12.5 | PASS | main.js:61, 69, 75, 76, 111 | Passes `on` for remote spaces. |
| R12.6 | N/A | | |
| R12.7 | N/A | | |
| R12.8 | manual | | |

## 3. Timers

None. `cx.timer.every` and `cx.timer.after` are absent. Per-open work instead: `init` (main.js:105-118) runs `where.exe` + `wsl.exe` + `git` on Windows, or `cat` + `sh` on macOS/Linux, every time a menu opens (the cache at main.js:99-101 only fills the list early, it does not skip the spawns). Each open also makes at least two `setShared` writes (see section 4).

## 4. Render-path side effects, module scope, kept cx

- **Writes during render:** main.js:330-331 (`shared(...size)` read, then `setShared` in `render` when the size changed). Guarded, so it settles after one redraw, but it runs in the render path and makes every mod redraw.
- **Writes on every open:** main.js:116 `setShared("<NAME>.cache", ...)` is unconditional (not only when changed). Each `setShared` redraws every mod (REQUIREMENTS 4.0, budget item 2).
- **Test probes in production:** main.js:344 (`awsome-menu.rendered`, on each size report), main.js:364 (appearance), main.js:373 (close). The comment at menu.js:159 ("scripts/ui-open-check.py reads it") shows these exist for the repo's checker, not for users.
- **Module scope (R1.2/R1.3):** constants and pure helpers. The prototype assignment at main.js:348-378 runs once per source version and adds methods only.
- **Kept cx (R1.6):** none stored. `run: (cx) => ...` (main.js:245, 316) and `onOpen(id, cx)` (main.js:342) use the cx they are given.

## 5. Boundary (REQUIREMENTS 4.0) and duplication

**Is it a service mod that knows its caller's business? Yes.** Under 4.0 a service mod only shows what the caller gives it. This one builds content for scopes with sidebar and tab business:

1. **`space` scope is sidebar business.** main.js:138-225 (appearance and group logic on `awsome-sidebar.*` keys), main.js:270-320 (space's Rename, Appearance, Group, Reveal, Copy path, Close space), main.js:253-256 (`closeText` counts agents "still working" from space tabs). 4.0 itself lists this as item 2 of the cleanup list (REQUIREMENTS 4.0, "menu 的 space 分区").
2. **Writes other mods' keys (4.0 rule 3: only the prefix owner writes):**
   - `awsome-sidebar.groups`: main.js:44, 198, 210 (`GROUPS`, line 35).
   - `awsome-sidebar.rename`: main.js:187, 195 (`RENAME`, line 36).
   - `awsome-sidebar.looks`: main.js:223 (`LOOKS`, line 31).
   - `space.colors` (Herdr's spaces key): main.js:224. `awsome-sidebar/views/spaces.js` also writes it, so it has two writers in the repo.
   - `awsome-statusline.click`: main.js:265. The status bar's click channel is written by this mod; the status bar owns it (REQUIREMENTS 4.9).
3. **Reads other mods' keys:** `awsome-sidebar.hues` (main.js:180, 350). Reads are allowed by 4.0 but should go through the caller's props.
4. **Opens another mod's dialog** `worktree` with its props (main.js:306, 308). Reasonable for a service call; a menu that names a third mod is still knowing the caller's world.
5. **Discovers terminals and agents** (main.js:57-88, 105-118). That is tab / terminal business, done per open.

**Duplication (outside SHARED, `scripts/ui-check.py:20`):**
- `menu.js`: byte-identical in 6 mods (SHARED, allowed). awsome-statusline uses only `menuFrame` from its 165 lines (mods/awsome-statusline/main.js:10).
- `confirm.js` (4 mods) and `settings.js` (6 mods): byte-identical, SHARED.
- `picker.js`: unique to this mod.
- Key captions: `keyFor` (menu.js:74-80) duplicates the idea in awsome-config (`keyCaps`, main.js:43-45) and statusline `hint()`.
- Duration / size parsing: settings.js:11-23 vs awsome-config model.js:14-15.

**Look vs. the official menu and REQUIREMENTS 2.6.** The header (menu.js:1-2) says the look is "Herdr's own menu look (mods/menu: 31px rows, 12.8 text, radius 7, 14px muted icons, keys on the right)". The constants do not match it: menu.js:24 has `row: 28, text: 13, icon: 16, itemRadius: 6, gap: 8, keys: 11.5`. Official menu (`herdr-app/defaults/mods/menu/main.js`): row `h(31)`, text `12.8`, icon `size(14)`, `rounded(7)`, `gap(9)`, separator `mx(7).my(4).h(1)`. REQUIREMENTS 2.6 (`docs/REQUIREMENTS.md` 2.6): "字号 12.8、圆角 7、快捷键右对齐淡色". The header comment at menu.js:22-23 ("rows 28, SidebarMenuButton sm") contradicts the header at line 1-2. Decide which is intended (user preview needed) and make the code and the comment agree.

## 6. Top refactor items (ordered: performance, then correctness, then structure)

1. **[perf, S] Stop writing shared state on every open.** main.js:116 writes the per-machine cache unconditionally; write only when the list changed. Also stop the render-path write at main.js:330-331 (compute, then write in an event). REQUIREMENTS 4.0 budget item 2 ("setShared 只在值变了才写"); R2.1. Effort S.
2. **[perf, M] Stop spawning processes on every open.** main.js:61, 69, 75-76, 111: cache the discovered shells and agents per machine with a timestamp, refresh in the background at most once every N minutes, and show the cached list at once. REQUIREMENTS 4.0 budget item 3 (process start is the main cost). Rules R2.5, R10.4. Effort M.
3. **[perf, S] Remove the test probes from the shipped popup.** main.js:344, 364, 373 and menu.js:161: `setShared("awsome-menu.rendered", ...)` on every size report. Keep them behind `checking()` or a dev-only switch, and ask the person before removing the check tool's hook. Rules R1.13, R2.9. Effort S.
4. **[correctness, S] Give every exec a timeout and cwd.** main.js:383-385 (no timeout), main.js:61, 69, 75, 76 (no cwd). Rule R10.4. Effort S.
5. **[correctness, S] Rename `close()` to `dismiss()`.** main.js:126 and its callers (main.js:332, 343, 363, 370, 375). Name clashes with the View cleanup hook (herdr.d.ts:492). Rule R1.8. Effort S.
6. **[correctness, S] Guard init with `checking()`.** main.js:105-118. Rule R1.13.
7. **[boundary, L] Return the space scope's content from the caller.** Move main.js:138-225 and 270-320 (and `closeText` 253-256) into awsome-sidebar (and tabs / terminals for the + menu). The menu then renders the list it is given and returns the picked id. REQUIREMENTS 4.0 (服务 mod). Rules R5.1, R6.4. Effort L.
8. **[boundary, M] Stop writing others' keys.** Give awsome-sidebar a command (`sidebar.group.*` etc.) or a request key it owns; move `awsome-statusline.click` writing into the status bar's own code path (REQUIREMENTS 4.9). Rule R6.4 and 4.0 rule 2. Effort M.

(The menu look deviation, section 5, is a user decision, not a refactor item; it needs a preview before code changes.)

## Summary

- Rules: 108. PASS 43, FAIL 3, N/A 41, manual 21. FAILs: R1.8, R1.13, R10.4. (R2.9 and the look deviation are manual.)
- Timers: none. Per-open process spawns (main.js:61, 69, 75, 76, 111) and writes (main.js:116, 330-331) are the cost.
- Top 3: (1) shared-state writes on every open and in render (main.js:116, 330-331); (2) process spawns on every open (main.js:61, 69, 75-76, 111); (3) the space scope and writes to sidebar keys (main.js:138-225, 270-320).
