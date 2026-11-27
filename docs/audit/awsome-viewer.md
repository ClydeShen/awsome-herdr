> 原始审计记录（英文，haiku 子代理 2026-11-28 生成，Opus 抽查）。汇总、优先级和已核实 / 不采纳的结论见 `docs/BASELINE.md`。

> 2026-11-28 更正（Opus 核实代码）：第 4 项"着色每 16 毫秒重绘"不成立。`colorStep` 按字符预算分步，只在一个任务完成时 `notify`；16 毫秒只是下一步的定时器，不是重绘。见 `docs/BASELINE.md` P1-4。

# Audit: awsome-viewer (read-only)

Date: 2026-11-28. Mod: `mods/awsome-viewer`. Standards: `docs/MOD-STANDARDS.md` (R1.1-R12.8), `docs/REQUIREMENTS.md` section 4.0 (rows B1-B5 and P1-P8 below). Reference: `herdr-app/defaults/AGENTS.md` and `~\.config\herdr-app\{AGENTS.md,herdr.d.ts,gpui-kit.d.ts}`.

No repository file was modified. Nothing was run in Herdr. Every finding below comes from reading the code and grepping it.

## Key finding that changes the picture

The shipped layout creates only two kinds of copies of this mod:

- `config/layouts/awsome.json:143-145`: `"mod": "awsome-viewer"` with `"mode": "slot"` (the preview column).
- `actions/open.js:74`: `tab.new` with `props: { mode: "viewer", ... }` (every file tab).

`main.js:157` (`initSidebar`) runs only for `mode` "sidebar" (`main.js:91`, the fall-through of `init`), and `mode` "menu" is created only by `views/tree.js:51`, which itself is sidebar code. So **every sidebar-mode branch, timer and file in the viewer is unreachable in the layout**. This is the "unused tree" the README (Known rough edges, line 73) describes, but it is larger than the tree: it also includes the code that feeds the viewer's own "Open in" menu (see section 7, item D1). Those statements follow from the code. They were not checked live.

---

## 1. Metrics

| Metric | Value |
|---|---|
| `.js` files (excluding `gpui-kit.d.ts`) | 31 |
| Total lines of those files | 6,052 |
| Largest 5 | `views/viewer.js` 1,545; `syntax.js` 472; `files/edits.js` 462; `files/model.js` 413; `main.js` 404 |
| `cx.timer.every(` | 4 (`main.js:114`, `:149`, `:191`, `:201`) |
| `cx.timer.after(` | 5 (`actions/agents.js:92`, `files/file-icons.js:39`, `files/reads.js:307`, `views/viewer.js:962`, `:1311`) |
| `setShared(` | 34 call sites |
| `exec(` | 16 real calls (34 grep hits; the other 18 are RegExp `.exec(` calls in `files/model.js`, `settings.js`, `syntax.js`, `views/viewer.js`) |
| `watchFolder(` | 2 (`files/reads.js:280`, `files/file-icons.js:37`) |
| `nextCommand(` | 2 (`main.js:119`, `main.js:206`) |
| `run(` | 15 |
| Dormant (sidebar-only) JS, lines | about 1,300 (section 7) |

Dormant files cited: `views/tree.js` 266, `files/reads.js` 356, `actions/agents.js` 155, `views/keys.js` 108, `views/context-menu.js` 109, `views/filter.js` 100, `files/filter.js` 93, `views/tools.js` 58.

---

## 2. Rule table

Status key: PASS, FAIL, N/A, manual (cannot be judged from code). Evidence is `file:line`.

### 2a. MOD-STANDARDS.md R1.x to R12.x (108 rules)

#### 1 Lifecycle and module scope

| ID | Status | Evidence | Note |
|---|---|---|---|
| R1.1 | PASS | `main.js:61` `class AwsomeViewer extends View`; `main.js:404` `export default AwsomeViewer;` | The literal grep in the Check does not match: class and export are on separate lines. Semantics are met. |
| R1.2 | FAIL | `main.js:57` `let cleanupWorker = null`; `main.js:58-59` `const cacheOwners = new Set()`, `cleanupProtectedOwners = new Set()`; `files/file-icons.js:9` `let table = null` | Mutable module-scope state. The first three are used across copies on purpose (cleanup coordination). |
| R1.3 | PASS | grep `globalThis` = 0 hits | |
| R1.4 | PASS | grep `^await` / `^const .*= await` = 0 hits | |
| R1.5 | FAIL | `main.js:57-59` (read and written by copy methods `main.js:230`, `:234-235`, `:281-282`, `:322`, `:333`, `:346`) | Per-copy coordination lives in module scope. |
| R1.6 | manual | Only `cx.focus_handle()` results are stored: `main.js:70`, `:83`, `:109`, `:182`. Callbacks take their own `cx` (`viewer.js:962-964`, `:1311-1315`). | Nothing stores a `cx` for later use. |
| R1.7 | manual | | |
| R1.8 | FAIL | `main.js:216` `async close()` takes no `cx`; grep `close(cx)` = 0 hits | Optional `close(cx)` is declared without its parameter. |
| R1.9 | FAIL | `main.js:216-243`: `await this.draftWork(...writeDraft...)` (`:225`), `await this.dropCopies(copies)` (`:238`, which runs `exec` with `timeout: 10000`, `viewer.js:1046`) | Close awaits file writes and process spawns, so it cannot be guaranteed within 250 ms. |
| R1.10 | manual | | |
| R1.11 | manual | | |
| R1.12 | manual | | Trusted code. |
| R1.13 | PASS | `main.js:79-82` returns on `checking()` before `initViewer` and `initSidebar` side effects | |

#### 2 Rendering and live data

| ID | Status | Evidence | Note |
|---|---|---|---|
| R2.1 | manual | `main.js:380-385` (`render`) | |
| R2.2 | FAIL | `main.js:114` `cx.timer.every(SYNC_MS, syncViewer)` calls `claimTab` (`viewer.js:115-146`: `focused()` at `:123`, `panes()` at `:124`) and `slotShown` (`viewer.js:111`: `spaces()`, `layout()`) every 300 ms; `zoom.js:38` `focused()` via `zoomStillFits` | Live Herdr data is polled. |
| R2.3 | manual | 23 `cx.spawn` sites. Examples: `viewer.js:434-446` notifies on success; `main.js:186` (`pruneDrafts`) and `main.js:283` (cleanup) change no visible state and do not notify | |
| R2.4 | PASS | `viewer.js:5` imports `focused, layout, panes, spaces, theme`; used at `viewer.js:111`, `:124`, `:761` | |
| R2.5 | PASS | No `exec(` inside `render` or `viewerView` tree. `exec` sits in spawns and timers (`viewer.js:199`, `:1046`, `:1065`, `:1162`, `:1178`). | |
| R2.6 | FAIL | `setAgentOrder` not present (grep 0). Agents are listed: `actions/agents.js:14`, `:37`, `:52` | The agent listing is dormant (section 7), but the rule applies to the code. |
| R2.7 | PASS | `views/ask.js:73` `.on_size_change(...)` on the root `div()` | The root has no `.id("root")`; the rule's example uses one. |
| R2.8 | manual | `views/viewer.js:856` `v_virtual_list`, inside `flex_1().min_h(0)` chain (`:867-888`) | Needs a `herdr-app check` screenshot. |
| R2.9 | manual | `views/ask.js:74` rounds sizes, mixes with no scroll values | |
| R2.10 | N/A | Only `ScrollHandle.new()` and `scroll_to_item` are used (`main.js:107`, `viewer.js:1207`) | No offset reads. |
| R2.11 | N/A | grep `setWindowTitle` = 0 | |

#### 3 Timers and animation

| ID | Status | Evidence | Note |
|---|---|---|---|
| R3.1 | PASS | grep `setTimeout\|setInterval` = 0 | |
| R3.2 | FAIL | `main.js:114` 300 ms; `main.js:149` 2 s file tick (default); `viewer.js:962` 16 ms chain; `main.js:191` 300 ms (dormant) | See section 3. |
| R3.3 | PASS | No `cx.timer.every` below 40 ms (literal check) | `viewer.js:962` is a 16 ms `after` chain. It is not animation, but it is a short timer. Counted under R3.2. |
| R3.4 | FAIL | `main.js:149-153` tick calls `readFile`, which ends with `cx.notify()` unconditionally at `viewer.js:287-288`, even when the file is unchanged | A 2 s tick repaints the whole window. The literal one-line grep in the Check finds nothing. |
| R3.5 | FAIL | No timer callback reads `window()?.visible` or `.active`. `main.js:150` only checks `slotShown()`. | Ticks keep running while the window is hidden. |
| R3.6 | PASS | All 13 `window()` uses are `window()?.` | |
| R3.7 | PASS | One-shot timers in use: `viewer.js:1311`, `actions/agents.js:92` | |
| R3.8 | N/A | No visibility or active check in timers (see R3.5) | |

#### 4 Files and watching

| ID | Status | Evidence | Note |
|---|---|---|---|
| R4.1 | PASS | `files/reads.js:273-275` returns when `on` is set; `files/file-icons.js:37` watches a local `appHome()` folder | |
| R4.2 | PASS | `files/reads.js:279-288` loop; `files/file-icons.js:35-42` loop | |
| R4.3 | FAIL | `files/file-icons.js:37` `await watchFolder(...)` keeps no handle and never calls `.cancel()`; per copy | `files/reads.js:133` and `main.js:231` do cancel. |
| R4.4 | manual | Each viewer copy holds one watch on the icon folder (`file-icons.js:37`) | N copies = N watches on the same folder. |
| R4.5 | manual | | |
| R4.6 | manual | | |
| R4.7 | N/A | The viewer polls files (`main.js:149`), not folders Herdr's Files watches | Reference only. |
| R4.8 | PASS | `main.js:87`, `views/viewer.js:78-80` (`mods/awsome-viewer/icons/*.svg`), `views/viewer.js:1110` `image(this.imageShown)` | |
| R4.9 | N/A | | |

#### 5 Commands, keys and focus

| ID | Status | Evidence | Note |
|---|---|---|---|
| R5.1 | PASS | `run(` 15 call sites, e.g. `actions/open.js:70`, `:86`, `:93-94`, `:118`, `:165-173`; `layout.hide`/`show` in `actions/zoom.js:21-30` | |
| R5.2 | manual | | |
| R5.3 | manual | | |
| R5.4 | manual | `actions/open.js:86` `id: open[1].tab` | |
| R5.5 | N/A | No terminal menu in the viewer | |
| R5.6 | PASS | `main.js:119`, `main.js:206`; closed copies skip at `main.js:120` | |
| R5.7 | N/A | `mod.json` has no `palette` | |
| R5.8 | PASS | `mod.json:6` `"focusable": true`; `main.js:122` handles `"focus"` | |
| R5.9 | PASS | `main.js:70`, `:83`, `:109`, `:182` `this.x = cx.focus_handle()`; `views/viewer.js:568` `track_focus`; `:571` `.focus()` | |
| R5.10 | manual | `.focus()` at `views/viewer.js:556-557`, `:650`, `:679`; no `.blur()`; `closeLineBar` releases the input at `:686` and returns focus at `:688` | |
| R5.11 | N/A | No `keys.json` in the mod. Bindings live in `config/keys.merge.json:14-29` (ctrl-s, ctrl-g, ctrl-j, ctrl-l, ...), which the user has settled. | |
| R5.12 | N/A | No `keys.json` in the mod; `mod:awsome-viewer` section is in `config/keys.merge.json:14` | |
| R5.13 | N/A | | |
| R5.14 | N/A | | |

#### 6 Shared state and talking between mods

| ID | Status | Evidence | Note |
|---|---|---|---|
| R6.1 | PASS | 34 `setShared` sites, 45 `shared(` sites | |
| R6.2 | N/A | reference | |
| R6.3 | N/A | reference | |
| R6.4 | FAIL | `main.js:85-86` key `"mod-icons"`; `views/viewer.js:832-834` key `"pane-heads"`: neither is namespaced by mod. `actions/open.js:159-160` `awsome-changes.*` keys are namespaced to another mod. | |
| R6.5 | PASS | grep for imports from another mod folder = 0 | All `from "../..."` imports stay inside the mod. |
| R6.6 | N/A | `localStorage` only in `views/tools.js:11`, `:21` (dormant sidebar) | |
| R6.7 | FAIL | No `setAgentOrder` | See R2.6. |

#### 7 Overlays, popups and dialogs

| ID | Status | Evidence | Note |
|---|---|---|---|
| R7.1 | PASS | `views/ask.js:37` `openOverlay({...})`; the new copy reads `props().overlay` at `views/ask.js:64` | |
| R7.2 | PASS | `views/ask.js:64` `closeOverlay(props().overlay)` | |
| R7.3 | manual | `views/ask.js:78` answers "cancel" on Escape in the dialog's own key handler; `main.js:218-219` handles Herdr's own close | |
| R7.4 | PASS | `views/ask.js:41` `frame: "none"`; `confirm.js:54` draws the rounded box | |
| R7.5 | N/A | No `kind: "window"` | |
| R7.6 | N/A | No window | `stop_propagation` at `views/viewer.js:722` is the line bar's own key handler. |
| R7.7 | PASS | `views/viewer.js:459`, `:521` `notify({ title, body, level })` | |
| R7.8 | N/A | | |
| R7.9 | N/A | | |
| R7.10 | N/A | No `link.js`; `followLink` (`views/viewer.js:1198`) is internal | |

#### 8 Theme and look

| ID | Status | Evidence | Note |
|---|---|---|---|
| R8.1 | PASS | Only hex literal: `views/tree.js:15` `"#00000000"` (transparent, theme-independent; dormant) | |
| R8.2 | manual | | |
| R8.3 | PASS | `views/viewer.js:1488` `t.background`, `:1478` | |
| R8.4 | PASS | Tokens used: `dim, foreground, border, hover, ansi1-6, input, raised, background, muted, accent, selected, popover, blocked`. All in the official list. `t.from`/`t.to` are regex fields in `files/edits.js:47`, not theme. | |
| R8.5 | manual | | |
| R8.6 | manual | `views/ui.js:16` `codeSize = () => settings().font_size` | Zoom not referenced directly. |
| R8.7 | FAIL | No `settings().dark`. Light/dark is inferred from background: `views/viewer.js:816` `isLight(theme().background)`; `files/file-icons.js:56` comment says Herdr's settings say nothing about light or dark. `~\.config\herdr-app\AGENTS.md:1207` says `settings()` has `dark`. | The file-icons comment conflicts with AGENTS. |

#### 9 Settings and storage

| ID | Status | Evidence | Note |
|---|---|---|---|
| R9.1 | N/A | `localStorage` only in dormant `views/tools.js:11`, `:21` | |
| R9.2 | N/A | `views/tools.js:11` reads a boolean inside `try` | |
| R9.3 | PASS | `files/drafts.js:4-5` imports `fs/promises`; writes under `appHome()/data/awsome-viewer/drafts` (`drafts.js:9`) | |
| R9.4 | N/A | | |
| R9.5 | manual | Mod settings come from `mod.json` through `settings.js:52-61`. Herdr `settings()` is used only for font (`views/ui.js:14`, `:16`). | |

#### 10 Performance

| ID | Status | Evidence | Note |
|---|---|---|---|
| R10.1 | FAIL | See R2.2 (`main.js:114`, `views/viewer.js:111`, `:123-124`) | |
| R10.2 | FAIL | 300 ms (`main.js:114`), 2 s default file tick (`main.js:149`), 16 ms (`viewer.js:962`) | |
| R10.3 | FAIL | `views/viewer.js:288` unconditional `cx.notify()` on every 2 s tick | See R3.4. |
| R10.4 | FAIL | `exec` without `timeout` (default 30 s applies): `actions/outside.js:44`, `:49`, `:91`; `main.js:317`; `views/viewer.js:1162`. `exec` without `cwd` and `timeout`: `files/reads.js:66`, `:70`. | |
| R10.5 | FAIL | `views/viewer.js:199-201` `git status` runs with `--no-optional-locks` but without `-c core.fsmonitor=false` | `files/reads.js:251-264` does it right. |
| R10.6 | PASS | `ScrollHandle` `track_scroll` (`views/viewer.js:1362`); `v_virtual_list` for changed lines (`:856`) | The Markdown preview renders every block (`:1367`) inside a `ScrollHandle`. |

#### 11 Structure and size of a mod

| ID | Status | Evidence | Note |
|---|---|---|---|
| R11.1 | PASS | `main.js` plus `mod.json`, `settings.js`, `views/`, `files/`, `actions/`, `icons/` | |
| R11.2 | PASS | `mod.json:4` `"place": "none"` | |
| R11.3 | N/A | `place` is `none` | |
| R11.4 | manual | | |
| R11.5 | manual | | |
| R11.6 | FAIL | `main.js:1-4` header: "One class plays three roles" (sidebar, viewer, menu) plus the dialog | One mod, several ideas, and the viewer's own file tree. |
| R11.7 | manual | `actions/open.js:159-160` writes another mod's keys (see B2) | |
| R11.8 | N/A | Own mod, not shipped by Herdr | |
| R11.9 | manual | Mod folder carries `gpui-kit.d.ts` (md5 `51832e87`), which differs from `~\.config\herdr-app\gpui-kit.d.ts` (md5 `57738d29`). Not edited by any code. | |
| R11.10 | manual | | |

#### 12 Anything else the guide insists on

| ID | Status | Evidence | Note |
|---|---|---|---|
| R12.1 | PASS | grep `document\.\|require(\|setTimeout\|setInterval` = 0 | |
| R12.2 | PASS | Draws in its own block (`views/viewer.js:1476-1544`); dialog via `openOverlay` (`views/ask.js:37`) | |
| R12.3 | N/A | Own mod. For information: 16 `exec` calls, 0 `fetch(` calls. `hc` only in dormant `actions/agents.js`. | |
| R12.4 | PASS | grep `process\.run` = 0 | |
| R12.5 | PASS | `on:` passed to `exec` for remote files: `views/viewer.js:199`, `files/reads.js:23`, `:47`, `:66` | |
| R12.6 | N/A | | |
| R12.7 | N/A | No `link.js`, no `link_handlers` | |
| R12.8 | manual | Stale `gpui-kit.d.ts` copy in the mod folder (see R11.9) | |

### 2b. REQUIREMENTS.md section 4.0 (mod boundary and performance budget)

| ID | Status | Evidence | Note |
|---|---|---|---|
| B1 Self-sufficient | FAIL | `views/viewer.js:1397` reads `foundEditors()` (key `awsome-viewer.editors`). Only writer: `actions/outside.js:53`, called from `initSidebar` (`main.js:199`). The layout never creates a sidebar copy (section 7, D1). | "Open in" depends on a copy that is never created. |
| B2 One writer per key | FAIL | `actions/open.js:159-160` writes `awsome-changes.selection` and `awsome-changes.diff-tabs`; `views/viewer.js:382` clears `awsome-statusline.click` (owned by statusline). Cross-mod: `awsome-filetree/main.js:575` also writes `awsome-viewer.viewers`, and `:537` writes `awsome-viewer.slot`. | The viewer's own `awsome-viewer.viewers` and `.slot` are written by two mods. |
| B3 Decorations optional | PASS | `views/viewer.js:816-821` falls back to the mod's own `icons/file.svg` when Awsome Icons is absent | |
| B4 Byte-identical copies only for pure code | FAIL | `confirm.js` (identical in 4 mods: changes, filetree, menu, viewer) is UI, not pure. `files/file-icons.js` (identical in 4 mods) holds state: `let table` (`:9`) and a watch loop (`:35-42`). | `settings.js`, `syntax.js`, `git-status.js` are pure and pass. |
| B5 Shared state only for low-frequency intents | FAIL | `views/viewer.js:325-326` puts `cursorText()` into the status items; `writeStatus` (`:371-375`) writes `awsome-statusline.items` every time the cursor moves | Keystroke-rate writes redraw every mod. |
| P1 Hidden copies | FAIL | `main.js:114`, `:149`, `views/viewer.js:962` keep running; no `window()?.visible` gate | |
| P2 Timers at least 1 s unless driving UI | FAIL | `main.js:114` 300 ms (partly drives UI: status bar, slot frame); `views/viewer.js:962` 16 ms (not UI) | |
| P3 Compare before acting | FAIL | `main.js:149-153` plus `views/viewer.js:220-288`: every tick reads the whole file (`:230`) and notifies (`:288`) before comparing | `readHunks` does compare (`viewer.js:210`). |
| P4 setShared only when changed | FAIL | `main.js:85-88` writes `mod-icons` on every copy start, unconditionally; `views/ask.js:74` writes on every size change; `views/viewer.js:374` per cursor move (B5) | `viewer.js:833` compares; `writeStatus` compares. |
| P5 Process spawns | PASS | Default path has no periodic spawn. `readHunks` spawns only when `gutterOn` (default off, `main.js:42`). | Windows PowerShell spawns (`files/shell/windows.js`) occur on close and on overflow sweeps only. |
| P6 One Git read in flight | PASS | `views/viewer.js:195` `this.diffing` guard, per copy | Dormant `files/reads.js:156` returns early and drops a change that arrives mid-read. |
| P7 Optimistic UI | manual | | |
| P8 Normalise watcher paths | N/A | Only the icon folder is watched; no event paths are used | |

Section 4.0 totals: 3 PASS, 8 FAIL, 1 manual, 1 N/A (13 rows).

---

### Totals

Standards R1.x-R12.x (108 rules): **PASS 36, FAIL 19, N/A 27, manual 26**.
Section 4.0 (13 rows): **PASS 3, FAIL 8, manual 1, N/A 1**.

Failing standards rules: R1.2, R1.5, R1.8, R1.9, R2.2, R2.6, R3.2, R3.4, R3.5, R4.3, R6.4, R6.7, R8.7, R10.1, R10.2, R10.3, R10.4, R10.5, R11.6.

---

## 3. Timers

Nine call sites. Classes: (a) follows Herdr live data (should be render-driven, R2.2); (b) gate for external data (files, Git, network) like `refreshIfDue`; (c) clock or relative time; (d) animation (forbidden, R3.3); (e) one-shot. Live means "runs in the shipped layout".

| # | Location | Interval | Callback | Class | Live? | Pauses when hidden (R3.5)? |
|---|---|---|---|---|---|---|
| T1 | `main.js:114` | 300 ms | `syncViewer`: `syncSlotFrame`, `retryCleanup`, `takeAnswer`, `takeStatusClick`, `keepDraft` (disk write each 1 s while dirty), `syncStatus`, `claimTab` (`focused`, `panes`, `spaces`), `readFile` only when the path changed, `publishHead`, `colorStep` | (a) plus (b) mixed | Yes, every viewer and slot copy | No |
| T2 | `main.js:149` | `max(500, refresh.file)`, default 2 s | `readFile` (whole-file read every tick, no compare) and `readHunks` (git only when `gutterOn`). Skips only when slot is not shown (`:150`). | (b) | Yes | No |
| T3 | `views/viewer.js:962` | 16 ms, chained `after` | `colorStep`: tokenizes up to 4,000 chars per tick until the file is coloured (`COLOR_CHARS`, `:58`) | Closest to (d): a 60 Hz work loop, not an animation | Yes, while colouring | No |
| T4 | `views/viewer.js:1311` | 1.5 s, `after` | Clears the "Copied" label | (e) | Yes | n/a |
| T5 | `files/file-icons.js:39` | 10 s, `after`, only in the `catch` of `watchFolder` | Retry when the icon folder cannot be watched | (b) fallback, (e) per loop | Yes, per copy | No |
| T6 | `main.js:191` | 300 ms | `follow`: `placeKey` (`focused`, `panes`, `spaces`), `refresh`, `pruneViewers`, `syncCompose` | (a) | No (sidebar only) | No |
| T7 | `main.js:201` | `max(1000, refresh.tree)`, default 10 s | `refresh`: folder reads, Git status | (b) | No (sidebar only) | No |
| T8 | `files/reads.js:307` | at most 5 s, `after` | Re-index the filter list | (b) one-shot | No (sidebar only) | n/a |
| T9 | `actions/agents.js:92` | 5 s, `after` | Clears a notice | (e) | No (sidebar only) | n/a |

Notes:
- T1 and T2 are per viewer copy. Two timers per open file tab while the window is hidden.
- REQUIREMENTS 4.0 measured the viewer's 300 ms tick at about 0.39 ms per call and its 2 s read tick at about 0.22 ms per call. Those figures are the repo's own measurements (on Windows, idle), not re-measured here.

---

## 4. Render-path side effects

`render()` (`main.js:380-385`) calls `viewerView` (`views/viewer.js:1476`) in the layout. Following the calls one level:

No `exec(`, `setShared(`, `run(`, `notify(`, `writeTextFile` or file write is called synchronously during `render`. `InputState.new` and `EditorState.new` are not called in the render path (`views/viewer.js:656` runs from an event, `:765` runs from `newCode`, which is called from spawns at `:285` and `:516`).

State mutated during render (the render cannot run these twice safely, but they are idempotent):

- `views/viewer.js:913-927` `lineRuns`: writes `this.runs`, `this.runsFor`, `this.runsPath` and queues a colouring job through `colorLater` (`:921`, `:930`).
- `views/viewer.js:1274-1281` `previewCode`: writes `block.queued = true` and calls `colorLater` (`:1277`).
- `views/viewer.js:900-906` `fileLines`: writes `this.linesOf`, `this.lines`.
- `views/viewer.js:1124-1131` `previewBlocks`: writes `this.blocksOf`, `this.blocks` (parses Markdown on change).
- `views/ask.js:73-74`: `setShared("awsome-viewer.rendered", ...)` inside `on_size_change`. Herdr calls this during layout, not in `render`. It writes on every size change with a new timestamp.

Hot-path check: `viewerActions` (`:1394-1474`) calls `foundEditors()` and `this.chooser` (`actions/menus.js:5`, which builds a `Select`). No side effects there.

---

## 5. Module scope state

| Location | Kind | Used as | Verdict |
|---|---|---|---|
| `main.js:57` | `let cleanupWorker = null` | Per-cleanup owner lock, written in `main.js:230`, `:282`, `:301` | Per-copy state at module scope (R1.2, R1.5) |
| `main.js:58` | `const cacheOwners = new Set()` | Viewer IDs that own cache copies; `main.js:96`, `:234`, `:261`, `:276`, `:275` | Same |
| `main.js:59` | `const cleanupProtectedOwners = new Set()` | Owners protected during a sweep; `main.js:235`, `:322`, `:333`, `:346` | Same |
| `files/file-icons.js:9` | `let table = null` | Icon table cache, reset on `reread` | Shared cache (acceptable in intent, but R1.2 literal FAIL) |
| `files/comments.js:35` | `const TABLE = new Map()` | Built once at load, read-only | OK |
| `main.js:38` | `DEFAULT_SETTINGS` | Read-only | OK |
| `syntax.js:8-56` and others | `new Set(...)` constants | Read-only | OK |

No `globalThis` write (R1.3 PASS). No top-level `await` (R1.4 PASS).

---

## 6. Kept cx

No `cx` is stored on `this`. The four `this.*Focus = cx.focus_handle()` assignments (`main.js:70`, `:83`, `:109`, `:182`) store a focus handle, not `cx`. Every callback takes its own `cx` (for example `views/viewer.js:962-965` `(cx) => { this.colorQueued = false; this.colorStep(cx); }`, and `views/ask.js:55` passes the current `cx` to `asking.then`). `close()` (`main.js:216`) uses no `cx` at all. No `cx` is used after an `await` outside its own spawn (checked: `viewer.js:434-446`, `:197-214`, `:1160-1168`, `:1175-1192`).

---

## 7. Dead or out-of-boundary code

### D1. Dead in the shipped layout (sidebar copies are never created)

Evidence: `config/layouts/awsome.json:143-145` creates only `mode: "slot"`; `actions/open.js:74` creates only `mode: "viewer"`. `main.js:157` `initSidebar` therefore never runs. Grep confirms the callers:

| File | Lines | Why dead | Owner per REQUIREMENTS 4.0 |
|---|---|---|---|
| `views/tree.js` | 266 | Reached only through `sidebarView` (`main.js:384`), which only a sidebar copy renders; imports `actions/agents.js` | awsome-filetree |
| `views/filter.js` | 100 | Filter UI, called only from tree/keys/main sidebar paths | awsome-filetree |
| `views/keys.js` | 108 | Tree keyboard, only from `tree.js` and `filter.js` | awsome-filetree |
| `views/tools.js` | 58 | Dotfiles and collapse buttons, only from sidebar | awsome-filetree |
| `views/context-menu.js` | 109 | `menuView` is reached only from `main.js:382` (mode "menu"), which only `tree.js:51` creates | awsome-filetree |
| `files/reads.js` | 356 | `refresh`, `ensureIndex`, `watch`, `loadMarks`, `allocateEntries`, `location`; called only from sidebar paths in `main.js` (`:187`, `:201`, `:207`, `:370` reach `refresh`/`ensureIndex`) and `tree.js`. (`readFile` is not here; it is in `viewer.js:220`.) | awsome-filetree |
| `files/filter.js` | 93 | Index for the filter, called from `reads.js` and `views/filter.js` | awsome-filetree |
| `actions/agents.js` | 155 | Whole file: sends to agents and lists them. Imported only by `main.js`, `tree.js`, `context-menu.js` | awsome-sidebar (agents) |
| `actions/outside.js` | 63-86 (`findAwsomeChanges`, `findNewAgents`), 39-56 (`findEditors`), 58-60 (`shareFileManager`) | Called only from `main.js:188-200`, `:373` (sidebar init and follow) | Feeds the viewer; see D2 |
| `actions/outside.js` | 104-114 (`reveal`, `openFolder`), `openWithDefault` (100-102) | Called only from `context-menu.js` and `tree.js` | awsome-filetree |
| `actions/open.js` | `keepFile` (104-109), `showDiff` (143-175), `pruneViewers` (56-61) | `keepFile`, `showDiff`: only `tree.js` and `context-menu.js`. `pruneViewers`: only `follow` (`main.js:376`). | awsome-filetree / awsome-changes |
| `files/shell.js` picks | `pickListing`, `pickIndex`, `pickReveal`, `pickOwnFileManager`, `pickOpenWithDefault`, `pickDetectEditors`, `revealError` | Only from `reads.js` and `outside.js` (dormant) | awsome-filetree |
| `views/ui.js` | `Badge`, `Chevron`, `Panel`, `PanelHeader`, `TextBox`, `SPIN_MS` | Only used by `views/tree.js` (or nothing) | awsome-filetree |
| `files/model.js` | `folderMark` (tree only), `parseStatus` (reads only), `sortEntries` (reads only), `TOTAL_ROWS`/`PER_FOLDER` (reads and tree), `markKey` (reads and tree) | Only by dormant sidebar | awsome-filetree |
| `git-status.js` | `gitColor` | Only `tree.js` | awsome-filetree |
| `main.js` | `157-211` `initSidebar`, `367-378` `follow`, `74-78` menu init, `380-384` sidebar and menu render branches, `186-200` sidebar init, `191` and `201` timers | Unreachable in layout | |

The README (Known rough edges, line 73) mentions only "its own file tree". The code shows the whole sidebar role is dead, not only the tree.

### D2. "Open in" and related state cannot be filled in the layout (correctness)

- `views/viewer.js:1397` reads `foundEditors()`. The only writer is `actions/outside.js:53`, reached only through `initSidebar` (`main.js:199`).
- `awsome-viewer.file-manager` (`outside.js:59`) and `awsome-viewer.has-changes` (`outside.js:68`) are also only written by sidebar init. `has-changes` is read only by dormant `context-menu.js:34`.
- `awsome-viewer.error` is written by `outside.js:92-93` (used by the viewer's Open in and reveal) but read only by dormant `views/tree.js:209`. An "Could not open it in X" message from the viewer is never shown.

By the code, the viewer's "Open in" menu is always empty in the shipped layout. This has not been confirmed live (no `herdr-app status`/`shared.json` check was run, since this is a read-only audit).

### D3. Out of the viewer's boundary (REQUIREMENTS 4.0)

- Viewer's file tree (above) belongs to awsome-filetree.
- `actions/open.js:155-163` (`showDiff`) writes awsome-changes' keys. Owner is awsome-changes.
- `views/viewer.js:382` clears a key owned by awsome-statusline.
- `files/reads.js:241-270` (dormant) runs a second `git status` read, duplicating awsome-filetree's and awsome-changes' reads. The viewer's own `readHunks` (`views/viewer.js:193-215`) is within 4.0 ("read Git, only read, changed lines").

### D4. Vendored code with no header

- `files/detect-indent.js` is a single minified line (`:3`) with no source or licence header. It is used at `views/viewer.js:52` and `:762`. Provenance is unknown; not judged further.

---

## 8. Duplication

| Duplicate | Viewer side | Other side | Byte-identical? | Note |
|---|---|---|---|---|
| `codeFont`, `codeSize` | `views/ui.js:14`, `:16` | `awsome-changes/views/ui.js:39`, `:41` | No (ui.js differs across changes, sidebar, tabs and viewer) | `views/ui.js` is not in `scripts/ui-check.py` `SHARED`, so C5 does not check it. Also `Badge`, `Icon`, `IconButton`, `Message`, `PaneButton`, `TEXT` exist in several copies. |
| `sortEntries` | `files/model.js:273-278` (`localeCompare`) | `awsome-filetree/util.js:70` (`collator.compare`) | No | Different comparators, so different order in principle. Viewer copy is dormant. |
| `parseStatus` (same name, same job: parse `git status -z`) | `files/model.js:286` | `awsome-filetree/gitread.js:18` | No | Different signatures. Viewer copy is dormant. |
| `expandTabs` | `files/model.js:324-338` (column tab stops) | `awsome-changes/git/model.js:137-141` (regex `padEnd`) | No | Two implementations of the same concept; may diverge. |
| `mod-icons` write | `main.js:85-88` | `awsome-changes/main.js:104-107` | n/a | Same pattern in several mods; key not namespaced (R6.4). |
| `pane-heads` write | `views/viewer.js:832-834` | `awsome-changes/views/diff.js:348-350`, `awsome-sidebar/views/agents.js:609` | n/a | Shared multi-writer map; not namespaced (R6.4). |
| `files/reads.js` (Git status read) | `files/reads.js:241-270` | `awsome-changes/git/reads.js` | No | Name-level overlap is none; purpose overlaps. |

Byte-identical copies that pass the C5 list (no action needed): `settings.js` (6 mods), `syntax.js` (2), `git-status.js` (3), `file-icons.js` (4), `confirm.js` (4). Note that `confirm.js` and `file-icons.js` fail section 4.0 rule B4 (section 2b).

---

## 9. Top 10 refactor items

Ordered: user-visible performance and smoothness first, then correctness, then structure. Effort: S (under half a day), M (1-2 days), L (more).

1. **Make the 2 s file tick do no work when nothing changed** (performance). `main.js:149-153`, `views/viewer.js:220-288`. Compare the file's mtime and size first (the mod may read stat through `fs/promises`, R9.3), read only on change, and drop the unconditional `cx.notify()` at `viewer.js:288`. Fixes R3.4, R10.3, R10.2, P3. Effort S.

2. **Stop viewer ticks while the window is hidden** (performance). Gate `main.js:114`, `:149` and the 16 ms chain (`viewer.js:962`) on `window()?.visible`, and keep the slot check. Fixes R3.5, R3.2, P1. Effort S.

3. **Replace the 300 ms `syncViewer` poll for Herdr data with event-driven updates** (performance). `claimTab`, `slotShown`, `publishHead` and `zoomStillFits` read `focused`/`panes`/`spaces`/`layout` every 300 ms (`viewer.js:111`, `:123-124`; `zoom.js:38`). Move them to the events that change them (`nextCommand`, a focus change, a re-render that needs no writes), and keep only the file-change check on a timer. Fixes R2.2, R10.1, R3.2, P2. Effort M (touches tab claiming, which the code notes is race-prone: `viewer.js:115-146`; test before shipping).

4. **Stop colouring in the render path and on a 16 ms chain** (smoothness). `lineRuns` and `previewCode` queue jobs during `render` (`viewer.js:913-927`, `:1274-1281`). `colorStep` chains `after(16)` (`:962-966`). Queue jobs from the read path, and run them in larger slices on a timer of at least 100 ms (or per idle), with the existing 4,000-char budget. Fixes R3.2, P2. Effort S.

5. **Stop keystroke-rate shared writes** (smoothness across all mods). `writeStatus` (`views/viewer.js:371-375`) puts the cursor text in `awsome-statusline.items` on every cursor move (`:325-326`), and every `setShared` redraws all mods. Keep the cursor position local and publish it only on change of the visible item, or on a slower tick. Also compare before writing `mod-icons` (`main.js:85-88`) and drop the timestamped write per size change (`views/ask.js:74`). Fixes 4.0 B5, P4. Effort S.

6. **Make "Open in", file manager and agent lists available without the sidebar copy** (correctness, bug per D2). Move `findEditors` and `shareFileManager` (`actions/outside.js:39-60`) into the viewer's own init (or a spawn in `initViewer`, `main.js:117-130`). Confirm live first (`herdr-app status`, `shared.json`). Fixes 4.0 B1. Effort S.

7. **Remove the viewer's writes to other mods' keys** (correctness and one-writer). `actions/open.js:155-163` (`awsome-changes.selection`, `awsome-changes.diff-tabs`) should be a command or request that awsome-changes answers. `views/viewer.js:382` should not clear `awsome-statusline.click`; let statusline clear its own key. Fixes 4.0 B2, R6.4. Effort M (needs an agreed command with awsome-changes).

8. **Make `close()` and exec calls conform** (correctness and resource use). `main.js:216` should take `close(cx)` and must not await file writes or process spawns (`:225`, `:238`): start the draft write and copy removal and return. Give every `exec` a `timeout` and a `cwd` (`actions/outside.js:44`, `:49`, `:91`; `files/reads.js:66`, `:70`; `main.js:317`; `views/viewer.js:1162`). Add `-c core.fsmonitor=false` to the `git status` in `views/viewer.js:199-201`. Fixes R1.8, R1.9, R10.4, R10.5. Effort S.

9. **Move cross-copy and unnamespaced state into owned, namespaced keys or a service** (structure). `main.js:57-59` (cleanup owners) and `files/file-icons.js:9` (`let table`) are module-level state; `mod-icons` and `pane-heads` are un-namespaced. Use one owner per key with a name prefix (`awsome-viewer.*`). Fixes R1.2, R1.5, R6.4, B4 for file-icons. Effort M.

10. **Delete the dormant sidebar and menu roles** (structure, and the largest gain in clarity). Remove `views/tree.js`, `filter.js`, `keys.js`, `tools.js`, `context-menu.js`, `files/reads.js`, `files/filter.js`, `actions/agents.js`, the sidebar and menu branches in `main.js` (`74-78`, `157-211`, `367-378`, `380-384`), and the unused exports in `files/shell.js`, `views/ui.js` and `files/model.js` (about 1,300 lines; section 7). Move the piece the viewer still needs (item 6) into the viewer first. Fixes R11.6, R2.6, R6.7, R9.1, 4.0 "out of boundary". Also replace `gpui-kit.d.ts` in the mod folder with the installed copy or delete it (R12.8, R11.9). Effort L.

---

## Caveats

- Live behaviour was not checked (read-only audit). Claims about the Open in menu (D2) and about measured costs are from code and the repo's own REQUIREMENTS 4.0 measurements, not re-measured.
- Rules marked "manual" need a live run (`herdr-app check`, screenshots, interaction) and are not counted as PASS.
