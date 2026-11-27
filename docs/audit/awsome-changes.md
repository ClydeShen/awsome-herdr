> 原始审计记录（英文，haiku 子代理 2026-11-28 生成，Opus 抽查）。汇总、优先级和已核实 / 不采纳的结论见 `docs/BASELINE.md`。

# Audit: mods/awsome-changes against MOD-STANDARDS and REQUIREMENTS 4.0

Scope: `mods/awsome-changes/` (read-only). Reference: `herdr-app/defaults/mods/changes/main.js` (official `changes`, abbreviated "official" below), `herdr-app/defaults/AGENTS.md`, `herdr-app/defaults/herdr.d.ts`, `docs/MOD-STANDARDS.md`, `docs/REQUIREMENTS.md` section 4.0.

Paths below are relative to `mods/awsome-changes/` unless they start with `/`. Nothing was run: no `herdr-app check`, no screenshots, no timing measurements. Items that need a running Herdr are marked `manual`.

---

## 1. Metrics

**.js files (excluding gpui-kit.d.ts): 17, total 5,263 lines.**

Top-level: confirm.js (70), file-icons.js (81), git-status.js (30), main.js (276), menu.js (165), panel.js (40), settings.js (62), syntax.js (472), trash.js (40). `git/`: discard.js (112), model.js (508), reads.js (151), repository.js (525). `views/`: diff.js (616), pane-header.js (140), sidebar.js (1241), ui.js (734).

**5 largest files:** views/sidebar.js 1241; views/ui.js 734; views/diff.js 616; git/repository.js 525; git/model.js 508 (syntax.js 472 is sixth).

**Call counts (grep over the mod, gpui-kit excluded):**

| Pattern | Hits | Real calls |
|---|---|---|
| `cx.timer.every` | 2 | main.js:109, main.js:195 |
| `cx.timer.after` | 5 | git/repository.js:504, views/sidebar.js:486, views/sidebar.js:492, main.js:224, file-icons.js:39 |
| `setShared(` | 16 | main.js:83, 104, 192; git/repository.js:247, 431; views/diff.js:37, 74, 75, 105, 149, 350; views/sidebar.js:156, 266, 291, 373, 1237 |
| `exec(` | 15 | 8 are RegExp `.exec(` (file-icons.js:58, git/model.js:151, 504, settings.js:13, 21, syntax.js:269, 301, 418). The 7 real ones: git/discard.js:59 (helper), 72; git/repository.js:64 (helper); views/sidebar.js:75, 76, 77, 348 |
| `watchFolder(` | 3 | file-icons.js:37; git/repository.js:171, 181 |
| `nextCommand(` | 1 | main.js:112 |

Other counts: `cx.spawn` 14 call sites (repository.js 7, main.js 3, others 1 each). `window()` 6 uses, all `window()?.` (discard.js:26, 58; main.js:154; sidebar.js:68, 74, 332). Cross-mod writes are listed in section 6.

---

## 2. Rule table

Status key: PASS, FAIL, N/A (rule does not apply, or reference-only), manual (needs a running Herdr or judgment; not decided here). Where the literal Check and the rule's intent differ, the row says so.

| ID | Status | Evidence | Note |
|---|---|---|---|
| R1.1 | FAIL | main.js:43 `class AwsomeChanges extends View`, main.js:276 `export default AwsomeChanges;` | Literal Check (`export default class ... extends View`) does not match. Substance is equivalent. |
| R1.2 | FAIL | file-icons.js:9 `let table = null;` | Mutable module-scope state (a cache shared by all copies). Other module-level values are `const`. |
| R1.3 | PASS | no `globalThis` in the mod (grep empty) | |
| R1.4 | PASS | no top-level `await` (grep empty) | |
| R1.5 | manual | per-copy state: main.js:44-115 (init); file-icons.js:25-44 (per-copy watch loop) | |
| R1.6 | manual | cx kept in long-lived loops: git/repository.js:174-186 (`refresh(cx)` inside the watch loop), main.js:111-113 | Same pattern as official changes/main.js:123-131. Literal reading of "never keep a cx" is violated by any `for(;;)` spawn. |
| R1.7 | manual | | |
| R1.8 | PASS | `close()` at main.js:117-119 | Optional rule. Literal `close(cx)` absent, but close is synchronous and needs no cx. |
| R1.9 | PASS | main.js:118 `this.stopWatching()` only | |
| R1.10 | manual | | |
| R1.11 | manual | | |
| R1.12 | manual | | |
| R1.13 | FAIL | main.js:83 `setShared("awsome-changes.diff-layout", ...)` runs before the guard at main.js:101 `if (checking()) return;` | A shared write happens during `herdr-app check`. Guards are used correctly elsewhere: main.js:71, 101; git/repository.js:73, 170. |
| R2.1 | manual | | |
| R2.2 | FAIL | main.js:109 `cx.timer.every(300, follow)`; main.js:242 `contextKey()` each tick; git/repository.js:48-60 `location()`/`contextKey()`; git/repository.js:27-43 `activeLocation()` reads `spaces()`, `panes()`, `focused()` | A 300 ms timer polls live data that Herdr already redraws on. |
| R2.3 | PASS | spawns end with `cx.notify()`: git/repository.js:81-90 (notify at 88), 416-449 (448), 510-523 (520); diff.js:241-257 (257); sidebar.js:347-351 (351) | main.js:111-113 is a command loop; `command()` notifies itself (e.g. main.js:240, sidebar.js:138). |
| R2.4 | PASS | git/repository.js:28, 30, 39; views/diff.js:356 `layout()`; views/pane-header.js:38 `panes()`; `theme()`, `settings()`, `props()` throughout | |
| R2.5 | PASS | no `exec` reachable from `render()` (sidebar.js:172-191). Exec sites: git/discard.js:59, 72; git/repository.js:64; views/sidebar.js:75-77, 348, all in handlers | One level deep checked in section 4. |
| R2.6 | N/A | no `setAgentOrder` (grep); mod lists no agents | |
| R2.7 | PASS | views/sidebar.js:179 `.on_size_change(...)` on the `Panel(...)` root (ui.js:67-70, `v_flex()` root) | |
| R2.8 | manual | changes list `div().flex_1().min_h(44).max_h(...)` (views/ui.js) | Needs a screenshot. |
| R2.9 | manual | views/sidebar.js:181-183 stores window px (`size.width`, `size.height`); views/sidebar.js:115-125 `cutOff()` compares against design px (`MONO_13 = 7.8`) | Mismatch likely when `zoom != 1`. Not measured. |
| R2.10 | N/A | no `ScrollHandle` / `VirtualListScrollHandle` (grep) | |
| R2.11 | N/A | no `setWindowTitle` (grep) | |
| R3.1 | PASS | no `setTimeout` / `setInterval` (grep empty) | |
| R3.2 | FAIL | main.js:22 `CONTEXT_POLL_MS = 300`; main.js:109 | The 300 ms timer reads live data and runs whether or not anything changed. See section 3. |
| R3.3 | PASS | native spin: views/ui.js:174, 513 `.spin(SPIN_MS)`; views/pane-header.js:95 `.spin(900)` | Timers at views/sidebar.js:486, 492 only decide how long the spin lasts; they do not animate. |
| R3.4 | PASS | no `cx.timer.every(... cx.notify())` (literal) | Note: the 10 s poll redraws twice per run even if nothing changed (git/repository.js:80, 88). Budget rule in section 3. |
| R3.5 | FAIL | No timer callback checks `window()?.visible` or `window()?.active`: main.js:109, 195; file-icons.js:39. Grep of `window()` lists only platform reads | Official gates Git work on `window()?.active !== false` (changes/main.js:108, `refreshIfDue`). Ours never pauses. |
| R3.6 | PASS | every `window()` use has `?.` (discard.js:26, 58; main.js:154; sidebar.js:68, 74, 332) | |
| R3.7 | PASS | one-shots: git/repository.js:504; views/sidebar.js:486, 492; main.js:224; file-icons.js:39 | |
| R3.8 | FAIL | the mod reads neither `window()?.visible` nor `window()?.active` | The rule asks the mod to pick one and note the difference. herdr.d.ts:302-308 says `visible` and suggests timer-pause plus render-restart. Official uses `active`. |
| R4.1 | PASS | git/repository.js:169-170 `if (checking() || this.on || ...) return;` (remote repos skip watch); file-icons.js:37 watches a local folder under `appHome()` | |
| R4.2 | PASS | git/repository.js:176-181 (re-calls `watchFolder` after each result); file-icons.js:35-41 | |
| R4.3 | PASS | git/repository.js:193 `state?.request?.cancel?.()` in `stopWatching()` | file-icons.js:37 keeps its promise and never cancels; the folder stays shown, so covered by R4.6. |
| R4.4 | manual | one repo watch per copy (git/repository.js:171) and one icon watch per copy (file-icons.js:37) | Diff tabs multiply watches. |
| R4.5 | manual | | Linux not tested. |
| R4.6 | manual | close() main.js:117-119 stops the repo watch; file-icons loop not explicitly cancelled | |
| R4.7 | N/A | reference | Official Herdr polls at 10 s only while focused; ours polls at 10 s always (main.js:195). |
| R4.8 | PASS | views/sidebar.js:35 `mods/awsome-icons/ui/...svg`; views/ui.js:37 `mods/awsome-changes/icons`; views/pane-header.js:46 `image(head.icon)` | Paths are relative to the Herdr home. |
| R4.9 | N/A | reference | |
| R5.1 | PASS | run calls: main.js:128; views/diff.js:84-87; views/sidebar.js:425, 1238; views/pane-header.js:31, 65 | |
| R5.2 | manual | | Arguments present in every `run(...)` listed under R5.1. Check against `herdr-app commands` not done. |
| R5.3 | manual | | |
| R5.4 | manual | pane IDs come from `panes()` (views/pane-header.js:38; views/diff.js:345) | |
| R5.5 | manual | menu acts on `this.menu` (views/sidebar.js:266 `{ ...this.menu, action, at }`) | Not the focused terminal. |
| R5.6 | PASS | main.js:112 `nextCommand()` in a spawn loop | |
| R5.7 | N/A | no `palette` in mod.json | |
| R5.8 | N/A | no `focusable` in mod.json | |
| R5.9 | PASS | main.js:85 `this.focus = cx.focus_handle()`; views/sidebar.js:187 `.track_focus(this.focus)`; main.js:56-57, 64-65 menu/ask copies call `.focus()` | |
| R5.10 | PASS | main.js:162-169 `focus`/`blur` handlers on `TextareaState`; `.focus()` at main.js:57, 65; git/repository.js:484 | |
| R5.11 | N/A | no keys.json. Only key code is Ctrl/Cmd+Enter (views/sidebar.js:197-199) | |
| R5.12 | N/A | no keys.json | |
| R5.13 | N/A | | |
| R5.14 | N/A | | |
| R6.1 | PASS | setShared/shared use (see section 1 counts) | |
| R6.2 | N/A | reference | |
| R6.3 | N/A | reference | |
| R6.4 | FAIL | main.js:104 `setShared("mod-icons", ...)` (no prefix); views/diff.js:350 `setShared("pane-heads", ...)` (no prefix); views/sidebar.js:1237 `setShared("awsome-viewer.slot", ...)` (another mod's prefix) | All `awsome-changes.*` keys are correctly namespaced. |
| R6.5 | PASS | relative imports stay in the mod: views/sidebar.js:5-8 (`../menu.js`, `../confirm.js`, `../git/model.js`, `../git-status.js`); git/discard.js:4 (`../trash.js`); git/repository.js:3-13 (`./reads.js`, `./model.js`). No import from another mod folder | |
| R6.6 | manual | | |
| R6.7 | N/A | | |
| R7.1 | PASS | `openOverlay({ mod, props, kind, ... })`: views/sidebar.js:259, 358; copy reads `props().overlay`: views/sidebar.js:265, 369 | |
| R7.2 | PASS | views/sidebar.js:265, 369; main.js:131 `closeOverlay(overlay)` | |
| R7.3 | manual | | |
| R7.4 | PASS | views/sidebar.js:259 `frame: "none"`; mod.json `overlay.frame: "none"` | |
| R7.5 | manual | | |
| R7.6 | PASS | views/pane-header.js:27 `cx.stop_propagation()` in `paneButton`; views/sidebar.js:199 | |
| R7.7 | PASS | views/sidebar.js:317, 388, 1120; main.js:129 `notify({ title, ... })` | |
| R7.8 | N/A | no `action:` in any `notify` | |
| R7.9 | N/A | `placement()` not called (the 3 grep hits are `flushReplacement()` in git/model.js) | |
| R7.10 | N/A | no link.js | |
| R8.1 | PASS | no hex literal in any `.js` (grep empty) | |
| R8.2 | manual | | Theme names used throughout. |
| R8.3 | manual | | |
| R8.4 | PASS | all `t.*` tokens used are in herdr.d.ts:341-345 (`accent_foreground` at views/ui.js:720 is valid there) | MOD-STANDARDS R8.4 list is incomplete: it omits `accent_foreground`, `solid_foreground`, `selection`. Doc gap, see section 8. |
| R8.5 | manual | | |
| R8.6 | manual | views/ui.js:11 comment says Herdr scales px by zoom itself | |
| R8.7 | FAIL | file-icons.js:56-57 comment says Herdr has no light/dark setting, so `isLight(theme().background)`; diff.js:332 uses the same heuristic | AGENTS.md:1209 documents `settings()` with `dark` (appearance now). The mod never reads it. |
| R9.1 | PASS | localStorage: main.js:36, 78, 79, 82, 86, 87, 93; views/sidebar.js:136-155 | |
| R9.2 | PASS | main.js:35-40 (try/catch); views/diff.js:28-34 (try/catch) | Non-JSON reads at main.js:78-87 need no try. |
| R9.3 | PASS | no `fs/promises` or `writeTextFile` (grep empty) | Note: views/sidebar.js:325-356 appends to the repo's `.gitignore` through `sh` or PowerShell. Listed in section 6. |
| R9.4 | N/A | reference | |
| R9.5 | manual | defaults in three places: main.js:25-32 (`files: 1000`, `diff: "inline"`); mod.schema.json defaults (`files` 1000, `diff` "inline"); mod.json:9-16 overrides (`files: 200`, `diff: "split"`) | Effective limit is 200 with the shipped mod.json. The code default is 1000. |
| R10.1 | FAIL | main.js:109, 242 | Same as R2.2. |
| R10.2 | FAIL | main.js:22 (300 ms); main.js:195 (floor of 1000 ms, default 10 s) | Budget rule: no timer faster than 1 s unless it drives UI. |
| R10.3 | PASS | main.js:240 notifies only when layout changes; git/repository.js:80 notifies on load start | Callbacks do more than redraw. |
| R10.4 | FAIL | views/sidebar.js:75-77 `exec("open" | "explorer.exe" | "xdg-open", ...)`: no `cwd`, no `timeout`; views/sidebar.js:348 no `timeout`; git/repository.js:64 relies on the 30 s default | |
| R10.5 | PASS | git/repository.js:16-22 `READ_ONLY` includes `--no-optional-locks` and `core.fsmonitor=false`; applied by the helper at git/repository.js:64 (reads.js goes through it) | |
| R10.6 | FAIL | views/sidebar.js:502-529: changed files are `v_flex().overflow_y_scrollbar()` with `.child(...)` per row (addGroup 610-652, fileRow 700-758). Not a virtual list | Up to `limits.files` rows: 200 in the shipped mod.json, 1000 in code. History does use `v_virtual_list` (views/sidebar.js:838). |
| R11.1 | PASS | `main.js`, `mod.json`, `views/`, `git/`, `icons/`, top-level helpers | |
| R11.2 | PASS | mod.json `"place": "right"` | |
| R11.3 | manual | | |
| R11.4 | manual | not run (read-only audit) | |
| R11.5 | manual | not run (read-only audit) | |
| R11.6 | manual | one mod holds: changes list, history, commit box, diff tab, pane header (views/pane-header.js), discard dialog, row menu, panel toggle (panel.js) | Judgment. Pane header and panel toggle are separate ideas. |
| R11.7 | manual | views/sidebar.js:1237-1238 writes `awsome-viewer.slot` and runs `layout.show` (preview) | Touches viewer state at runtime. See section 6. |
| R11.8 | N/A | our own mod | |
| R11.9 | manual | `gpui-kit.d.ts` is a copy inside the mod folder (827 KB); not compared with Herdr's installed copy | |
| R11.10 | N/A | reference | |
| R12.1 | PASS | no `document.`, `require(`, `setTimeout`, `setInterval` (grep empty) | |
| R12.2 | manual | views/pane-header.js:36-70 draws the header row of a pane (`pane-header` mode, main.js:47-51) | Draws above another block; allowed only as a pane-header mod. Needs a check. |
| R12.3 | N/A | applies when adding another person's mod | |
| R12.4 | PASS | no `process.run` (grep empty) | |
| R12.5 | PASS | `on` passed: git/repository.js:64; git/discard.js:59; views/sidebar.js:348 | |
| R12.6 | N/A | no setBadge | |
| R12.7 | N/A | no link_handlers | |
| R12.8 | manual | gpui-kit.d.ts copy present (see R11.9) | |

**Counts (this table, 108 rules):** PASS 40, FAIL 13, manual 32, N/A 23. Tally taken with grep; see section 9.

---

## 3. Timers

Seven timer call sites. Interval and callback, and what each does on its own:

| # | Location | Call | Interval | Callback | Class | Pauses when hidden? |
|---|---|---|---|---|---|---|
| T1 | main.js:109 | `cx.timer.every` | 300 ms | `follow(cx)` (main.js:235-271) | (a) live data + (b) Git work + shared-state reader, all in one tick | No |
| T2 | main.js:195-197 | `cx.timer.every` | `max(1000, refresh.status)`; default 10 000 ms | `this.refresh(cx)` (git/repository.js:72-91) | (b) Git poll, but with no due-time gate | No |
| T3 | file-icons.js:39 | `cx.timer.after` | 10 000 ms, in a loop, only when `watchFolder` rejects | resolves the promise, then `show(cx, true)` | (b) fallback for a watch that cannot start | No |
| T4 | git/repository.js:504 | `cx.timer.after` | 300 ms, once per `loadCommitFiles` | sets `commitFilesSlow` | (e) one-shot | n/a |
| T5 | views/sidebar.js:486 | `cx.timer.after` | 900 ms, once per Refresh click | `stopSpinningWhenRead` | (d) spinner length | n/a |
| T6 | views/sidebar.js:492 | `cx.timer.after` | 900 ms, re-armed while loading | `stopSpinningWhenRead` | (d) spinner length, but re-arms as a poll until loading ends | n/a |
| T7 | main.js:224 | `cx.timer.after` | 250 ms, up to 20 tries | `pick(...)`, only for `check-open:commit` | (e) check hook for scripts/ui-open-check.py | n/a |

**What `follow()` does, branch by branch** (main.js:235-271, runs every 300 ms in every sidebar and diff copy):

1. main.js:236-241: reads `shared("awsome-changes.diff-layout")`; if it differs, writes localStorage and notifies. **Shared state.**
2. main.js:242: `this.contextKey() !== this.context` then `this.refresh(cx)`. `contextKey()` calls `location()` (git/repository.js:48-60), which calls `spaces()`, `panes()`, `focused()` and in diff mode `shared("awsome-changes.diff-tabs")`. **Live data, every tick.** A change starts `refresh` (Git, see section 4).
3. main.js:244-248: reads `shared("awsome-changes.row-action")`. If new and fresh (under 10 s), runs `rowAction` (exec, Git, `setShared`, `notify`). **Shared state that starts work.**
4. main.js:250-253: if `wantMore` (set during draw), `loadCommits(cx, true)` (Git). **Instance flag set during render.**
5. main.js:254-258 (diff mode only): `syncSelection(cx)` reads `shared("awsome-changes.diff-tabs")` and may start `loadDiff` (Git or file read); `publishHead()` calls `panes()`, `head()`, `fileIcon(...)`, and `setShared("pane-heads")` when the value changed (diff.js:344-351, compares JSON first, which is correct).
6. main.js:259-270: reads `shared("awsome-changes.reload")`; on a new stamp for this root, `refresh(cx)` (Git).

Per tick, in the common case (nothing changed), `follow()` does `JSON.stringify(location())` and 3-4 `shared()` reads, plus `spaces()`, `panes()`, `focused()`. The cost is not measured here.

**Is T2 paused when hidden or unfocused? No.** git/repository.js:72-91 has no window check. It runs `rev-parse`, `status`, two `diff --numstat`, `rev-parse HEAD`, branch and remote reads (about 10 git processes per run, see section 4), and also a full redraw at start and end.

**How the official `changes` does it** (changes/main.js):
- Timer: one `cx.timer.every(500, refreshIfDue)` (line 104).
- `refreshIfDue` (107-116): reads `window()?.active !== false` (108). If inactive, it returns and does no Git work (line 113). On refocus it sets `catchUp` (109, 112).
- Location: done in `render(cx)` (296-298), not in the timer: `if (key() !== this.context?.key) this.refresh(cx); else this.refreshIfDue(cx);`.
- Watcher: `watch()` (118-137) sets `dirtyAt` and calls `refreshIfDue`, so watch events also respect the active gate.
- Duplicate work across copies is avoided by a `globalThis[Symbol.for(...)]` scan map (line 6) and `repoStatus` (8-47), which also batches watch events with `cx.sleep(25)` (line 22). This breaks R1.3 (no `globalThis`), so it is an official-only pattern.

**Classification of the timer design:**
- (a) live data that should be render-driven (R2.2): the location half of T1.
- (b) gate for external data (Git), like official `refreshIfDue`: T1's Git half, T2, T3.
- (c) clock: none.
- (d) animation: T5, T6 (only the spin length; the spin itself is native).
- (e) one-shot: T4, T7; T5 is one-shot too.

---

## 4. Render-path side effects

Functions reached from `render()` (views/sidebar.js:172-191): `renderPaneHeader`, `renderDiff`, `renderRowMenu`, `renderAsk`, `renderHeader`, `renderChanges`, `renderHistory`, `renderCommitList`, `renderCommitBody`, `renderCommitFiles`, `renderCommitBox`, `renderCommitMenu`, `renderGraph`, `addGroup`, `folderRow`, `fileRow`, and their helpers, plus diff.js helpers (`diffViewButtons`, `renderDiffRows`, `diffRow`, `head()`, `layoutUsesOurHeader()`).

Every synchronous side effect found in these functions is inside a handler (`on_click`, `on_hover`, `on_size_change`, `on_scroll_wheel`, `onOpenChange`, `onSize`, `onName`) and does not run during draw. Checked one level deep:

| Location | Effect | Runs when | Verdict |
|---|---|---|---|
| views/sidebar.js:266, 291 | `setShared("awsome-changes.row-action" / "awsome-changes.rendered")` in `renderRowMenu` | `act` is a menu closure; `onSize` fires after layout | Not synchronous in render. `onSize` writes on every size change (see section 8, item 7). |
| views/sidebar.js:373 | `setShared("awsome-changes.row-action")` in `renderAsk` | `yes` closure | Handler. |
| views/sidebar.js:502-503 | `this.navRows = []` in `renderChanges`, then `.push` in `folderRow` (662) and `fileRow` (708) | during draw | **State creation in render.** Not a host call. Acceptable, but the list is rebuilt each draw. |
| views/sidebar.js:409, 418, 425 | `this.setTab`, `run("layout.select", ...)` in `renderHeader` | `onClick` / `onName` closures | Handler. |
| views/sidebar.js:586 | `this.setCommitMode` in `renderCommitMenu` | `onOpenChange`-style closure | Handler. |
| views/sidebar.js:863 | `this.openCommit` in `renderGraph` | `on_item_click` | Handler. |
| views/sidebar.js:1120 | `notify` in `renderCommitBody` | `on_click` closure | Handler. |
| views/sidebar.js:1164 | `this.loadCommitFiles` in `renderCommitFiles` | Retry `onClick` | Handler. |
| views/diff.js:343-351 `publishHead()` | `setShared("pane-heads")` | called from `follow()` (main.js:257), not from draw | Not in render. Compares first. |
| views/diff.js:332 `head()` in `renderDiff`→`renderFileRow` | `fileIcon(...)` and `theme()` read | during draw | Read only. OK. |
| views/diff.js:156 `shared("awsome-changes.diff-layout")` | read in `diffViewButtons` | during draw | Read only. |
| views/pane-header.js:38-43 | `panes()`, `props()`, `shared("pane-heads")` read | during draw | Read only. |
| views/pane-header.js:31 `run(...)`, 63 `notify`, 65 `run` | in `paneButton` and `renderPaneHeader` | `on_click` / `on_hover` closures | Handler. |
| views/diff.js:447 `cx.notify()` | `scrollsTogether` | `on_scroll_wheel` closure | Handler. |

**Verdict:** no `exec(`, `setShared(`, `run(`, `notify(` or file write is called synchronously from `render()` or its one-level callees. This passes R2.5. The side effects that do run during draw are two instance-state writes: `this.navRows` (views/sidebar.js:503) and the hover/press state, which is normal.

Not checked (needs a running Herdr): whether the expensive pure work in render (`fileTree(...)`, `timeAgo`, `layoutLanes` with the graph) is bounded for 200 to 1000 rows. `fileTree` runs per draw from `renderChanges` (views/sidebar.js:502 onward).

---

## 5. Module scope (R1.2, R1.3) and kept cx (R1.6)

**Module-scope state:**
- file-icons.js:9 `let table = null;`: mutable, shared by every copy. It is a read cache, but R1.2 says instance state must not be module-scope. **FAIL.**
- file-icons.js:10 `const POLL_MS`, file-icons.js:12, main.js:22-23, main.js:25 (`DEFAULT_SETTINGS`), git/repository.js:16 `READ_ONLY`, git/repository.js:23 `BULK_PATHS`, git/discard.js:8 `SNAPSHOTS`, views/ui.js:12-37, views/sidebar.js:34-40, views/diff.js:10-15: all `const`. Fine.
- No `globalThis`, no top-level `await`, no `exec` or `watchFolder` at module level (R1.3, R1.4 pass).

**Kept cx:**
- git/repository.js:174-186 and file-icons.js:33-43: `cx` from `cx.spawn` reused across a `for(;;)` loop of awaits (`refresh(cx)` at repository.js:179, `show(cx)` at file-icons.js:41). Same as official `changes/main.js:123-131`. Flagged manual for R1.6.
- main.js:111-113: the command loop keeps the spawn's `cx` for every command. Same pattern.
- main.js:85, sidebar.js:187, repository.js:484: focus handles. Not cx.
- No `this.cx = cx` or closure over an earlier callback's `cx` found (grep).

---

## 6. Boundary (REQUIREMENTS 4.0)

Section 4.0 assigns Git content operations (staging, commit, amend, discard, history, diff, review) to awsome-changes and file operations (new, rename, move to bin, undo) to awsome-filetree. It also says one key is written only by its prefix mod, and a mod does not write another mod's state.

**What this mod does that 4.0 gives to another mod:**

1. **Discard moves untracked files to the bin**: git/discard.js:72-74 (`exec(command, args, ...)` with `trashCommand(...)`, which reuses trash.js, a byte-identical copy of filetree's). 4.0 gives "移到回收站" to filetree. Judgment: discard of a new file is a file operation. Owner to be decided.
2. **Reveal in the file manager**: views/sidebar.js:73-78 (`revealExternal`), a third copy of the same three-platform logic (filetree main.js:150-160, menu main.js:380-385). Not a Git operation; belongs to filetree (its menu item). Duplicated, not shared.
3. **Adds a line to `.gitignore`**: views/sidebar.js:325-356 (`ignoreFile`, runs PowerShell or `sh`). A file write to the repo's `.gitignore`. Not a file-tree operation and not clearly Git-content either. Owner to be decided. It is the only file write outside `git`.
4. **Writes awsome-viewer's state**: views/sidebar.js:1237 `setShared("awsome-viewer.slot", { space, file })` and views/sidebar.js:1238 `run("layout.show", { id: "preview" })`. The `awsome-viewer.slot` key is written by three mods: changes (here), filetree (mods/awsome-filetree/main.js:537), and viewer itself (mods/awsome-viewer/actions/open.js:17). Rule 2 says one writer per key.
5. **Writes shared keys without its prefix**: `mod-icons` (main.js:104), `pane-heads` (views/diff.js:350). Used by Tabs and pane header. R6.4.
6. **Git writes**: `add -A`, `commit`, `commit --amend`, `reset`, `rm --cached` (git/repository.js:203-230, 419-431), `restore --worktree`, `stash create`, `update-ref refs/awsome-changes/discard/*` (git/discard.js:55-68). **This mod is the only Git writer among all mods:** a grep of every other mod for write subcommands (commit, add, reset, restore, checkout, stash, rm, update-ref, clean, push, pull, switch, merge, apply, branch, tag, config) found only `git config --get` reads in awsome-sidebar/git/pr-status.js:117. Rule 2 (only one writer) holds for Git.

**Writes from other mods into this mod's keys** (not this mod's code, but breaks rule 2):
- mods/awsome-viewer/actions/open.js:155-160 writes `awsome-changes.selection` and `awsome-changes.diff-tabs`. The viewer is writing changes' keys.

**Self-sufficiency (rule 1 of 4.0):** this mod reads `mod-icons` (Tabs' key), which it also writes. It reads awsome-icons by path (allowed). It depends on awsome-viewer only through the preview command and slot. Test: with awsome-viewer removed, the "preview" action runs `layout.show` for a missing mod, and the slot is written to nothing. Not run.

---

## 7. Duplication (outside the SHARED list in scripts/ui-check.py)

`SHARED = ["file-icons.js", "settings.js", "syntax.js", "menu.js", "confirm.js", "git-status.js", "trash.js"]`. All seven are byte-identical in every copy where they exist (checked with `cmp`). Not in the list:

| Item | Here | Copies | Note |
|---|---|---|---|
| `views/ui.js` (design kit) | 734 lines | awsome-sidebar (183), awsome-tabs (51), awsome-viewer (373) | Not identical (diff 685 / 741 / 825 changed lines). Shared export names: with sidebar: GroupHeader, Icon, IconButton, Menu, MenuLabel, MenuOption, SIZE, TEXT; with tabs: Icon, IconButton, TEXT; with viewer: Chevron, FileIcon, Icon, IconButton, Message, PaneButton, Panel, PanelHeader, SPIN_MS, TEXT, TextBox, TextButton, codeFont, codeSize. This is a component kit drifting across copies. 4.0 rule 4 says only pure code is copied. |
| `git/model.js` `stamp`, `timeAgo`, `shortAgo`, `expandTabs`, `parseNumstat` | yes | awsome-filetree/util.js:50 `stamp`, awsome-filetree/gitread.js:38 `parseNumstat`, awsome-viewer/files/model.js:324 `expandTabs` | Same names, different code. |
| Reveal in the file manager | views/sidebar.js:73-78 | filetree main.js:150-160; menu main.js:380-385 | Three copies of the same platform switch. |
| `trash.js` | SHARED | awsome-filetree | Identical (allowed). |
| `views/diff.js` `rowHeight` (1.5x font size) vs viewer `rowHeight` (1.6x) | yes | awsome-viewer/views/viewer.js:56 | Same idea, different ratio. |

**Unused exports in this mod** (names with a single reference, the definition): views/ui.js: `BranchLine`, `GroupHeader`, `HeaderTab`, `IconButton`, `MenuDivider`, `MenuLabel`, `PanelHeader`, `Row`. Shared files with unused exports in this copy (dead here, live elsewhere?): menu.js `keyFor`, `menuNav`, `tidy`; git-status.js `gitBucket`; syntax.js `fenceLanguage`, `highlightLines`. The shared files are identical across copies, so they cannot be trimmed in one place.

---

## 8. Top 10 refactor items

Ordered by user-visible performance and smoothness first, then correctness, then structure. Effort: S (under a day), M (a few days), L (more). Rule IDs in brackets.

**1. Make the location check render-driven (perf, M) [R2.2, R3.2, R10.1, R10.2; budget rule 1].**
- Live data read on every tick: `contextKey()` (git/repository.js:59-60 → `location()` 48-56 → `activeLocation()` 27-43 → `spaces()`, `panes()`, `focused()`). Move this into `render()`: compare `contextKey()` with `this.context.key`, and if different, `cx.spawn(async (cx) => { await null; this.refresh(cx); })`. Do not call `refresh` in render itself: it calls `startNewContext`, which sets `input.set_value("")` and `stopWatching()`, and `cx.notify()`.
- Shared state read on every tick: `diff-layout` (main.js:236-241), `row-action` (244-248), `reload` (259-270), `diff-tabs` via `syncSelection` (255). These change only through `setShared`, which redraws every mod (AGENTS, and 4.0 budget rule 2), so the reads can move into `render()` with a last-seen compare and the work deferred with the same spawn.
- Work started by these reads: `refresh`, `loadCommits`, `loadDiff`, `rowAction` (exec), `publishHead`. All run after render, via `cx.spawn` with `await null`.
- `wantMore` (main.js:250) is set in draw; read it in the render-spawn.
- What stays on a timer: only the Git due check (item 2). Result: a folder or focus change shows at once instead of up to 300 ms later, and three wakeups a second per copy go away. Official does the same location check in `render` (changes/main.js:296-298).
- Gotcha: `follow()` also runs `publishHead` and `loadDiff` for diff copies; these must be triggered by the shared-state change, not by a timer.

**2. Gate Git polling and watch work on `window()?.visible` (perf, M) [R3.5, R3.8, R4.7; budget rule 1; herdr.d.ts:302-308; AGENTS.md:1100-1104].**
- Add a `refreshIfDue`-style function, as official does (changes/main.js:107-116): due when `dirtyAt` is set, when `now >= pollAt`, or on catch-up; return without reading when the window is hidden; on show, set catch-up and refresh.
- Decision for the user: herdr.d.ts says `visible`; official uses `active`. `active` stops work when the window is merely unfocused; `visible` stops only when hidden. Recommend `visible` (the documented field) and keep the user's choice in mod.json if they want `active`.
- Also: the 10 s poll (main.js:195) must check `pollAt`, not just run. Today every tick runs a full `refresh` even if nothing changed, and it redraws at start and end (repository.js:80, 88).

**3. Do not drop refreshes while a read is in flight; do not block a folder switch (smoothness + correctness, S) [budget rule 4; repository.js:72-76].**
- `refresh()` returns at `if (this.loading || this.busy) return;` (repository.js:73) before it checks for a folder change (74-76). So: (a) a file-watch event during a read is lost until the next 10 s poll; (b) a folder switch waits until the slow read finishes (the switch happens on a later 300 ms tick, after `loading` clears). A slow or hung git (remote, network drive, up to the 30 s exec default) freezes the panel on the old folder.
- Fix: a `pending` flag set when a request arrives during a read, and a re-run in `finally`. Check the folder key before the `loading` guard, and let the stale read finish in the background (its result is already discarded by `isCurrent`, repository.js:121, 132, 160).
- Official's equivalent is `request.urgent` / `visiting` and `context.catchUp` (changes/main.js:163-170, 190).

**4. Stop repeating the whole Git read in every copy (perf, M to L) [budget rules 1, 4; R10.5].**
- Each copy runs its own `readRepository` (repository.js:119-142): `rev-parse --show-toplevel`, `readStatus` (reads.js:11-31: `status`, two `diff --numstat`, `rev-parse HEAD`), `readCommitted` (reads.js:61: `@{u}`, maybe `symbolic-ref`, `merge-base`, `rev-parse HEAD`), `readBranchAndRepo` (reads.js:34: `rev-parse --abbrev-ref`, `remote get-url`). About 10 git processes per run, run one after another (awaits). Every diff tab copy repeats it.
- Options: (i) diff copies skip `readSidebarState` (already branched at repository.js:136-141, but `readStatus` still runs) and read only the one file; (ii) run the sidebar's git reads in parallel; (iii) share one scan across copies. Official does (iii) with a `globalThis` map (changes/main.js:6-47), which violates R1.3. **Decision for the user:** accept an official-style `globalThis` scan cache (breaks R1.3), or use shared state (breaks 4.0 rule 5: high-frequency data does not go through shared state). Recommendation: (i) and (ii) first, no decision needed.
- Measure before and after: count git processes per refresh on Windows (budget rule 3 says git.exe spawns are the main cost).

**5. Make the changed-files list virtual (smoothness, M) [R10.6, R2.8, R2.10].**
- views/sidebar.js:502-529 renders every row with `.child`: up to `limits.files` (200 in shipped mod.json, 1000 in code default main.js:27). History already uses `v_virtual_list` (sidebar.js:838) and the diff does too (diff.js:419). Rows need `on_item_click` (no handlers in virtual rows, per CLAUDE.md note).
- Also align the default: main.js:27 (1000), mod.schema.json (1000), mod.json (200) disagree. Pick one (the code can read the schema default).

**6. Filter and coalesce watch events (perf, S) [budget rule 6; official changes/main.js:22 `cx.sleep(25)`].**
- Every watch event triggers a full refresh (repository.js:176-181 → refresh), including events under `.git/` and in ignored directories (build output, node_modules). Official batches for 25 ms (changes/main.js:22) and reads only status.
- Path normalization (budget rule 6): none. Compare paths under `root` and drop `.git/`, or at least coalesce bursts.

**7. Compare before every `setShared`, and move the `checking()` guard (perf + correctness, S) [budget rule 2; R1.13, R6.1].**
- main.js:83 writes `diff-layout` on every sidebar copy start, before the `checking()` guard at main.js:101. Move it below the guard and write only on change.
- main.js:104 writes `mod-icons` on every init with a new object; compare and write only if the value is new.
- views/sidebar.js:291-296 writes `awsome-changes.rendered` on every size change of the popup. This is a check hook for scripts/ui-open-check.py (L7). Keep it, but compare before writing.
- views/diff.js:344-351 already compares. Use it as the pattern.

**8. Fix cross-mod writes (correctness and boundary, M across mods) [R6.4, R11.7, 4.0 rule 2].**
- views/sidebar.js:1237-1238: changes writes `awsome-viewer.slot` and runs `layout.show`. Route through a viewer command (`awsome-viewer.<command>`, which reaches only shown copies per R5.6) instead of writing its key.
- mods/awsome-viewer/actions/open.js:155-160 writes `awsome-changes.selection` and `awsome-changes.diff-tabs`: the viewer must send a command to changes.
- `mod-icons` (main.js:104) and `pane-heads` (diff.js:350) need prefixes, or an owner. Tabs reads `mod-icons`; decide whether Tabs owns it.

**9. Give the boundary cases an owner (correctness of ownership, M) [4.0 table; R11.7].**
- Discard's trash of new files (git/discard.js:72-74): filetree owns "移到回收站". Options: call filetree's trash command, or make discard of a new file a filetree action.
- Reveal (views/sidebar.js:73-78): filetree owns it. Remove the copy and call `awsome-filetree.reveal` (or the menu's command).
- `.gitignore` append (views/sidebar.js:325-356): owner to be decided. Keep it here (Git-content) and use `exec` with `cwd` and `timeout` (R10.4).
- Discard's `update-ref refs/awsome-changes/discard/*` snapshots (git/discard.js:64, inside `discardFiles` at 55) are never pruned. Unbounded growth: add a cap or a prune. S.

**10. Structure and small rule fixes (S to M) [R1.2, R2.9, R3.3, R8.7, R10.4, R11.6, 4.0 rule 4].**
- views/ui.js: delete the unused exports (BranchLine, GroupHeader, HeaderTab, IconButton, MenuDivider, MenuLabel, PanelHeader, Row). Reconcile the design kit with the other mods' ui.js (the 4.0 rule to make shared UI a service mod, not a copy).
- file-icons.js:9 `let table`: move to an owned cache or read per copy (R1.2). The followFileIcons watch loop per copy (file-icons.js:33-43) is fine (R4.2) but add a `cancel()` path for the watch (R4.3).
- file-icons.js:56-57 and diff.js:332: read `settings().dark` (AGENTS.md:1209) instead of the background heuristic (R8.7). The comment at file-icons.js:56 contradicts AGENTS.md.
- views/sidebar.js:486-497: keep native spin; replace the re-arming timer with a `loadingSince` timestamp that the render reads (R3.3). S.
- views/sidebar.js:115-125 `cutOff()`: design px vs window px (sidebar.js:181-183). Convert with `settings().zoom` (R2.9). M, needs a zoom test.
- views/sidebar.js:75-77, 348: add `cwd` and `timeout` (R10.4). S.
- main.js:224 check hook: keep (L7), but it is a 250 ms timer in production. Consider `checking()`-free mechanism via a command. S.

---

## 9. Rule tally

Counted with grep from the table in section 2 (108 rules, R1.1 to R12.8):

- **PASS 40, FAIL 13, manual 32, N/A 23** (N/A includes reference-only rules), total 108.
- FAIL: R1.1, R1.2, R1.13, R2.2, R3.2, R3.5, R3.8, R6.4, R8.7, R10.1, R10.2, R10.4, R10.6.

---

## 10. Standards and doc gaps found while auditing

- MOD-STANDARDS R8.4 `theme()` list omits `accent_foreground`, `solid_foreground` and `selection`, which herdr.d.ts:341-345 lists. The mod uses `accent_foreground` (views/ui.js:720). Update the doc.
- MOD-STANDARDS R1.1 Check is written for `export default class ... extends View`; that matches the official mods but not this mod's valid form. Keep both forms.
- MOD-STANDARDS R3.8 says "several official mods check `window()?.active`" but herdr.d.ts and AGENTS say `visible`. The doc should record that the two are both used and what each means.
- The official `changes` uses `globalThis[Symbol.for(...)]` (changes/main.js:6), which MOD-STANDARDS R1.3 forbids. The standard and the official code disagree; decide which one this repo follows.
- REQUIREMENTS 4.0 budget rule 1 ("hidden copies run timers") and rule 2 are not checked by any script in scripts/ui-check.py.
