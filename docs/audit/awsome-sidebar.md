> 原始审计记录（英文，haiku 子代理 2026-11-28 生成，Opus 抽查）。汇总、优先级和已核实 / 不采纳的结论见 `docs/BASELINE.md`。

# Audit: mods/awsome-sidebar

Scope: `mods/awsome-sidebar` (read-only). Standards: `docs/MOD-STANDARDS.md` (R1.1 to R12.8). Repo rules: `docs/REQUIREMENTS.md` section 4.0 (lines 301 to 385). Baseline: `herdr-app/defaults/mods/spaces/main.js` and `defaults\mods\agents\main.js`.

Method: static reading of every .js file in the mod, plus grep for each rule's check, plus comparison with the official mods. Nothing was run: `herdr-app check` and `herdr-app status` were not executed (rules R11.4 and R11.5 stay manual). No timing was measured; cost statements are read from code and are marked as estimates.

---

## 1. Metrics

.js files, excluding `gpui-kit.d.ts`: 14 files, 3438 lines in total.

| File | Lines |
|---|---|
| views/spaces.js | 1316 |
| views/agents.js | 743 |
| views/groups.js | 402 |
| git/pr-status.js | 193 |
| views/ui.js | 183 |
| menu.js | 165 |
| git/checkouts.js | 64 |
| views/lists.js | 139 |
| views/footer.js | 80 |
| settings.js | 62 |
| views/panel-toggle.js | 49 |
| main.js | 23 |
| defaults.js | 10 |
| views/find-node.js | 9 |

Five largest: spaces.js 1316, agents.js 743, groups.js 402, pr-status.js 193, ui.js 183.

Counts across the .js files (gpui-kit.d.ts excluded):

| Call | Count | Where |
|---|---|---|
| `cx.timer.every` | 3 | spaces.js:160, spaces.js:163, agents.js:184 |
| `cx.timer.after` | 0 | none |
| `setShared(` | 11 | agents.js:31, 33, 253; groups.js:40, 60, 65; spaces.js:158, 183, 411, 1154, 1236 |
| `exec(` | 8 raw hits | 3 are Herdr `exec` (checkouts.js:31, pr-status.js:108, pr-status.js:186); 5 are RegExp `.exec` |
| `watchFolder(` | 2 | spaces.js:371, 383 |
| `nextCommand(` | 1 | panel-toggle.js:11 |

Shipped layout (`config/layouts/awsome.json`): three copies of the mod. The "spaces" block with no props (lines 33-42, so `Spaces`), the "agents" block with `view: "agents"` (lines 43-58), and the footer with `view: "footer"` (lines 59-70). The `lists` and `panel-toggle` views are not used by any shipped layout (grep of `config/` finds neither).

---

## 2. Rule table

Status key: PASS, FAIL, N/A, manual. Counts follow the table.

### Section 1: lifecycle and module scope

| ID | Status | Location | Note |
|---|---|---|---|
| R1.1 | PASS | main.js:13 | `export default class AwsomeSidebar extends View`. |
| R1.2 | PASS | main.js:11; spaces.js:30-59; agents.js:50-97 | Module level holds only const tables, regexes and pure functions. `grep "^(let\|var) "` finds nothing. |
| R1.3 | PASS | grep | No `globalThis` anywhere. |
| R1.4 | PASS | grep | No top-level await. |
| R1.5 | PASS | lists.js:14-17 | Each copy creates its own Spaces and Agents. |
| R1.6 | FAIL | footer.js:17, footer.js:23 | `init(_given, cx)` captures `cx`, and the promise callback calls `cx?.notify()`. It must use its own cx. |
| R1.7 | manual | spaces.js:172, 307, 329 | Task `cx` notifies the copy that started it. Not checked at runtime. |
| R1.8 | N/A | (none) | No `close(cx)` defined. Pending watches are released by the host (R4.6). |
| R1.9 | N/A | (none) | No `close(cx)`. |
| R1.10 | manual | (none) | Lazy start not checked at runtime. |
| R1.11 | manual | (none) | Reload behaviour not checked at runtime. |
| R1.12 | manual | pr-status.js:108, 186; spaces.js:301, 754 | Mod runs git, gh and hc. See R12.3. |
| R1.13 | FAIL | spaces.js:88, 156; agents.js:184-190; footer.js:20; panel-toggle.js:10 | The only `checking()` guard is spaces.js:156. `applySettings` (spaces.js:88) starts a file read before it. Unguarded after it: agents.js:184 (timer), agents.js:186 (spawn), footer.js:20 (read), panel-toggle.js:10 (long-lived loop). |

Section 1 counts: PASS 5, FAIL 2, manual 4, N/A 2.

### Section 2: rendering and live data

| ID | Status | Location | Note |
|---|---|---|---|
| R2.1 | manual | (none) | Redraw on live data not checked at runtime. |
| R2.2 | FAIL | spaces.js:163 (timer), spaces.js:176-205 (checkNew) | The 250 ms timer reads `spaces()` (178), `panes()` (189), `machines()` via addReconnected (273) and `window()` (283). Official `spaces/main.js:108` has the same timer and reads, so this is inherited, but the rule still fails. |
| R2.3 | PASS | spaces.js:172, 307, 329, 786; agents.js:189; pr-status.js:92 | Each spawn ends with `cx.notify()` (or notifies per place). The watch loop at spaces.js:373-390 has no notify of its own; it changes only `this.watching`, which render does not read, and refreshGit notifies. |
| R2.4 | PASS | spaces.js:178, 189; agents.js:391-393; lists.js:73 | Uses `spaces()`, `panes()`, `terminals()`, `agents()`, `focused()`, `layout()`, `theme()`. |
| R2.5 | PASS | render chain spaces.js:1170 to 1260 to 602 to 462 | No exec, fetch or hc is reachable from render. Exec is only in checkouts.js:31 and pr-status.js:108, 186, all reached from timers or spawns. Render does reach other side effects: see section 4. |
| R2.6 | PASS | agents.js:359; lists.js:95 | `setAgentOrder` called in render. |
| R2.7 | PASS | spaces.js:1179; lists.js:37 | `on_size_change` on the root `v_flex`. |
| R2.8 | N/A | (none) | No `v_virtual_list` or `h_virtual_list`. |
| R2.9 | PASS | groups.js:299, 326 | Event positions are compared only with each other or with a px constant. No mixing with scroll values. |
| R2.10 | PASS | spaces.js:123, 1312 | Creates a ScrollHandle and only calls `scroll_to_item`. No offset reads. |
| R2.11 | N/A | (none) | No `setWindowTitle`. |

Section 2 counts: PASS 7, FAIL 1, manual 1, N/A 2.

### Section 3: timers and animation

| ID | Status | Location | Note |
|---|---|---|---|
| R3.1 | PASS | grep | No `setTimeout` or `setInterval`. |
| R3.2 | manual | spaces.js:163 (250 ms), spaces.js:160 (15 s), agents.js:184 (30 s) | 250 ms matches official `spaces/main.js:108`. See section 3. |
| R3.3 | PASS | grep | No timer below 40 ms. The working pulse is native `.loop("opacity", ...)` at agents.js:342. |
| R3.4 | FAIL | agents.js:184 `cx.timer.every(30000, (cx) => cx.notify())` | Timer that only redraws. Official `agents/main.js:95` is the same (labels such as "changed N min ago"); classed as clock (c) with that precedent. Also spaces.js:160 notifies every 15 s through refreshMachines (spaces.js:307) even when nothing changed. |
| R3.5 | FAIL | spaces.js:160, 163; agents.js:184 | None of the three timers checks `window()?.visible`. The only window check in the loop is `.active` inside addFallbacks (spaces.js:283), which gates only the Git fallback. |
| R3.6 | FAIL | spaces.js:283 `window().active`; spaces.js:958, 965 `window().platform` | No `?.`. Lines 958 and 965 are in render (isPRLinkClick, prNumber). |
| R3.7 | FAIL | groups.js:247-254 (tickRename), called from spaces.js:186 | The one-shot focus of a new group name is done by polling every 250 ms. There is no `cx.timer.after`. |
| R3.8 | manual | spaces.js:283 | Reads `window().active`. herdr.d.ts:308 says to read `window()?.visible`. The mod means "stop fallback polls when hidden", so `visible` is the field it needs. |

Section 3 counts: PASS 2, FAIL 4, manual 2, N/A 0.

### Section 4: files and watching

| ID | Status | Location | Note |
|---|---|---|---|
| R4.1 | PASS | spaces.js:360 | `if (info && !on) this.watch(...)`: local repos only. |
| R4.2 | PASS | spaces.js:376-383 | Re-calls watchFolder after each result. |
| R4.3 | PASS | spaces.js:345 | `pending.cancel?.()` in dropUnused, called from spaces.js:327. |
| R4.4 | manual | spaces.js:369-371 | One watch per local repo. No count against the 64 limit. |
| R4.5 | manual | (none) | Linux not tested. |
| R4.6 | manual | (none) | Relies on host cancellation on copy close. |
| R4.7 | manual | spaces.js:42, 282-290; defaults.js:6 | The sidebar's own Git fallback runs every 15 s while the window is active. Herdr's Files and Changes poll at 10 s, but they do not read the sidebar's data (branch, ahead/behind). Official interval is 60 s (`spaces/main.js:45`), so ours is four times as frequent. |
| R4.8 | PASS | ui.js:22; spaces.js:1115 | `mods/awsome-sidebar/icons/...` and `mods/awsome-icons/ui/...` (resource mod read by path). |
| R4.9 | N/A | (none) | Reference only. |

Section 4 counts: PASS 4, manual 4, N/A 1.

### Section 5: commands, keys and focus

| ID | Status | Location | Note |
|---|---|---|---|
| R5.1 | PASS | agents.js:34, 221, 282, 318, 544, 587, 627-628, 736; footer.js:59, 66, 74; panel-toggle.js:22; spaces.js:458, 518, 684, 817, 897, 1129, 1197 | All changes go through `run`. |
| R5.2 | PASS | same lines | Required args present. Checked against `herdr-app/defaults/AGENTS.md`: pane.focus (627, 643), space.move (607), layout.resize (703), layout.toggle (702), tab.select (618), space.select (607), terminal.pin (689), terminal.peek (658), mod.open (707), app.settings (707). |
| R5.3 | manual | (none) | Argument names not checked against the schema at runtime. |
| R5.4 | manual | (none) | IDs come from spaces() and agents() data. |
| R5.5 | N/A | (none) | No terminal menu in this mod. |
| R5.6 | PASS | panel-toggle.js:11 | `nextCommand()` loop waits for `toggle-panel`. |
| R5.7 | PASS | mod.json | No palette key. |
| R5.8 | PASS | mod.json | No focusable key. |
| R5.9 | PASS | spaces.js:121, 128; focus at 302, 444, 453; track_focus at 1280 | Focus handles created in init. |
| R5.10 | FAIL | groups.js:262 `r.input.release()` | No `blur()` before the release. focus() is present (groups.js:251). |
| R5.11 | PASS | grep | No plain ctrl-letter bindings. |
| R5.12 | N/A | (none) | No keys.json. |
| R5.13 | N/A | (none) | No keys.json. |
| R5.14 | N/A | (none) | No terminal menu. |

Section 5 counts: PASS 7, FAIL 1, manual 2, N/A 4.

### Section 6: shared state

| ID | Status | Location | Note |
|---|---|---|---|
| R6.1 | PASS | agents.js:31, 33, 253; groups.js:40, 60, 65; spaces.js:158, 183, 411, 1154, 1236 | Four of these run inside a timer (section 3). |
| R6.2 | N/A | (none) | Reference only. |
| R6.3 | N/A | (none) | Reference only. |
| R6.4 | PASS | keys: "space.colors", "spaces.sort", "agents.sort", "sidebar.width", "sidebar.collapsed", "awsome-sidebar.*" | Feature-namespaced. Ownership problems are in section 5. |
| R6.5 | PASS | e.g. views/agents.js:21 `../settings.js` | No import from another mod folder. |
| R6.6 | manual | (none) | Not checked at runtime. |
| R6.7 | PASS | see R2.6 | |

Section 6 counts: PASS 4, manual 1, N/A 2.

### Section 7: overlays

| ID | Status | Location | Note |
|---|---|---|---|
| R7.1 | N/A | (none) | Opens overlays, never reads `props().overlay`. |
| R7.2 | N/A | (none) | No closeOverlay. |
| R7.3 | manual | (none) | Esc behaviour not checked. |
| R7.4 | PASS | spaces.js:423; groups.js:268 | `frame: "none"` on both menus. |
| R7.5 | manual | (none) | Not checked. |
| R7.6 | PASS | spaces.js:732, 855, 870-871, 975, 980, 983; agents.js:652-654, 716-717, 735 | 18 `stop_propagation` calls in total. |
| R7.7 | N/A | (none) | No `notify()` call. |
| R7.8 | N/A | (none) | |
| R7.9 | N/A | (none) | No `placement()`. |
| R7.10 | N/A | (none) | No link.js. |

Section 7 counts: PASS 2, manual 2, N/A 6.

### Section 8: theme and look

| ID | Status | Location | Note |
|---|---|---|---|
| R8.1 | PASS | spaces.js:53-58 | Six hex values, the avatar hues. Documented in the code as theme-independent (spaces.js:50-51) and published through setShared (spaces.js:158). |
| R8.2 | PASS | throughout | Theme names only. |
| R8.3 | manual | (none) | Not checked on screen. |
| R8.4 | PASS | all `t.*` uses | Every name is in herdr.d.ts:341-344: muted, foreground, hover, dim, blocked, border, chrome, accent, selected, popover, raised, done, working, unknown, input, canvas, background, ansi2, plus `t[status]` for working, blocked, done, idle, unknown. (`t.address` and `t.state` at agents.js:214, 399 are terminal fields, not theme.) |
| R8.5 | manual | ui.js:9-17 | Sizes are px in TEXT. |
| R8.6 | manual | (none) | Zoom not checked. |
| R8.7 | N/A | (none) | `settings()` not used. |

Section 8 counts: PASS 3, manual 3, N/A 1.

### Section 9: settings and storage

| ID | Status | Location | Note |
|---|---|---|---|
| R9.1 | PASS | spaces.js:131, 141, 148; agents.js:169, 177; lists.js:18 | localStorage used per mod. |
| R9.2 | FAIL | lists.js:18 `localStorage.getItem("lists.tab")` | Not in a try. All other reads are in try (spaces.js:130-154; agents.js:168-180). |
| R9.3 | PASS | settings.js:56; footer.js:20 | Only `readTextFile` under appHome. No write. |
| R9.4 | N/A | (none) | Reference only. |
| R9.5 | manual | settings.js:52-62; spaces.js:63 | The mod reads its own mod.json settings. Look overrides live in shared state (LOOKS), not settings.json. |

Section 9 counts: PASS 2, FAIL 1, manual 1, N/A 1.

### Section 10: performance

| ID | Status | Location | Note |
|---|---|---|---|
| R10.1 | FAIL | spaces.js:163, 176-205 | Same as R2.2. |
| R10.2 | manual | spaces.js:42, 160, 163; agents.js:184 | See section 3. |
| R10.3 | FAIL | agents.js:184 | Same as R3.4. |
| R10.4 | FAIL | pr-status.js:108 (cwd set, no timeout, so 30 s default); pr-status.js:186 (`exec("gh", args)`, no cwd, no timeout) | checkouts.js:31 passes a 10 s timeout and is PASS. |
| R10.5 | N/A | pr-status.js:108 | No status scan. pr-status.js:108 already passes `--no-optional-locks`. |
| R10.6 | manual | spaces.js:1264-1294 | Every row is rendered (no virtual list). ScrollHandle exists (spaces.js:123) but does not limit rows. Needs a row-count measurement. |

Section 10 counts: FAIL 3, manual 2, N/A 1.

### Section 11: structure and size

| ID | Status | Location | Note |
|---|---|---|---|
| R11.1 | PASS | folder layout | main.js, views/, git/, settings.js, defaults.js, menu.js, icons/, mod.json. Imports use `./views/...` and `../...`. |
| R11.2 | PASS | mod.json:4 | `"place": "none"`. |
| R11.3 | N/A | mod.json:4 | `place` is none. |
| R11.4 | manual | (none) | `herdr-app check` not run in this audit. |
| R11.5 | manual | (none) | `herdr-app status` not run. |
| R11.6 | manual | section 5 | Judgment needed. section 4.0's owner table gives awsome-sidebar only Spaces, groups and the space menu. The mod also carries the Agents list, the footer, the panel toggle and the Lists combiner. Not assigned to any owner row. |
| R11.7 | manual | (none) | Not checked. |
| R11.8 | N/A | (none) | Not a shipped mod. |
| R11.9 | manual | mods/awsome-sidebar/gpui-kit.d.ts, views/gpui-kit.d.ts | Two copies. Both have MD5 51832e877d1961de4a8a09d1dd32e57c, the same as every other mod. Not edited. |
| R11.10 | N/A | (none) | |

Section 11 counts: PASS 2, N/A 3, manual 5.

### Section 12: anything else

| ID | Status | Location | Note |
|---|---|---|---|
| R12.1 | PASS | grep | No `document.`, `require(`, `setTimeout` or `setInterval`. |
| R12.2 | manual | (none) | Draws only in its block plus popups (openOverlay). Not checked on screen. |
| R12.3 | manual | pr-status.js:108, 186; spaces.js:301, 754; settings.js:56 | Own mod, but it runs git, gh (contacts GitHub), hc and readTextFile. |
| R12.4 | PASS | grep | No `process.run`. |
| R12.5 | PASS | checkouts.js:31; pr-status.js:108 | `on` is passed. |
| R12.6 | N/A | (none) | No setBadge. |
| R12.7 | N/A | (none) | No link_handlers. |
| R12.8 | manual | (none) | |

Section 12 counts: PASS 3, manual 3, N/A 2.

### Totals

| Status | Count |
|---|---|
| PASS | 41 |
| FAIL | 12 |
| manual | 30 |
| N/A | 25 |
| **Total** | **108** |

FAIL IDs: R1.6, R1.13, R2.2, R3.4, R3.5, R3.6, R3.7, R5.10, R9.2, R10.1, R10.3, R10.4.

---

## 3. Timers

### Timer table

| ID | Location | Interval | Callback | Class |
|---|---|---|---|---|
| T1 | views/spaces.js:163 | 250 ms | `checkNew(cx)` | (a) reads live Herdr data every tick, plus (b) Git gate. Same timer as official `spaces/main.js:108`. |
| T2 | views/spaces.js:160 | 15 000 ms | `refreshMachines(cx)`: `hc(["machine","ls","--json"])` then `cx.notify()` | (b) external data gate. Official `spaces/main.js:106` is the same. |
| T3 | views/agents.js:184 | 30 000 ms | `cx.notify()` | (c) clock for "changed N min ago" labels. Official `agents/main.js:95` is the same. |

No (d) animation timers: the working pulse is native `.loop` (agents.js:342). No (e) one-shot timers: `cx.timer.after` is never used. The one-shot focus is a poll inside T1 (R3.7).

Non-timer long-lived tasks: panel-toggle.js:10-11 (waits for `nextCommand`); spaces.js:376-383 (watchFolder loop per local repo).

### checkNew, step by step (spaces.js:176-206)

Official steps (`spaces/main.js:111-118`): `spaces()`; born loop; `due(now, sp, panes())`; `refreshGit`; notify if a space is unshown or `orderingDue`.

Steps we added, with what each reads and writes:

| Step | Location | Reads | Writes | Class |
|---|---|---|---|---|
| updateColors | spaces.js:179; 1141-1155 | live `spaces()`; `shared("space.colors")` twice | `setShared("space.colors")` only on change (1154) | live data plus shared. Render-driven candidate: official does this in render (`spaces/main.js:544-552`). We moved it out because setShared in render is wrong. |
| RENAME read, clear, startRename | spaces.js:181-184; groups.js:235-244 | `shared(RENAME)` every tick | `setShared(RENAME, null)` only when requested (183); `InputState.new` (groups.js:239) | shared-state request channel from awsome-menu. Not live data. |
| tickRename | spaces.js:186; groups.js:247-254 | `this.renaming` | `focus()`, `notify()` once | UI one-shot done by polling (R3.7). |
| unfoldShown | spaces.js:187; groups.js:272-278 | live `spaces()` (active) | `editGroup` then `setShared(GROUPS)` once per shown change, and only if that group is folded (groups.js:40) | live data. Render-driven candidate: triggered by the shown space changing. |
| publishParents | spaces.js:190; 397-412 | live spaces and panes, `this.git` | `setShared("awsome-sidebar.space-parents")` when the text changes (411) | live data plus Git cache. setShared from a timer. |
| places and branch lookup | spaces.js:191-201 | `panes()` per space (`spaceFolder`, `ps.find`) | none | live data. Built every tick even when PR is off (see next row). |
| prObserver.refresh | spaces.js:202; pr-status.js:50-98 | `places` | per place, spawns gh and git at most every 60 s; `notify` per place (pr-status.js:92) | external, gated by `pull_request_status`. The shipped mod.json:7 sets it to false, so this part is off, but `places` (above) is still built. |
| addChangedBranches | spaces.js:225; 235-244 | live `pane.branch` per space | adds Git dues (1 s gate) | live data. Render-driven candidate, but a better fix is a watchFolder on `.git/HEAD`. |
| addFallbacks | spaces.js:282-290 | `window().active`; `settings.git.retry_after` (default 15 s) | adds Git dues | external gate. Default interval is four times official (60 s, `spaces/main.js:45`). |
| dropUnused | spaces.js:335-348 (called at 327) | `this.git` | cancels unused watches | once per refresh, not per tick. |

Steps that match official code, moved into methods: addRevisited (spaces.js:247-252 = official 139); addFinishedWork (255-270 = official 143-149); addReconnected (272-280 = official 150-154); born loop (spaces.js:188 = official 114).

Extra per-tick work compared with official (static estimate, not measured): official does one `panes()` and one `checkoutKey` per space. Ours does `spaces()` in several places and `panes()` and `spaceFolder` in about four passes per tick (spaces.js:189, 191-201, 213, 225-240, 398), with `JSON.stringify` and `JSON.parse` per space in checkoutKey and in publishParents. Plus `updateColors`, the RENAME read, `unfoldShown`, and a Git fallback interval four times as frequent (15 s vs 60 s) when the window is active.

### setShared inside a timer

Each of these re-renders every mod (R6.1):
- spaces.js:183 (RENAME cleared, only on request)
- spaces.js:1154 (updateColors, only on change)
- spaces.js:411 (publishParents, when the parents text changes)
- groups.js:40 via spaces.js:187 to unfoldShown (only when the shown space's group is folded)

---

## 4. Render-path side effects, module-scope state, kept cx

Render entry points: spaces.js:1170, lists.js:28, agents.js:356, footer.js:46, panel-toggle.js:25.

### Side effects reached from render

| Effect | Location | Reached from |
|---|---|---|
| `run("space.move")` (a command) | spaces.js:518 | render (1170) to body (1260) to grouped (602) to ordered (462) to nest (487, 496) to applyOrder (506, 512) |
| `this.ordering` write | spaces.js:501, 505 | nest, from render |
| `localStorage.setItem("spaces.changed")` | spaces.js:560 | render to ordered (462) to track (488, 542) |
| `this.born` and `this.shown` writes | spaces.js:468-469 | ordered, render |
| `this.selected.delete` | spaces.js:611 | grouped, render |
| `this.frozen` write | spaces.js:597 | sorted, render |
| `listScroll.scroll_to_item` and reveal state | spaces.js:1302-1313 (scroll at 1312) | body (1262) to revealShown, render |
| `headOf`, `famIds`, `famGroup`, `stripAfter`, `prevOf` writes | groups.js:111-113, 128-129 | layoutRows, render |
| `run("terminal.pin")` (a command) | agents.js:221 | Agents.render (356) or Lists.render (53) to readView (389) to migratePins (396, 213) |
| `localStorage` writes for pins | agents.js:227-228 | migratePins, render |
| `localStorage.setItem("changed")` | agents.js:208 | readView (395) to track (195) |
| `this.listed` write | agents.js:394 | readView, render |
| `this.spaces.under / quiet / above` writes | lists.js:38-40, 68, 75, 92 | Lists.render |
| `setAgentOrder` (allowed host call, R2.6) | agents.js:359; lists.js:95 | render |
| `panes()` copy per row and per tab (cost, not a side effect) | spaces.js:941 via 1043, 1061 to 1109, 1062; agents.js:601 | render |

Not reached from render: exec, fetch, hc, file write, `cx.notify`, `InputState.new`, `focus_handle()`.

### Module-scope state (R1.2, R1.3)

None. Module-level values are constants and pure functions only: spaces.js:30-59 (SPACE_SORTS, AVATAR_COLORS, GIT_FALLBACK_MS, AT_ONCE, CLICK_MS, LOOKS and helpers), agents.js:25-97 (narrow, toggleSidebar, clean, RANK, SORTS, PREFIX), groups.js:13-20.

### Kept cx (R1.6)

- footer.js:17 and footer.js:23: `init`'s cx is used in a promise callback. FAIL.
- Focus handles (spaces.js:121, 128; agents.js:165) are stored, not cx. Fine.

---

## 5. Boundaries (section 4.0) and duplication

### Boundary issues against section 4.0

B1. **No owner for three parts.** The owner table (REQUIREMENTS.md, section 4.0) gives awsome-sidebar only Spaces, groups and the space menu. The Agents list (agents.js), the footer (footer.js) and the panel toggle (panel-toggle.js) have no owner row.

B2. **`awsome-sidebar.groups` has two writers.** Written by awsome-sidebar (groups.js:40, 60, 65) and by awsome-menu (awsome-menu/main.js:44, 198, 210). Section 4.0 mod-rule 2 says there is one writer, and rule 3 says a key is written only by its prefix mod.

B3. **`awsome-sidebar.rename` has two writers.** Set by awsome-menu (awsome-menu/main.js:187, 195) and cleared by awsome-sidebar (spaces.js:183).

B4. **`awsome-sidebar.looks` has the wrong owner.** Written only by awsome-menu (awsome-menu/main.js:223), read by the sidebar (spaces.js:63-65). The prefix says sidebar; the writer is the menu.

B5. **`space.colors` has two writers.** awsome-sidebar (spaces.js:1154) and awsome-menu (awsome-menu/main.js:224). It is also Herdr's own key (picker and spaces in herdr-app defaults).

B6. **`sidebar.width`, `sidebar.collapsed`, `agents.sort` are Herdr's own agents keys.** Written by awsome-sidebar (agents.js:31, 33, 253). Herdr's official agents mod writes the same keys (`herdr-app\defaults\mods\agents\main.js:22, 24, 161`). Two mods write one key when both are installed.

B7. **Relies on other mods' runtime state.** Tab icons read `shared("pane-heads")` and `shared("mod-icons")` (agents.js:609, 613). Section 4.0 mod-rule 1 says a mod must not depend on data another mod publishes at runtime.

B8. Runtime dependency on awsome-menu (spaces.js:423, groups.js:268) and awsome-icons by path (spaces.js:1115). These match the service-mod and resource-mod rows, so they are allowed. The footer's Mod settings button appears only when awsome-config is installed (footer.js:20-23), which passes the unplug test.

B9. **menu.js is a byte-identical copy used for one function.** The file (165 lines, MD5 aecaa1a1...) is in the SHARED list (`scripts/ui-check.py:20`). The sidebar imports only `keyFor` (footer.js:7). Section 4.0 item 4 says only pure functions are copied, and menu.js is not pure.

B10. **Agents list is not in the shipped layout as a combiner.** lists.js (Lists) and panel-toggle.js are not referenced by `config/layouts/awsome.json`, so the `combined` setting (defaults.js:8) has no effect in the shipped layout.

### Duplication outside the SHARED list

- views/ui.js (183 lines) overlaps awsome-changes/views/ui.js (734 lines): Menu, MenuLabel, MenuOption, GroupHeader, IconButton. Not byte-identical, so the byte check does not see it. Section 4.0 item 4 says these should be a service mod.
- Git reads: checkouts.js readCheckout (branch, ahead/behind) and awsome-changes/git/reads.js readBranchAndRepo. Each mod reads Git itself, which section 4.0 allows (self-sufficiency), but this repeats spawns per repo.
- settings.js: byte-identical copy (MD5 bc9ced7b...) in six mods, in SHARED. Used as intended.
- views/find-node.js is a 9-line helper defined only in this mod.

---

## 6. Top 10 refactor items

Ordered by user-visible performance and smoothness first, then correctness, then structure.

| # | Area | Item | Rules | Effort |
|---|---|---|---|---|
| 1 | Perf | Remove writes and commands from render. `space.move` runs from render (spaces.js:518 via 487). `track()` writes localStorage from render (spaces.js:560 via 488; agents.js:208 via 395). `migratePins` runs `terminal.pin` and writes storage from render (agents.js:221, 227-228 via 396). `revealShown` scrolls from render (spaces.js:1262, 1312). Move ordering, pin migration and storage into a timer or event handler, so render only draws. | R2.5, R2.1 | M |
| 2 | Perf | Shrink checkNew per tick. Build `places` only when PR is enabled (spaces.js:191-202 runs even with mod.json:7 false). Compute `spaceFolder` once per space per tick, not about four times (spaces.js:189, 191-201, 213, 225-240, 398). Skip publishParents and updateColors unless spaces or panes changed. Consider a watchFolder on `.git/HEAD` in place of the 250 ms branch check (spaces.js:235-244). | R2.2, R10.1 | M |
| 3 | Perf | Remove O(N) rescans per row and per agent. `panes()` copies per row (spaces.js:941 via 1043, 1061 to 1109, 1062) and per tab (agents.js:601): pass one snapshot (checkouts.js:10 already says so). `tree()` scans all terminals per agent (agents.js:399, 438, 529): index children by parent once per readView. | R10.6, R2.4 | S |
| 4 | Perf | Timer cadence and hidden running. Git fallback 15 s to 60 s (spaces.js:42; defaults.js:6; official `spaces/main.js:45`). Gate checkNew and refreshMachines on `window()?.visible` (R3.5). Keep 250 ms only for the rename focus and move the Git gate to 1 s. Gate the 30 s label refresh (agents.js:184) on visibility. | R10.2, R3.5, R3.4 | S |
| 5 | Perf | Measure the spaces list (every row is rendered, spaces.js:1264-1294), then decide whether to virtualize. Needs a row-count and frame-time measurement first. | R10.6, R2.8 | L |
| 6 | Correctness | `window()` null-safety and field. spaces.js:283 `window().active` becomes `window()?.visible`; spaces.js:958 and 965 `window().platform` become `window()?.platform`. | R3.6, R3.8 | S |
| 7 | Correctness | Cover `init` with `checking()`. Move the `checking()` check above applySettings (spaces.js:88 before 156). Guard agents.js:184-190, footer.js:20 and panel-toggle.js:10. | R1.13 | S |
| 8 | Correctness | Small rule fixes, one commit: footer.js:23 use its own cx (R1.6); lists.js:18 wrap getItem in try (R9.2); groups.js:262 add `blur()` before `release()` (R5.10); pr-status.js:108 and 186 pass a `timeout` and, for 186, `cwd` (R10.4). | R1.6, R9.2, R5.10, R10.4 | S |
| 9 | Structure | One writer per shared key. `awsome-sidebar.groups`, `awsome-sidebar.rename` and `awsome-sidebar.looks` are written by awsome-menu (awsome-menu/main.js:44, 187, 195, 198, 210, 223). Either the menu sends a command that the sidebar handles, or the sidebar owns the write. `space.colors` has two writers (spaces.js:1154; awsome-menu/main.js:224). `sidebar.width`, `sidebar.collapsed`, `agents.sort` collide with Herdr's agents mod (agents.js:31, 33, 253). | R6.1, R6.4, section 4.0 rules 2 and 3 | M |
| 10 | Structure | Decide the shape of the mod. Give the Agents list, footer and panel toggle an owner row in section 4.0, or split them out. Drop the menu.js copy and keep only `keyFor` (footer.js:7). Remove or document the Lists and PanelToggle paths (not in the shipped layout). Consider merging views/ui.js with awsome-changes/views/ui.js into a service mod. | R11.6, R11.7 | M |

---

## 7. Limits

- Static audit only. No runtime timing, no screen check, no `herdr-app check` or `status`.
- Cost statements about per-tick work are estimates from reading the code.
- Official comparison uses `herdr-app/defaults/mods/spaces/main.js` and `agents\main.js` at the revision in this checkout.
- No file in the repo or `herdr-app/` was modified.
