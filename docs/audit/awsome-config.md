> 原始审计记录（英文，haiku 子代理 2026-11-28 生成，Opus 抽查）。汇总、优先级和已核实 / 不采纳的结论见 `docs/BASELINE.md`。

# Audit: awsome-config

Read-only audit. Paths are relative to the repo unless marked. Rules: `docs/MOD-STANDARDS.md` (R-IDs) and `docs/REQUIREMENTS.md` 4.0 (boundary). Official refs: `herdr-app/defaults/...`, API: `~/.config/herdr-app/herdr.d.ts`, `AGENTS.md`. Static audit only: `herdr-app check` and `status` were not run.

## 1. Metrics

| File | Lines |
|---|---|
| mods/awsome-config/main.js | 1110 |
| mods/awsome-config/model.js | 320 |
| mods/awsome-config/shell.js | 40 |
| **Total (.js, excl. gpui-kit.d.ts)** | **1470** |

Largest: `main.js` (1110 lines, 4 jobs: settings page, Installed page, shortcut recorder, dropdown/stepper).

| API | Count | Where |
|---|---|---|
| `cx.timer.every` | 1 | main.js:98 (3000 ms, POLL_MS main.js:56) |
| `cx.timer.after` | 0 | |
| `setShared(` | 0 | (reads `shared("layout")` main.js:191) |
| `exec(` | 3 | main.js:112 (PowerShell/sh listing), main.js:314, main.js:371 (mkdir) |
| `watchFolder(` | 0 | |
| `nextCommand(` | 1 | main.js:85 |
| `openOverlay(` | 0 | (it is the overlay target) |
| `cx.spawn(` | 5 | main.js:83, 93, 99, 325, 398 |

## 2. Rule table

Verdict key: PASS, FAIL, N/A, manual (needs a runtime check or judgement; not verified here).

| Rule | Verdict | file:line | Note |
|---|---|---|---|
| R1.1 | PASS | main.js:62 | `export default class AwsomeConfig extends View`. |
| R1.2 | PASS | main.js:34-60, model.js:13-17, shell.js:10 | Module scope holds constants and pure functions only. |
| R1.3 | PASS | (grep) | No `globalThis`. |
| R1.4 | PASS | (grep) | No top-level await. |
| R1.5 | PASS | main.js:64-82 | Per-copy state set in `init`. |
| R1.6 | PASS | main.js:76-79, 83-101 | Stores focus handles only, not `cx`; each task uses its own `cx`. |
| R1.7 | PASS | main.js:83, 93, 99 | Tasks started by this copy. |
| R1.8 | FAIL | main.js:407-410 | The method `close()` has the name of Herdr's optional cleanup hook (`async close(cx)`, herdr.d.ts:492). Herdr will call it at teardown; it re-calls `closeOverlay(props().overlay)`. Rename it (see item 5). |
| R1.9 | manual | main.js:407-410 | The body is one synchronous call, well inside 250 ms, but it is the hook slot (see R1.8). |
| R1.10 | manual | config/keys.merge.json:3 | Opened by `mod.open` (`alt-~`); no layout block names it, so the copy is an overlay copy. |
| R1.11 | manual | | Saving the mod file reloads it; the poll timer belongs to the old build. |
| R1.12 | manual | shell.js:15 | Runs `powershell.exe`; trusted code. |
| R1.13 | FAIL | main.js:83-101, 165, 170-186 | `init` starts the poll and two spawns and `load()` writes files (`ensureCapture`, `keep`) with no `checking()` guard. `herdr.d.ts:25` says guard them. |
| R2.1 | manual | main.js:1052-1109 | Redraws follow `cx.notify()`; check after a save. |
| R2.2 | PASS | main.js:98-102 | The timer reads files (and `layout()`, see R10.1), not spaces/agents/terminals/focus. |
| R2.3 | PASS | main.js:90, 95, 100, 353, 403 | Every spawn ends with `cx.notify()` when it changed something. |
| R2.4 | PASS | main.js:9, 155, 190 | Live data via `layout()`, `keys()`, `commands()`. |
| R2.5 | PASS | main.js:112 | `exec` is in `load()`, not in `render`. |
| R2.6 | N/A | | Lists no agents. |
| R2.7 | N/A | | No root `on_size_change` (grep 0). |
| R2.8 | N/A | | No virtual list. |
| R2.9 | N/A | | No size or position arithmetic. |
| R2.10 | N/A | | No ScrollHandle (`Scrollbar` at main.js:1107 only). |
| R2.11 | PASS | | No `setWindowTitle`. |
| R3.1 | PASS | (grep) | No `setTimeout` / `setInterval`. |
| R3.2 | FAIL | main.js:98 | Data is files on disk, polled every 3 s, and every tick spawns PowerShell (main.js:112). `watchFolder` (local, event-driven) fits. Classification (b), see section 3. |
| R3.3 | PASS | main.js:56 | 3000 ms; no short animation timer. |
| R3.4 | PASS | main.js:100 | Redraws only when `load()` reports a change. |
| R3.5 | FAIL | main.js:98-102 | No `window()?.visible` check. `herdr.d.ts` (window): "Check it from a timer to pause work when false". |
| R3.6 | PASS | main.js:111, 135, 269, 313, 337, 370 | `window()?.platform`. |
| R3.7 | N/A | | No `cx.timer.after`. |
| R3.8 | N/A | | No `window()?.active`. |
| R4.1 | N/A | | No `watchFolder`; see R3.2. |
| R4.2 | N/A | | No `watchFolder`. |
| R4.3 | N/A | | No watch. |
| R4.4 | N/A | | No watch. |
| R4.5 | N/A | | No watch. |
| R4.6 | N/A | | No watch. |
| R4.7 | N/A | | |
| R4.8 | PASS | main.js:53, 55, 255, 514, 554 | `svg("mods/awsome-icons/ui/...")` and `svg("mods/awsome-config/icons/...")`, tinted with `text_color`. |
| R4.9 | N/A | | Reference only. |
| R5.1 | PASS | main.js:197, 201, 204, 1022 | Actions go through `run(...)`. |
| R5.2 | manual | main.js:1022 | `run("app.settings")` with no args (`app.settings {section?}`, AGENTS.md:705). Others pass the action's own args. |
| R5.3 | manual | main.js:203-204 | Arg name comes from `commands()`. |
| R5.4 | manual | | No target ids. |
| R5.5 | N/A | | Not a terminal menu. |
| R5.6 | PASS | main.js:85-86 | Command filter `awsome-config.` and `cap:` prefix. |
| R5.7 | PASS | mod.json | No palette entry. |
| R5.8 | N/A | mod.json | No `focusable`; keyboard comes from `focus_handle` (dialog). |
| R5.9 | PASS | main.js:76-77, 1057 | `focus_handle` in `init`, `track_focus` in `render`, `.focus()` called. |
| R5.10 | PASS | main.js:635-643 | Text states handled through `focus` / `blur` events. |
| R5.11 | FAIL | main.js:170-186; live `~/.config/herdr-app/keys.json` `mod:awsome-config` | The CAPTURE section binds every key bound elsewhere, including plain ctrl letters (`ctrl-g`, `ctrl-s`, `ctrl-v` in the live file). The rule: do not bind plain ctrl+letters without the person asking. |
| R5.12 | PASS | main.js:34 | Section `mod:awsome-config`. |
| R5.13 | FAIL | main.js:165, 170-186 | `load()` rewrites the person's keys.json on every poll when the set differs. Not asked for; conflicts with the "keys are settled" rule and "ask before replacing a key". Key settings do warn (main.js:229-239). |
| R5.14 | N/A | | |
| R6.1 | PASS | main.js:191 | Reads Herdr's `shared("layout")`; writes none. |
| R6.2 | manual | | Reference. |
| R6.3 | manual | | Reference. |
| R6.4 | PASS | main.js:191 | Reads only Herdr's `layout` key. |
| R6.5 | PASS | main.js:10, 28 | Imports only `./model.js`, `./shell.js`. |
| R6.6 | N/A | | No localStorage. |
| R6.7 | N/A | | |
| R7.1 | PASS | main.js:408 | Reads `props().overlay`. |
| R7.2 | PASS | main.js:409 | `closeOverlay(props().overlay)`. |
| R7.3 | manual | main.js:1073-1075 | The mod takes Esc itself (and cancels recording first, main.js:1063-1067). Herdr would also close the dialog. |
| R7.4 | N/A | mod.json | Herdr's default frame. |
| R7.5 | N/A | | Dialog, not a window. |
| R7.6 | N/A | main.js:252, 283 | Dialog is not draggable; `stop_propagation` present anyway. |
| R7.7 | N/A | | No `notify`. |
| R7.8 | N/A | | |
| R7.9 | N/A | | |
| R7.10 | N/A | | |
| R8.1 | PASS | (grep) | No hex literals. |
| R8.2 | PASS | | Theme names only. |
| R8.3 | PASS | main.js:1005, 1061 | `chrome`, `popover`. |
| R8.4 | PASS | | All tokens used are on the list. Note: `accent_foreground` (main.js:448, 806) is missing from the MOD-STANDARDS R8.4 list but is in `herdr.d.ts:343`. |
| R8.5 | manual | main.js:50-52 | Sizes in px, as designed. |
| R8.6 | manual | | |
| R8.7 | N/A | | |
| R9.1 | N/A | | No localStorage. |
| R9.2 | PASS | main.js:294-300 | JSON reads in `try`. |
| R9.3 | FAIL | main.js:106-107, 138, 313-316, 361-373 | Writes the kept copies and `displaced-keys.json` under `~/.config/herdr-mods/awsome-config`, outside `~/.config/herdr-app`. Rule: write under `~/.config/herdr-app` (AGENTS.md:1281 for fs/promises). The design comment at main.js:4-5 says this is deliberate. |
| R9.4 | FAIL | same | Mod state is not under `~/.config/herdr-app` (same cause). |
| R9.5 | manual | main.js:1-6 | Values stay in each mod's `mod.json` settings (CLAUDE.md rule 3). |
| R10.1 | manual | main.js:155 | The poll reads `layout()` every tick, and render also reads it (main.js:823). Whether a layout change redraws the mod without the poll is not confirmed. |
| R10.2 | FAIL | main.js:56, 98 | 3 s polling where `watchFolder` is available and the data changes rarely. |
| R10.3 | PASS | main.js:100 | Notifies only on change. |
| R10.4 | FAIL | main.js:112, 314, 371 | `exec` called without `cwd` and without `timeout` (default 30 s). |
| R10.5 | N/A | | No status scan. |
| R10.6 | PASS | main.js:831-878 | About 30 rows on the Installed page. |
| R11.1 | PASS | folder | `main.js`, `model.js`, `shell.js`, `icons/`, `mod.json`, `mod.schema.json`. |
| R11.2 | PASS | mod.json | `"place": "none"`. |
| R11.3 | N/A | | `place` is none. |
| R11.4 | manual | | Not run by this audit. |
| R11.5 | manual | | Not run. |
| R11.6 | manual | main.js (1110 lines) | Four jobs in one file (see item 8). |
| R11.7 | manual | | |
| R11.8 | PASS | | Not a shipped mod. |
| R11.9 | PASS | folder | Ships a copy of `gpui-kit.d.ts` (827 KB) in the folder; not edited. |
| R11.10 | manual | | |
| R12.1 | PASS | (grep) | No `document`, `require(`, `setTimeout`. |
| R12.2 | PASS | main.js:1055-1109 | Draws only inside its overlay. |
| R12.3 | N/A | | Own mod. Runs PowerShell and writes files (for the record). |
| R12.4 | PASS | (grep) | No `process.run`. |
| R12.5 | PASS | shell.js:12-25 | Local only, no `on:`. |
| R12.6 | N/A | | |
| R12.7 | N/A | | |
| R12.8 | manual | | |

## 3. Timers

| Location | Interval | What it does | Class | Runs while dialog closed? | Pauses when window hidden (R3.5)? |
|---|---|---|---|---|---|
| main.js:98-102 | 3000 ms (POLL_MS main.js:56) | `load()`: spawns the mod listing (`powershell.exe` on Windows, `/bin/sh` `ls` elsewhere, shell.js:12-25); reads `mod.json`, `mod.schema.json` and the kept copy for each mod folder (2-3 reads each); reads `installed.json`, `keys.json`, runs `ensureCapture` (reads keys.json again). Notifies only if something changed. | (b) external-data gate: the files are on disk, and `watchFolder` could replace the poll | No, per static reading: no layout block names the mod (`config/layouts/` has none) and `mod.open` opens it as an overlay (`config/keys.merge.json:3`), so the copy and its timer go when `closeOverlay` runs (main.js:409). Not verified at runtime. | **No.** The timer has no `window()?.visible` check, so while the dialog stays open with the window hidden, it spawns PowerShell every 3 s. |

The spawn is the cost: REQUIREMENTS 4.0 records 160-250 ms of PowerShell per start on Windows. At one spawn per 3 s that is roughly 5-8% of one core while the dialog is open (estimate from that figure, not measured here). The poll is not reentrant: if a listing takes longer than 3 s, `load()` calls overlap.

## 4. Render-path side effects, module scope, kept cx

- **Render-path writes:** main.js:651-655 (`textBox`) calls `box.state.set_value`, sets `box.shown`, and deletes `this.notes[id]` inside `render`. Move it to `load()` / `makeInputs()`.
- **Module scope (R1.2/R1.3):** main.js:34-60 (constants, `S`, `UI`, `I`), model.js:13-17 (constants, pure functions), shell.js:10 (`psQuote`). No mutable state, no `globalThis`. PASS.
- **Kept cx (R1.6):** no `cx` is stored on `this`. Callbacks take their own `cx` (main.js:70, 98-100, 635-643). Spawn tasks use the spawn's `cx` (main.js:83-101, 325-354, 398-404). PASS.

## 5. Boundary (REQUIREMENTS 4.0) and duplication

**Boundary.** Under 4.0 this is a 服务 / settings mod: it edits each mod's own `mod.json` settings, which is allowed ("config 只是编辑它们的界面"). Gaps:
1. It writes Herdr's `keys.json` on its own (`ensureCapture`, main.js:170-186, every load), not only when the person changes a key (see R5.13).
2. Its state lives outside herdr-app (`~/.config/herdr-mods/awsome-config`, main.js:106, 361), against R9.3/R9.4.
3. It knows about Herdr's `installed.json` and "Herdr's" mods (main.js:153, 880-882). That is a read of Herdr's own data and is acceptable.

**Duplication outside SHARED (`scripts/ui-check.py:20`):**
- model.js and shell.js are unique to this mod. Not on the SHARED list, and not copied anywhere in the repo (checked by md5).
- Key-caption logic exists three times: `keyCaps` / `keyParts` (main.js:36-45), `keyFor` (mods/awsome-menu/menu.js:74-80), and `hint()` (mods/awsome-statusline/main.js:88-95, itself a copy of Herdr's workspace-status). Candidate for one pure module.
- Setting-value parsing exists twice: `duration()` / `size()` (mods/awsome-menu/settings.js:11-23) and `DURATION` / `SIZE` / `parseInput` (model.js:14-15, 182-191). Not identical; candidate to share.

## 6. Top refactor items (ordered: performance, then correctness, then structure)

1. **[perf, M] Replace the 3 s poll with events.** main.js:98, shell.js:12-25, main.js:116-150. Use `watchFolder(\`${appHome()}/mods\`)` and `watchFolder(appHome())` in the R4.2 loop and reload on change. The listing needs folder names: check whether `fs/promises` `readdir` is available (AGENTS.md:1281 says it reads the home folder), which would also remove PowerShell. Add a single-flight guard to `load()`. Rules R3.2, R3.5, R4.2, R10.2, R10.4. Effort M.
2. **[perf, S] Move the textBox sync out of render.** main.js:651-655 into `load()`/`makeInputs()`. Rule R2.1 (render purity; manual). Effort S.
3. **[correctness, S] Guard init and writes with `checking()`.** main.js:83-101 (spawns), 165 (`ensureCapture`), 185, 316, 333, 366, 373 (writes). Rule R1.13 (herdr.d.ts:25).
4. **[correctness/rule, M] Stop rewriting the person's keys.json on every load.** main.js:170-186, live file has 79 CAPTURE entries including `ctrl-g`, `ctrl-s`, `ctrl-v`. Either write the CAPTURE section only while the dialog is open and remove it on close (needs the close hook, item 5), or ask the person first. Rules R5.11, R5.13.
5. **[correctness, S] Rename `close()` to `dismiss()`.** main.js:407-410, 1075, 1022. The name clashes with Herdr's `async close(cx)` cleanup hook (herdr.d.ts:492). Rule R1.8.
6. **[boundary, S] Move kept copies under herdr-app.** main.js:106, 361: use `${appHome()}/data/awsome-config/`, or ask the person for an exception. Rules R9.3, R9.4.
7. **[perf, S] Pass `timeout` and `cwd` to every exec.** main.js:112, 314, 371. Rule R10.4.
8. **[structure, L] Split main.js (1110 lines).** Settings page, Installed page, shortcut recorder, dropdown/stepper into `views/` files, as awsome-sidebar does. Rule R11.6 (manual).

## Summary

- Rules: 108. PASS 43, FAIL 10, N/A 34, manual 21. FAILs: R1.8, R1.13, R3.2, R3.5, R5.11, R5.13, R9.3, R9.4, R10.2, R10.4.
- Timers: 1 (`cx.timer.every`, main.js:98, 3 s, classification (b), no visibility check, spawns PowerShell each tick).
- Top 3: (1) event-driven file watch instead of the 3 s spawn poll; (2) keys.json is rewritten automatically (ctrl-g/s/v captured); (3) `checking()` guard missing plus `close()` clash with the cleanup hook.
