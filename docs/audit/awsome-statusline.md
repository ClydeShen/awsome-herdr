> 原始审计记录（英文，haiku 子代理 2026-11-28 生成，Opus 抽查）。汇总、优先级和已核实 / 不采纳的结论见 `docs/BASELINE.md`。

# Audit: awsome-statusline

Read-only audit. Paths are relative to the repo unless marked. Rules: `docs/MOD-STANDARDS.md` (R-IDs), `docs/REQUIREMENTS.md` 4.0 (boundary) and 4.9 (this mod's spec). Official refs: `herdr-app/defaults/mods/workspace-status/main.js`, `~/.config/herdr-app/herdr.d.ts`, `AGENTS.md`. Static audit only: `herdr-app check` and `status` were not run.

## 1. Metrics

| File | Lines |
|---|---|
| mods/awsome-statusline/main.js | 142 |
| mods/awsome-statusline/menu.js | 165 (byte-identical to awsome-menu/menu.js; only `menuFrame` is used, main.js:10) |
| **Total (.js, excl. gpui-kit.d.ts)** | **307** |

Largest: `menu.js` (duplicate, 165 lines, one function used).

| API | Count | Where (real calls) |
|---|---|---|
| `cx.timer.every` | 0 | |
| `cx.timer.after` | 0 | |
| `setShared(` | 1 | main.js:76 (`awsome-statusline.click`) |
| `exec(` | 0 | |
| `watchFolder(` | 0 | |
| `nextCommand(` | 0 | |
| `openOverlay(` | 1 | main.js:81 (opens awsome-menu's `statusline` scope; menu.js:127 is a comment) |
| `cx.spawn(` | 0 | |

## 2. Rule table

| Rule | Verdict | file:line | Note |
|---|---|---|---|
| R1.1 | PASS | main.js:85 | `export default class AwsomeStatusline extends View`. |
| R1.2 | PASS | main.js:12-19, 14 | Constants and pure functions at module scope. |
| R1.3 | PASS | (grep) | No `globalThis`. |
| R1.4 | PASS | (grep) | No top-level await. |
| R1.5 | PASS | main.js:137 | Per-copy `this.width` is set on the instance. |
| R1.6 | PASS | main.js:137 | The callback uses the `cx` it receives. |
| R1.7 | N/A | | No task started. |
| R1.8 | N/A | | No close hook defined; no `close` method. |
| R1.9 | N/A | | |
| R1.10 | manual | layouts/awsome.json:197 | A layout block (`status`). |
| R1.11 | manual | | |
| R1.12 | manual | | No commands run; `run("app.palette")` only (main.js:118). |
| R1.13 | PASS | main.js:85-141 | No `init`; nothing starts or writes until a click (main.js:76, 81). |
| R2.1 | manual | main.js:97-141 | Redraws on `agents()`, `spaces()`, `shared(ITEMS)`, and a width change. Check on a real window. |
| R2.2 | PASS | (grep) | No timers. |
| R2.3 | N/A | | No `cx.spawn`. |
| R2.4 | PASS | main.js:91, 99, 100, 120, 89 | `keys()`, `spaces()`, `agents()`, `shared()`, `window()`. |
| R2.5 | PASS | (grep) | No `exec`. |
| R2.6 | N/A | main.js:100-102 | Shows an agent count, not a list of agents. Manual note: if the bar ever lists agents, call `setAgentOrder`. |
| R2.7 | PASS | main.js:136-137 | Root `h_flex` has `on_size_change`. |
| R2.8 | N/A | | |
| R2.9 | FAIL | main.js:128, 137; 19-25 | The width from `on_size_change` is window px and is compared with design-px estimates (`CHAR_PX`, `ICON_PX`, `BAR_PAD`) without dividing by `settings().zoom`. At zoom != 1 the bar thinks it has more room than it has. Verify on a zoomed window. |
| R2.10 | N/A | | |
| R2.11 | N/A | | |
| R3.1 | PASS | (grep) | No `setTimeout` / `setInterval`. |
| R3.2 | N/A | | No timers. |
| R3.3 | N/A | | |
| R3.4 | N/A | | |
| R3.5 | N/A | | |
| R3.6 | PASS | main.js:89 | `window()?.platform`. |
| R3.7 | N/A | | |
| R3.8 | N/A | | |
| R4.1 | N/A | | |
| R4.2 | N/A | | |
| R4.3 | N/A | | |
| R4.4 | N/A | | |
| R4.5 | N/A | | |
| R4.6 | N/A | | |
| R4.7 | N/A | | |
| R4.8 | PASS | main.js:14, 58, 68, 109, 111, 113 | `svg(...)` (tinted) from `mods/workspace-chrome/` (Herdr's shipped folder). Verified present in `~/.config/herdr-app/mods/workspace-chrome/` (server, monitor, branch). |
| R4.9 | N/A | | |
| R5.1 | PASS | main.js:118 | `run("app.palette")`. |
| R5.2 | PASS | main.js:118 | `app.palette` takes no required args. |
| R5.3 | N/A | | |
| R5.4 | N/A | | |
| R5.5 | N/A | | |
| R5.6 | N/A | | No `nextCommand`. |
| R5.7 | PASS | mod.json | No palette entry. |
| R5.8 | N/A | | |
| R5.9 | N/A | | No keyboard focus. |
| R5.10 | N/A | | |
| R5.11 | PASS | (grep) | No keys bound. |
| R5.12 | N/A | | |
| R5.13 | N/A | | |
| R5.14 | N/A | | |
| R6.1 | PASS | main.js:76, 120 | Reads `shared(ITEMS)`; writes `setShared(CLICK, ...)` (its own key). |
| R6.2 | manual | | Reference. |
| R6.3 | manual | | Reference. |
| R6.4 | PASS | main.js:12-13 | `awsome-statusline.items` and `awsome-statusline.click`. |
| R6.5 | PASS | main.js:10 | Imports `./menu.js` only. |
| R6.6 | N/A | | |
| R6.7 | N/A | | |
| R7.1 | PASS | main.js:81-82 | `openOverlay({ mod, kind, frame, at, props })`. |
| R7.2 | N/A | | Not an overlay itself. |
| R7.3 | N/A | | |
| R7.4 | PASS | main.js:81 | `frame: "none"` for the popup it opens. |
| R7.5 | N/A | | |
| R7.6 | N/A | | Chips are not in a draggable area. |
| R7.7 | N/A | | |
| R7.8 | N/A | | |
| R7.9 | N/A | | |
| R7.10 | N/A | | |
| R8.1 | PASS | (grep) | No hex literals. |
| R8.2 | PASS | main.js:136, 64-68 | Theme names. |
| R8.3 | PASS | main.js:136 | `chrome`. |
| R8.4 | PASS | main.js:64-69, 136 | Tokens used: `chrome`, `border`, `muted`, `dim`, `foreground`, `hover`, `blocked`, `popover`. All on the list. |
| R8.5 | manual | main.js:136 | `11.8` text, as in Herdr's workspace-status (`defaults/mods/workspace-status/main.js`). |
| R8.6 | manual | main.js:16-19 | Estimates are at zoom 1; see R2.9. |
| R8.7 | N/A | | |
| R9.1 | N/A | | |
| R9.2 | N/A | | |
| R9.3 | N/A | | |
| R9.4 | N/A | | |
| R9.5 | N/A | | |
| R10.1 | PASS | main.js:99-100 | Reads live `spaces()` and `agents()` in render; does not poll. |
| R10.2 | N/A | | |
| R10.3 | N/A | | |
| R10.4 | N/A | | |
| R10.5 | N/A | | |
| R10.6 | N/A | | |
| R11.1 | PASS | folder | `main.js`, `menu.js`, `mod.json`, `mod.schema.json`, `jsconfig.json`. |
| R11.2 | PASS | mod.json | `"place": "none"`; the layout block names it (layouts/awsome.json:197). |
| R11.3 | N/A | | |
| R11.4 | manual | | Not run by this audit. |
| R11.5 | manual | | |
| R11.6 | PASS | | One bar. |
| R11.7 | PASS | | Does not edit other mods. |
| R11.8 | PASS | layouts/awsome.json:197 | Replaces the `status` block; does not edit the shipped `workspace-status`. |
| R11.9 | PASS | folder | Ships a copy of `gpui-kit.d.ts`; not edited. |
| R11.10 | manual | | |
| R12.1 | PASS | (grep) | No `document`, `require(`, `setTimeout`. |
| R12.2 | PASS | main.js:136-140 | Draws only its own status block. |
| R12.3 | N/A | | |
| R12.4 | PASS | (grep) | No `process.run`. |
| R12.5 | N/A | | No `exec`. |
| R12.6 | N/A | | |
| R12.7 | N/A | | |
| R12.8 | manual | | |

## 3. Timers

None. No `cx.timer.every` / `after` in this mod. The bar redraws when Herdr's live data changes (agents, spaces, shared items), which is the intended design (R2.1).

## 4. Render-path side effects, module scope, kept cx

- **Render path:** `render` (main.js:97-141) reads `keys()`, `spaces()`, `agents()`, `shared(ITEMS)` and `this.width`. It builds the chip arrays each time (main.js:120-126) and calls `shrink` (main.js:129). No writes. Clean.
- **Event writes:** main.js:137 (`this.width = s.width; cx.notify()` in `on_size_change`) and main.js:76, 81 (on click only).
- **Module scope (R1.2/R1.3):** main.js:12-19 (constants), main.js:22-26 `widthOf`, 32-54 `shrink`, 57-60 `iconLabel`, 63-70 `chip`, 74-83 `click`: all pure. No mutable state. PASS.
- **Kept cx (R1.6):** none stored. Click callbacks use no cx (main.js:67, 118).
- **First paint:** `this.width == null` makes the avail `Infinity` (main.js:128), so the first frame draws every chip, then the size event shrinks it. Minor visible flicker on open.

## 5. Boundary (REQUIREMENTS 4.0 / 4.9) and duplication

**Boundary: compliant with 4.9.** It draws Herdr's native items at the spec positions and sizes (copied from workspace-status: `px 14`, `gap 16`, `11.8` text, `chrome`, `border_t`, icon `13` with `gap 6`), and a chip for each registered item (`px 6 py 2 rounded 5`, main.js:64-68). It reads `awsome-statusline.items` (main.js:120) and writes only its own `awsome-statusline.click` (main.js:76). It hands choice menus to awsome-menu through `openOverlay` with props (main.js:81), which is the service pattern.

Gaps:
1. **Who writes the click channel.** `awsome-statusline.click` is also written by awsome-menu (mods/awsome-menu/main.js:265), which 4.0 rule 2 does not allow. The status bar owns the channel; the menu should return the choice through a prop or a command, or the bar should write it when the menu reports back.
2. **Icons from another mod's folder.** main.js:14 reads `mods/workspace-chrome/*.svg` from Herdr's shipped mod. It works because Herdr ships the folder, but the bar depends on another mod's assets. Copy the three icons (`server`, `monitor`, `branch`) into `mods/awsome-statusline/icons/` (4.0 resource rule).
3. **No registrant found.** Nothing in `mods/` writes `awsome-statusline.items` yet (grep), so the bar shows only Herdr's native items. 4.9's registrations (editor items from awsome-viewer) are not implemented here.
4. **Item `agents` reserves the icon width.** main.js:113 sets `icon: true`, so `widthOf` (main.js:22-26) reserves a 13 px icon plus gap for a 6 px dot that is drawn at main.js:114. The shrink estimate is off by about 13 px.

**Duplication (outside SHARED):**
- menu.js (165 lines) is a SHARED file used here for one function (`menuFrame`, main.js:10). A 165-line copy for one pure function. Options: move `menuFrame` / `menuWidth` / `menuHeight` into a small pure file on the SHARED list.
- `hint()` (main.js:88-95) is a copy of Herdr's own workspace-status hint. Its key-caption logic duplicates `keyFor` (awsome-menu menu.js:74-80) and `keyCaps` (awsome-config main.js:43-45).

## 6. Top refactor items (ordered: performance, then correctness, then structure)

1. **[correctness, S] Divide the width by zoom, or measure.** main.js:128, 137: `avail` mixes window px with design px. Divide by `settings().zoom` (REQUIREMENTS 4.0 mod rule; R2.9). Verify on a zoomed window (manual). Effort S.
2. **[perf, S] Avoid the first-frame overflow.** main.js:128: until the size is known the bar draws every chip (`avail = Infinity`), then shrinks. Use the last known width from `shared` or lay out with the zoom-1 estimate on the first pass. Rules R2.7, R2.9. Effort S.
3. **[correctness, S] Fix the agent item width.** main.js:113 `icon: true` vs main.js:114 (6 px dot): give the item its real width in `widthOf` or use an explicit `dotPx`. Effort S.
4. **[boundary, S] Take the click channel back from awsome-menu.** mods/awsome-menu/main.js:265 writes `awsome-statusline.click`. Move the write into the bar (the menu returns the choice via a prop callback or a command the bar handles). Rule R6.4 and 4.0 rule 2. Effort S-M.
5. **[structure, S] Copy the three icons into this mod** (`mods/workspace-chrome/{server,monitor,branch}.svg`, main.js:14, 109, 111). Rule R4.8 and 4.0 resource rule. Effort S.
6. **[structure, S] Stop carrying a 165-line copy for one function.** main.js:10 imports `menuFrame` from menu.js; move the sizing functions to a pure file on the SHARED list. Effort S-M.
7. **[structure, S] Share one key-caption helper** with awsome-menu (`keyFor`) and awsome-config (`keyCaps`), and the Herdr hint. Effort S.

## Summary

- Rules: 108. PASS 37, FAIL 1, N/A 58, manual 12. FAIL: R2.9 (zoom). The 4.0 boundary item for the click channel is in section 5.
- Timers: none.
- Top 3: (1) zoom-unaware width math (main.js:128, 137); (2) the click channel written by awsome-menu (mods/awsome-menu/main.js:265); (3) first-frame overflow and the wrong agent-item width (main.js:113, 128).
