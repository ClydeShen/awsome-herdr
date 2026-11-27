> 原始审计记录（英文，haiku 子代理 2026-11-28 生成，Opus 抽查）。汇总、优先级和已核实 / 不采纳的结论见 `docs/BASELINE.md`。

# Audit: mods/awsome-tabs (read-only)

Scope: `mods/awsome-tabs`, checked against `docs/MOD-STANDARDS.md` (R1.1-R12.8, 108 rules) and `docs/REQUIREMENTS.md` section 4.0 (mod boundary). Compared with Herdr's official `tabs` mod (`herdr-app/defaults/mods/tabs/main.js`, 157 lines).

Conventions in this report: file paths are relative to `mods/awsome-tabs/` unless a full path is given. `file:line` numbers were taken with grep or a per-file `cat -n`. Herdr was not run: no `herdr-app check`, no `status`, no screenshot. Those rows are MANUAL.

Status key: PASS, FAIL, N/A (rule does not apply to this mod), MANUAL (needs a running Herdr or a human).

---

## 1. Metrics

Files: 12 `.js` files (`gpui-kit.d.ts` excluded; a copy of it sits in the mod folder, 827,692 bytes). Total 1,463 lines.

Five largest:

| File | Lines |
|---|---|
| views/tab-bar.js | 345 |
| views/drags.js | 180 |
| actions/names.js | 175 |
| menu.js (byte-identical copy, see B3) | 165 |
| main.js | 133 |

Other files: views/menu.js 119, settings.js 62 (byte-identical copy), actions/engine.js 56, actions/toolbar.js 65, views/arrangement.js 67, views/panel-memory.js 45, views/ui.js 51.

Call-site counts (fixed-string count over all `.js` files in the mod):

| Call | Count | Where |
|---|---|---|
| `cx.timer.every(` | 1 | main.js:75 (300 ms) |
| `cx.timer.after(` | 0 | none |
| `setShared(` | 10 | main.js:80; names.js:173; views/arrangement.js:19; views/drags.js:19, 92, 115, 140, 159, 166; views/menu.js:72 |
| `exec(` (Herdr) | 0 | the 3 `.exec(` matches are JS `RegExp.exec` at names.js:65, settings.js:13, settings.js:21 |
| `watchFolder(` | 0 | none |
| `nextCommand(` | 1 | main.js:83 |
| `run(` | 24 | actions/engine.js:44-46, 53; actions/names.js:168; views/drags.js:22, 72, 74; views/panel-memory.js:28-30; views/tab-bar.js:57, 75, 145, 185, 334, 340, 342 |

Other: `shared(` reads 13; `cx.spawn(` 2 (main.js:56, 82); `cx.notify(` 9; `localStorage.` 2 (main.js:67, panel-memory.js:43); `window()` 4.

---

## 2. Rule table

| ID | Status | file:line | Note |
|---|---|---|---|
| R1.1 | PASS | main.js:47, main.js:133 | Class `Tabs extends View`, then `export default Tabs`. Semantically correct; the literal grep in the check (`export default class`) does not match this form. |
| R1.2 | PASS | main.js:23-45 | Module scope holds only constants (`DEFAULT_SETTINGS`, `DEFAULTS`). `localStorage` and `shared` are inside `init`/methods. |
| R1.3 | PASS | (grep) | No `globalThis` in any file. |
| R1.4 | PASS | (grep) | No top-level `await`. |
| R1.5 | PASS | main.js:54-65 | Per-copy state is on `this`. No shared mutable module variables (no top-level `let`/`var`). |
| R1.6 | PASS | (grep) | No `this.* = cx`. Each callback uses its own `cx` (main.js:56, 82; tab-bar.js:216). |
| R1.7 | PASS | main.js:61; views/drags.js:52, 76 | `cx.notify()` is called with the `cx` of the callback that owns the work. |
| R1.8 | N/A | - | No `close(cx)` (optional). The timer is not cancelled by the mod; Herdr ends it with the copy. |
| R1.9 | N/A | - | No `close(cx)`. |
| R1.10 | MANUAL | main.js:72-75 | The bar's 300 ms timer starts in `init` and is not gated by visibility (see R3.5). Needs a running Herdr to confirm copy lifetime. |
| R1.11 | N/A | - | Herdr behaviour; the mod does nothing on save. |
| R1.12 | N/A | - | Own mod. R12.3 applies to others' mods. |
| R1.13 | FAIL | main.js:72-75; views/panel-memory.js:27-30, 43 | `init` runs `syncPanel()` (layout commands, localStorage write) and starts the timer with no `checking()` guard. The only `checking()` is names.js:163. Under `herdr-app check` this issues `layout.select/show/hide` and writes localStorage. |
| R2.1 | PASS | tab-bar.js:199-238, 240-254 | `render` reads `spaces()`, `panes()`, `layout()`, `window()`, `shared()`, `theme()`. The bar is driven by live data. |
| R2.2 | FAIL | main.js:75-81 | A 300 ms timer polls live data: `syncPanel` reads `spaces()` and `layout()` (views/panel-memory.js:11-12), `nameTabs` reads `spaces()` and `panes()` (actions/names.js:165), and the drag check reads `shared` (main.js:78). Herdr already redraws on these changes. |
| R2.3 | FAIL | main.js:82-84 | The `nextCommand` loop never calls `cx.notify()`. The example in herdr.d.ts:506 does. The settings spawn (main.js:56-61) does notify. |
| R2.4 | PASS | tab-bar.js:190-191, 201, 241-243; actions/engine.js:152 | Uses `spaces()`, `panes()`, `layout()`, `window()`, `theme()`, `settings()` as functions. |
| R2.5 | PASS | (grep) | No `exec` and no `fetch`. The one `run` reached from a layout callback is tab-bar.js:185 (see section 4), not a slow call. |
| R2.6 | N/A | - | The mod does not list agents. |
| R2.7 | PASS | tab-bar.js:203, 216 | `.id("awsome-tabs-root")` then `.on_size_change` on that root `h_flex`. |
| R2.8 | N/A | - | No virtual list. |
| R2.9 | FAIL | views/arrangement.js:26; tab-bar.js:216-218 | `this.width` is a window-pixel size from `on_size_change`. arrangement.js:26 uses it against design-pixel constants (`- 350` / `100`) with no `/ settings().zoom`. At zoom other than 1 the overflow limit is wrong. `fitHeight` (tab-bar.js:181) and `leftPadding` (tab-bar.js:195) do divide by zoom. Note: the standard is internally inconsistent here (R2.7 says logical px; R2.9 and AGENTS.md:1130 say window px). |
| R2.10 | N/A | - | No `ScrollHandle`. |
| R2.11 | N/A | - | No `setWindowTitle`. |
| R3.1 | PASS | (grep) | No `setTimeout` / `setInterval`. |
| R3.2 | FAIL | main.js:75 | 300 ms is a data poll. The data it reads changes through live data (render-driven, R2.1). The time-based needs are a 2 s rename retry (names.js:12), a 1 s panel restore (panel-memory.js:26), and a 15 s drag timeout (drags.js:9). See section 3. |
| R3.3 | PASS | tab-bar.js:126 | Working spinner uses native `.spin(900)`. No short-interval timer. |
| R3.4 | PASS | main.js:75-81 | The timer callback does not call `cx.notify()`. It calls `setShared` only when a value changes (main.js:80; names.js:173). |
| R3.5 | FAIL | main.js:75-81 | The timer does not check `window()?.visible`, so it keeps running while the window is hidden. herdr.d.ts:306-312 recommends pausing timer work when `visible` is false. |
| R3.6 | PASS | tab-bar.js:191, 234, 259 | `window()` is read as `w?.` or `window()?.`. windowButtons (tab-bar.js:330) reads `w.platform` directly, but it is only called after the `window()?.buttons` check at tab-bar.js:234. |
| R3.7 | N/A | - | No one-shot `cx.timer.after`. |
| R3.8 | N/A | - | No `window()` visible or active check anywhere (see R3.5). |
| R4.1 | N/A | - | No `watchFolder`. |
| R4.2 | N/A | - | No `watchFolder`. |
| R4.3 | N/A | - | No `watchFolder`. |
| R4.4 | N/A | - | No `watchFolder`. |
| R4.5 | N/A | - | No `watchFolder`. |
| R4.6 | N/A | - | No `watchFolder`. |
| R4.7 | N/A | - | The mod does not poll files. |
| R4.8 | PASS | main.js:40; menu.js:151; views/ui.js:11 | `mods/awsome-icons/ui/git-branch.svg` and `caret-right.svg` exist. `mods/awsome-tabs/icons/*.svg` are referenced by `Icon()`; all 10 files exist. |
| R4.9 | N/A | - | Reference only. |
| R5.1 | PASS | actions/engine.js:44-53; tab-bar.js:145, 185, 334-342 | All changes go through `run(name, args)` (24 call sites). |
| R5.2 | PASS | actions/engine.js:44-46; actions/names.js:168; views/drags.js:72; views/panel-memory.js:28-30; tab-bar.js:185 | Required args present, checked against Herdr's list (herdr-app src/commands.rs:39-41, 54, 85-88, 111-113). `layout.resize` has `req id`, `layout.select` has `req stack, child`, `layout.show/hide` have `req id`. |
| R5.3 | PASS | actions/engine.js:53 | Arg names used by the mod are all in Herdr's command list. A user's `action.args` (config) passes through `run` and is caught by `act` (main.js:114-120). |
| R5.4 | MANUAL | tab-bar.js:241-243 | Target ids come from `spaces()`/`panes()`. Not type-checked here. |
| R5.5 | N/A | tab-bar.js:109-114 | No terminal menu. The tab menu's target is a tab and space. |
| R5.6 | PASS | main.js:82-84, 92-111 | `nextCommand()` loop dispatches `overflow`, `check-open:`, `space-menu`, `button:`. |
| R5.7 | N/A | mod.json | No palette entry. |
| R5.8 | N/A | mod.json | No `focusable`. |
| R5.9 | N/A | (grep) | No focus handle. |
| R5.10 | N/A | - | No text field. |
| R5.11 | N/A | - | No `keys.json`. |
| R5.12 | N/A | - | No `keys.json`. The schema has a `keys` block (mod.schema.json:114) with no matching code default; see B5. |
| R5.13 | N/A | - | No `keys.json`. |
| R5.14 | N/A | - | No terminal menu. |
| R6.1 | PASS | views/drags.js:8, 19, 92, 115, 140, 159, 166; actions/names.js:8, 173; views/arrangement.js:5, 19 | Writes are `awsome-tabs.action-drag`, `awsome-tabs.names`, `awsome-tabs.toolbar`. Every write goes through the mod's own key. |
| R6.2 | N/A | - | Reference only. |
| R6.3 | N/A | - | Reference only. |
| R6.4 | PASS | drags.js:8, names.js:8, arrangement.js:5 | Own keys are namespaced. Reads of three unprefixed keys (`pane-heads`, `mod-icons`, `layout`) are listed in B7. |
| R6.5 | PASS | main.js:13-20; tab-bar.js:5; views/*.js | Relative imports only within the mod (`./`, `../actions/`, `../menu.js`). No import from another mod. The grep matches these `../` imports but they are inside the mod. |
| R6.6 | MANUAL | main.js:67; views/panel-memory.js:43 | `localStorage` key `panels` is shared by copies with the same props. Needs a running Herdr to confirm. |
| R6.7 | N/A | - | No `setAgentOrder`. |
| R7.1 | PASS | tab-bar.js:109, 261; views/arrangement.js:42; main.js:103, 107 | `openOverlay` used with props. |
| R7.2 | PASS | views/menu.js:65, 74; views/drags.js:160 | `closeOverlay(props().overlay)`. |
| R7.3 | N/A | - | The mod has no dialog. Esc is Herdr's. |
| R7.4 | PASS | main.js:103, 107; tab-bar.js:261 | `frame: "none"` for awsome-menu popups. The overflow popup (arrangement.js:42-63) keeps Herdr's frame. |
| R7.5 | N/A | - | No `kind: "window"`. |
| R7.6 | PASS | tab-bar.js:103, 107, 139; views/ui.js:29-31; views/menu.js:56, 60, 77 | Controls inside draggable areas stop propagation. |
| R7.7 | PASS | main.js:118 | `notify({ title, body, level })`. |
| R7.8 | N/A | - | No notify action. |
| R7.9 | N/A | - | No `placement()`. |
| R7.10 | N/A | - | No `link.js`. |
| R8.1 | PASS | (grep) | No hex colors. |
| R8.2 | PASS | tab-bar.js:92-94, 213-215 | Colors are theme names. |
| R8.3 | PASS | tab-bar.js:213-215 | Uses `t.chrome` and `t.border`. |
| R8.4 | PASS | tab-bar.js:92-94, 129 | Tokens used: `chrome`, `border`, `raised`, `hover`, `foreground`, `muted`, `dim`, `accent`, `selected`, `popover`, `working`, `blocked`, `done`. `t[tab.status]` is limited to `blocked`/`done` (tab-bar.js:128). All are in the list in the standard. |
| R8.5 | PASS | views/ui.js:7 | `TEXT` sizes in px. |
| R8.6 | MANUAL | tab-bar.js:181, 195 | Sizes are written at zoom 1. Zoom is applied only in `fitHeight` and `leftPadding`. See R2.9. |
| R8.7 | N/A | tab-bar.js:201 | Uses `theme()`, not `settings().dark`. |
| R9.1 | PASS | main.js:67; views/panel-memory.js:43 | `localStorage` used for `panels`. |
| R9.2 | PASS | main.js:66-71 | JSON read wrapped in `try`, with fallback `{}`. The write at panel-memory.js:43 is not wrapped (R9.2 covers reads). |
| R9.3 | PASS | settings.js:56 | Reads own `mod.json` via `readTextFile(appHome()/mods/awsome-tabs/mod.json)`. No `fs/promises`, no `writeTextFile`. |
| R9.4 | N/A | - | Reference only. |
| R9.5 | PASS | tab-bar.js:181, 195; settings.js:56 | `settings().zoom` for zoom. Mod settings come from its own `mod.json`. |
| R10.1 | FAIL | main.js:75-81 | Same as R2.2. |
| R10.2 | FAIL | main.js:75 | 300 ms for data that is either render-driven or needed only at 1 s, 2 s or 15 s. See section 3. |
| R10.3 | PASS | main.js:75-81 | The timer callback does not redraw by itself. |
| R10.4 | N/A | - | No `exec`. |
| R10.5 | N/A | - | No git. |
| R10.6 | N/A | - | No long list. The overflow list (views/menu.js:82-105) is bounded by the number of actions. |
| R11.1 | PASS | (folder) | Folder holds `main.js`, `mod.json`, `settings.js`, `menu.js`, `actions/`, `views/`, `icons/`, `mod.schema.json`, `jsconfig.json`. |
| R11.2 | PASS | mod.json | `"place": "none"`. |
| R11.3 | N/A | - | `place` is `none`. |
| R11.4 | MANUAL | - | `herdr-app check` not run in this read-only audit. |
| R11.5 | MANUAL | - | `herdr-app status` not run. |
| R11.6 | MANUAL | main.js:1-10 (header) | One bar: tabs, toolbar, the overflow popup, tab naming, panel memory. Panel memory is not in the section 4.0 ownership row for awsome-tabs (see B8). |
| R11.7 | PASS | main.js:101, 106; tab-bar.js:261 | No edits to other mods. Reads other mods' keys (`awsome-sidebar.groups`, `awsome-menu.size`) and opens awsome-menu, with optional chaining. |
| R11.8 | N/A | - | Own mod, not a shipped Herdr mod. |
| R11.9 | PASS | (folder) | No edits to AGENTS.md or `.d.ts`. `gpui-kit.d.ts` is a copy in the folder. |
| R11.10 | N/A | - | Reference only. |
| R12.1 | PASS | (grep) | No `document.`, `require(`, `setTimeout`, `setInterval`. |
| R12.2 | PASS | tab-bar.js:199-238 | Draws only the bar block; popups go through `openOverlay`. |
| R12.3 | N/A | - | Own mod. |
| R12.4 | PASS | (grep) | No `process.run`. |
| R12.5 | N/A | - | No `exec`. |
| R12.6 | N/A | - | No `setBadge`. |
| R12.7 | N/A | mod.json | No `link_handlers`. |
| R12.8 | MANUAL | main.js:12; tab-bar.js:4 | Imports checked against herdr.d.ts for 7 names only (`checking` 25, `home` 20, `appHome` 22, `readTextFile` 29, `nextCommand` 508, `settings` 406, `keys` 409). The rest not checked. |

Totals (counted from the table): PASS 45, FAIL 8, N/A 47, MANUAL 8. Total 108.

---

## 3. Timers

Only one timer exists: main.js:75, `cx.timer.every(300, ...)`, started for the bar copy only (`mode !== "overflow"`, main.js:72). The popup copies do not poll.

Herdr's official tabs mod has no timer. It calls `syncPanel` from `render` (defaults/mods/tabs/main.js:133) and issues `run` directly from render (lines 74-75). That is the pattern this mod's comment (main.js:73) correctly avoids. The fix is "detect in render, act after render" (`cx.spawn` + `await null`), not the official direct call.

Each step of the 300 ms callback:

| Step | Where | Reads live data? | Reads shared state? | Issues commands? | Time-based? | Verdict |
|---|---|---|---|---|---|---|
| `syncPanel()` | main.js:76 -> views/panel-memory.js:8-44 | Yes: `spaces()` (:11), `layout()` (:12), `panel.hidden`, `body.active` | `this.panels` (localStorage-backed, :43) | Yes: `run("layout.select")`, `run("layout.show")`, `run("layout.hide")` (:28-30) | Yes: `pending.until = now + 1000` (:26), checked at :38 | Render-driven candidate. The layout change itself redraws the bar. Commands must move to `cx.spawn` after render. The 1 s pending guard needs a one-shot `cx.timer.after(1000)` only while `pending` is set, or no timer if the layout echo is used. |
| `nameTabs()` | main.js:77 -> actions/names.js:161-174 | Yes: `spaces()`, `panes()` (:165) | Yes: `shared(NAMES_KEY)` (:164) | Yes: `run("tab.rename")` (:168); `setShared(NAMES_KEY)` (:173) | Yes: `RETRY_MS` 2000 (:12, :122), `FORGET_MS` 10000 (:15, :149) | Detection is render-driven (names change through live data). Commands after render. One-shot `cx.timer.after(RETRY_MS)` only while a record has `pending` (planNames :119-130). The forget step can be lazy (run on the next plan) instead of a timer. |
| Drag timeout | main.js:78-80 | No | Yes: `shared(DRAG_KEY)` (:78) | Yes: `setShared(DRAG_KEY, null)` (:80), which redraws every mod | Yes: `Date.now() - drag.at > DRAG_TIMEOUT_MS` (15000, drags.js:9) | Not a poll. `actionDrag()` already ignores a stale drag (drags.js:81-86), and `beginActionDrag` clears the old value (drags.js:19). The timer is only needed while an action drag is live: one-shot `cx.timer.after(DRAG_TIMEOUT_MS)` started in `beginActionDrag` (drags.js:88), or drop the timer. |

Cost: REQUIREMENTS.md section 4.0 measured the 300 ms timers of tabs, changes and viewer together at 0.39 ms per call on average, about 3.8 ms/s for the three. Per timer that is roughly 1.3 ms/s for this bar (estimated; tabs was not measured separately). That is inside the 2 ms/s per-mod budget, so the timer costs little CPU. The real smoothness cost is `setShared` during action drags (top item 1 below), not this timer.

---

## 4. Render-path side effects, module-scope state, kept cx

Render path (`render`, tab-bar.js:199-238, and what it calls): reads only (`shared`, `spaces`, `panes`, `layout`, `window`, `theme`, `props`, `preferences`). No `setShared`, `run`, `exec`, `localStorage`, or file write inside render.

One level below render (layout callbacks that issue a command):

- tab-bar.js:251 `on_size_change` (of the tab list) calls `fitHeight` (tab-bar.js:180-186), which calls `run("layout.resize", ...)` at tab-bar.js:185 and sets `this.barHeight` (tab-bar.js:183-184). This is a command during layout. It should move to `cx.spawn` after render. The height compare at tab-bar.js:183 already stops repeats.
- tab-bar.js:216-220 `on_size_change` on the root sets `this.width` and calls `cx.notify()`. State write during layout; guarded by an equality check.

Event callbacks (not render, listed for completeness): tab-bar.js:97-105 (tab mouse), tab-bar.js:222-231 (bar), tab-bar.js:314-325 (more button, writes `moreBounds`), drags.js:163-167 (`cancelDrags` writes `setShared`).

Module-scope state: no mutable top-level state. Top-level objects are `DEFAULT_SETTINGS` (main.js:23), `DEFAULTS` (main.js:25-45), and constants in drags.js:8-12, names.js:8-17, tab-bar.js:9-13, arrangement.js:5-7, settings.js:8. `this.settings = DEFAULT_SETTINGS` (main.js:55) shares the object, but `mergeSettings` returns new objects (settings.js:30-), so it is not mutated.

Kept cx (R1.6): none. No `this.* = cx`.

---

## 5. Boundary (REQUIREMENTS section 4.0) and duplication

Checked against the section 4.0 ownership row for awsome-tabs ("标签栏、工具栏、标签命名", no git, no panel content), the mod rules, and the byte-identical list in `scripts/ui-check.py:20` (`SHARED`).

**B1. Files / Git toolbar buttons show without their mod.** FAIL (by reading; not run).
main.js:26-43 gives `when: { node: "files" }` and `when: { node: "changes" }`. actions/engine.js:14-18 `shown()` checks only that the layout node exists and is not hidden. It does not check `mods/<name>/mod.json`. config/layouts/awsome.json:105-122 defines these nodes as blocks for awsome-filetree and awsome-changes, so the buttons show even if awsome-changes is not installed. Section 4.0 rule 1 (self-sufficiency: the mod decides by whether `mods/<name>/mod.json` exists) is not met. Fix: check the mod's presence, or keep the button list in awsome-config.

**B2. Two menu implementations for tab popups.** DECISION NEEDED.
The tab's right-click calls Herdr's built-in `menu` mod (tab-bar.js:109-114, `mod: "menu"`, props `tab: "tab"`). The `+` button calls awsome-menu (tab-bar.js:261), and the overflow popup is this mod (arrangement.js:42-63). REQUIREMENTS section 2.6 says awsome-* context menus. Ask the user whether tab right-click should move to awsome-menu.

**B3. 165-line `menu.js` copied for one function.** FAIL (section 4.0 "按这把尺量" item 4).
`menu.js` is byte-identical to the copies in awsome-changes, awsome-filetree, awsome-menu, awsome-sidebar and awsome-statusline (md5 aecaa1a1...). It passes C5 because the copies match, but this mod imports only `keyFor` (tab-bar.js:5, used at tab-bar.js:259; defined at menu.js:74). Section 4.0 says a popup-shaped piece should be a service mod (awsome-menu), and only pure functions should be copied. Fix: keep `keyFor` (8 lines) as a pure copy or move it to a shared place, and drop the rest of the copy.

**B4. Icons duplicated from other mods.** FAIL (section 4.0, resource mod: "只读，按路径取").
5 of the 10 files in `icons/` are byte-identical to files in other mods: `close.svg` (awsome-changes/icons, awsome-viewer/icons); `file.svg` (awsome-changes/icons, awsome-filetree/file.svg, awsome-viewer/icons); `pin.svg` (awsome-sidebar/icons); `plus.svg` (awsome-changes/icons, awsome-sidebar/icons); `spinner.svg` (awsome-sidebar/icons). Fix: read them by path from the icon source (awsome-icons, or the owning mod), and delete the copies.

**B5. Schema and code disagree on the shortcut setting.** FAIL (correctness).
mod.schema.json:114 defines `settings.keys.space_menu` (`format: "key"`, `x-action: "awsome-tabs.space-menu"`). DEFAULT_SETTINGS (main.js:23) has no `keys` key. `mergeSettings` (settings.js:38-39) reports `keys is not a setting` and drops it. So the setting cannot take effect, while the code expects a `space-menu` command (main.js:105-108). Fix: add `keys: { space_menu: "" }` to DEFAULT_SETTINGS. Confirm with awsome-config that it writes `keys.json` from `x-action`.

**B6. Test-only hook in product code.** Note.
main.js:94-104 (`check-open:`) exists for scripts/ui-open-check.py. It reads `awsome-sidebar.groups` (main.js:101) and is optional-chained, so removing sidebar does not break the mod (section 4.0 rule 5 holds). The code is still shipped in the product.

**B7. Unprefixed shared keys read.** DECISION NEEDED.
`pane-heads` (tab-bar.js:47), `mod-icons` (tab-bar.js:50; written by awsome-changes main.js:104), and `layout` (views/arrangement.js:11). Section 4.0 says a key is written only by the mod whose name prefixes it. These names have no prefix, so the owner is unclear. Decide the owners, then rename or document.

**B8. Panel memory is outside this mod's ownership row.** DECISION NEEDED.
views/panel-memory.js restores which side panel each space had. Section 4.0 lists awsome-tabs as owning "标签栏、工具栏、标签命名" only. The official tabs mod also does this (defaults/mods/tabs/main.js:64-80). Decide whether the owner is awsome-tabs (toolbar state) or the layout.

**B9. Helper logic not compared byte-for-byte.** MANUAL.
`clean` (a glyph-stripping regex) is in awsome-sidebar/views/agents.js:44 (grep only). `titleText` in actions/names.js:29-39 is similar logic. These are not byte-identical, so C5 does not cover them. Compare and decide whether it is a pure function to copy or a shared service.

**Ownership check (4.0 row for awsome-tabs):** the mod does not read git, does not write git, and does not show panel content, which matches. The Files/Git buttons (B1) and panel memory (B8) are the two places where it reaches further.

---

## 6. Top 10 refactor items

Ordered: user-visible performance first, then correctness, then structure.

1. **Action drag writes shared state on every pointer move.** (perf, smoothness) drags.js:107-118 `moveActionDrag` calls `setShared(DRAG_KEY, next)` on every move while `active`, and tab-bar.js:222 and drags.js:121 call it from pointer moves. Each `setShared` redraws every mod (section 4.0: 17-25 ms each). Section 4.0 budget rules 2 and 5 say to write only when the value changes and not to send high-frequency data through shared state. Fix: keep `point` local to each copy; write shared only on start, on `target` or `active` change, on leave (drags.js:159) and on finish. Rules: R2.1, R10.1. Effort: M.

2. **Replace the 300 ms poll with render-driven detection.** (perf, smoothness) main.js:75-81. Detect in `render` by comparing the last-seen `spaces`/`layout`/names; do commands in `cx.spawn` after `await null`. Removes 3.3 wakeups/s per bar and the work while hidden. Rules: R2.2, R10.1, R10.2, R3.2, R3.5. Effort: M.

3. **Time-based leftovers as one-shot timers.** (perf) names.js:12, 122 (2 s retry, only while `pending`); panel-memory.js:26, 38 (1 s, only while pending); drags.js:9 and main.js:78-80 (15 s stale drag, use lazy staleness at drags.js:81-86 or a one-shot started in drags.js:88). Rules: R3.2, R3.7. Effort: S (part of item 2 if done together).

4. **Command issued during layout.** (perf, smoothness) tab-bar.js:251 -> fitHeight tab-bar.js:185 `run("layout.resize")`. Move the command to `cx.spawn` after render, keep the equality check. Rules: R2.1, R2.5 (no command inside the render cycle). Effort: S.

5. **Schema/code mismatch on the shortcut setting.** (correctness) main.js:23 lacks `keys`; mod.schema.json:114 defines `keys.space_menu`; settings.js:38-39 rejects it. Add the key default. See B5. Effort: S.

6. **Command loop has no error guard and no notify.** (correctness) main.js:82-84. One throw in `command()` (for example in `openOverlay` at main.js:103 or `toolbar()`) ends the listener for the copy for good. Wrap each command in try/catch with `notify` (like `act`, main.js:114-120) and add `cx.notify()` after the command, as herdr.d.ts:506 shows. Rules: R2.3. Effort: S.

7. **Init starts layout work under `herdr-app check`.** (correctness) main.js:72-75 calls `syncPanel()` (which runs `layout.*` and writes localStorage, panel-memory.js:27-30, 43) and starts the timer with no `checking()` guard. Add `if (checking()) return;` before the sync and the timer. Rules: R1.13. Effort: S.

8. **Window pixels mixed with design pixels in the overflow limit.** (correctness) views/arrangement.js:26 uses `this.width` (window px, tab-bar.js:217-218) against 350 and 100 without `/ settings().zoom`. Divide by zoom, as fitHeight does at tab-bar.js:181. Rules: R2.9. Effort: S.

9. **Git/Files buttons depend on the layout, not on the mod being installed.** (boundary) main.js:26-43 and actions/engine.js:14-18. Check `mods/awsome-changes/mod.json` (and filetree) before showing, or move the button list to awsome-config. Section 4.0 rule 1 and rule 5. Effort: S/M.

10. **Duplicate code and icons outside the shared-copy list.** (structure) menu.js (165 lines, used for `keyFor` only; B3), icons in `icons/` that duplicate other mods (B4). Keep one pure `keyFor` copy, read icons by path, and move the popup code to awsome-menu. Section 4.0 "按这把尺量" item 4 and resource-mod rule. Effort: M.

Not in the top 10, needing a user decision: B2 (tab right-click uses Herdr's `menu`), B7 (unprefixed shared keys), B8 (panel memory ownership).

---

## Notes on the audit

- No file in the repo or `herdr-app/` was modified. No `herdr-app` command was run.
- Line numbers: all taken with grep or per-file `cat -n` to avoid offsets from multi-file `cat -n` output.
- The rule count is 108. MANUAL rows need a running Herdr (check, status, screenshot, copy lifetime, localStorage sharing) and the human (keyboard and drag feel).
- Standard inconsistency to fix in MOD-STANDARDS.md: R2.7 says `on_size_change` reports logical pixels; R2.9 and AGENTS.md:1130 say window pixels.
