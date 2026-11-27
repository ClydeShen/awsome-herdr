> 原始审计记录（英文，haiku 子代理 2026-11-28 生成，Opus 抽查）。汇总、优先级和已核实 / 不采纳的结论见 `docs/BASELINE.md`。

# Audit: awsome-icons

Read-only audit. Paths are relative to the repo unless marked. Rules: `docs/MOD-STANDARDS.md` (R-IDs) and `docs/REQUIREMENTS.md` 4.0 (boundary; this mod is the resource kind). Official refs: `~/.config/herdr-app/herdr.d.ts`, `AGENTS.md`. Static audit only: `herdr-app check` and `status` were not run.

## 1. Metrics

| File | Lines |
|---|---|
| mods/awsome-icons/main.js | 56 |
| mods/awsome-icons/file-icons.js | 81 (byte-identical to awsome-changes, awsome-filetree, awsome-viewer/files) |
| **Total (.js, excl. gpui-kit.d.ts)** | **137** |

Other assets (not counted): `icons/` (1184 SVG, Material icon theme), `icons.json` (235 KB), `ui/` (Phosphor UI icons, about 30 SVG), two LICENSE files.

Largest: `file-icons.js` (81 lines; shared copy).

| API | Count | Where (real calls) |
|---|---|---|
| `cx.timer.every` | 0 | |
| `cx.timer.after` | 1 | file-icons.js:39 (10 s fallback, in the copy; not reached from this mod's main.js) |
| `setShared(` | 0 | |
| `exec(` | 0 | |
| `watchFolder(` | 1 | file-icons.js:37 (in the copy; not reached from this mod's main.js) |
| `nextCommand(` | 0 | |
| `openOverlay(` | 0 | |
| `cx.spawn(` | 2 | main.js:22; file-icons.js:33 (copy) |

## 2. Rule table

| Rule | Verdict | file:line | Note |
|---|---|---|---|
| R1.1 | PASS | main.js:18 | `export default class AwsomeIcons extends View`. |
| R1.2 | FAIL | file-icons.js:9 | Module-level `let table = null` is mutable state shared by every copy of this source version. The comment at file-icons.js:8 says "Read once per copy", which is wrong. |
| R1.3 | PASS | (grep) | No `globalThis`. |
| R1.4 | PASS | (grep) | No top-level await. |
| R1.5 | FAIL | file-icons.js:9, 18 | The table cache is shared across copies (same cause as R1.2). |
| R1.6 | PASS | main.js:22-25; file-icons.js:27-41 | The `cx` is passed as a parameter inside the task; none stored. |
| R1.7 | PASS | main.js:22 | Task started by the copy. |
| R1.8 | N/A | | No close method. |
| R1.9 | N/A | | |
| R1.10 | manual | | Resource view, `place: none`. |
| R1.11 | manual | | |
| R1.12 | manual | | |
| R1.13 | FAIL | main.js:22-26 | `init` starts a helper (`loadFileIcons`) with no `checking()` guard. It only reads, so no file is written. |
| R2.1 | manual | main.js:29-55 | Redraws on `cx.notify()` after the load (main.js:25). |
| R2.2 | N/A | | No timers in this mod's own code. |
| R2.3 | PASS | main.js:25; file-icons.js:31 | The spawn notifies after loading; the watch loop notifies only when the table changes. |
| R2.4 | PASS | main.js:30 | `theme()`. |
| R2.5 | PASS | (grep) | No `exec`. |
| R2.6 | N/A | | |
| R2.7 | N/A | | No `on_size_change`. |
| R2.8 | N/A | | |
| R2.9 | N/A | | |
| R2.10 | N/A | | |
| R2.11 | N/A | | |
| R3.1 | PASS | (grep) | No `setTimeout` / `setInterval`; the copy uses `cx.timer.after`. |
| R3.2 | N/A | | No `cx.timer.every`. |
| R3.3 | N/A | | |
| R3.4 | N/A | | |
| R3.5 | N/A | file-icons.js:39 | The fallback timer does not run in this mod (main.js never calls `followFileIcons`). In a consumer mod it runs only when the folder watch fails, and it does not check `window()?.visible`. |
| R3.6 | N/A | | No `window()`. |
| R3.7 | manual | file-icons.js:39 | `cx.timer.after` used repeatedly as a 10 s poll, only in the copy's fallback. |
| R3.8 | N/A | | |
| R4.1 | N/A | file-icons.js:37 | `watchFolder` path is local (`${appHome()}/mods/awsome-icons`). Not called from this mod's main.js. |
| R4.2 | N/A | file-icons.js:35-42 | The copy re-calls `watchFolder` in a loop (PASS for the copy). |
| R4.3 | N/A | | No `cancel()`; closing the copy cancels its pending calls (R4.6). |
| R4.4 | manual | | |
| R4.5 | manual | file-icons.js:36-40 | Falls back to a timer when the watch rejects (copy). |
| R4.6 | manual | | |
| R4.7 | N/A | | |
| R4.8 | PASS | main.js:50 | `image(fileIcon(...))` gives `mods/awsome-icons/icons/<name>.svg`, full colour. |
| R4.9 | N/A | | |
| R5.1 | N/A | | No `run`. |
| R5.2 | N/A | | |
| R5.3 | N/A | | |
| R5.4 | N/A | | |
| R5.5 | N/A | | |
| R5.6 | N/A | | |
| R5.7 | PASS | mod.json | No palette entry. |
| R5.8 | N/A | | |
| R5.9 | N/A | | No keyboard focus. |
| R5.10 | N/A | | |
| R5.11 | PASS | (grep) | No keys bound. |
| R5.12 | N/A | | |
| R5.13 | N/A | | |
| R5.14 | N/A | | |
| R6.1 | N/A | | No shared state. |
| R6.2 | manual | | Reference. |
| R6.3 | manual | | Reference. |
| R6.4 | N/A | | |
| R6.5 | PASS | main.js:6 | Imports `./file-icons.js` from its own folder. |
| R6.6 | N/A | | |
| R6.7 | N/A | | |
| R7.1 | N/A | | No overlays. |
| R7.2 | N/A | | |
| R7.3 | N/A | | |
| R7.4 | N/A | | |
| R7.5 | N/A | | |
| R7.6 | N/A | | |
| R7.7 | N/A | | |
| R7.8 | N/A | | |
| R7.9 | N/A | | |
| R7.10 | N/A | | |
| R8.1 | PASS | (grep) | No hex literals. |
| R8.2 | PASS | main.js:30-39 | Theme colours. |
| R8.3 | manual | main.js:38 | `background`. |
| R8.4 | PASS | main.js:31, 38-39 | `background`, `foreground`, `dim`. |
| R8.5 | manual | main.js:33-41 | 13, 12, 26 px, as designed. |
| R8.6 | manual | | |
| R8.7 | N/A | | `isLight(t.background)` is used instead of `settings().dark` (file-icons.js:57-62), which the rule does not require. |
| R9.1 | N/A | | No localStorage. |
| R9.2 | PASS | file-icons.js:47-53 | JSON read in `try`, returns null on failure. |
| R9.3 | PASS | file-icons.js:48 | Reads `icons.json` from `appHome()`; writes nothing. |
| R9.4 | N/A | | |
| R9.5 | N/A | | |
| R10.1 | N/A | | |
| R10.2 | N/A | | |
| R10.3 | N/A | | |
| R10.4 | N/A | | No `exec`. |
| R10.5 | N/A | | |
| R10.6 | PASS | main.js:44-53 | Seven sample rows; the 1184-icon folder is not listed. |
| R11.1 | PASS | folder | `main.js`, `file-icons.js`, `mod.json`, `mod.schema.json`, `icons/`, `ui/`, `icons.json`, LICENSE files. |
| R11.2 | PASS | mod.json | `"place": "none"`. |
| R11.3 | N/A | | |
| R11.4 | manual | | Not run by this audit. |
| R11.5 | manual | | |
| R11.6 | PASS | | Resource mod. |
| R11.7 | PASS | | |
| R11.8 | PASS | | Not a shipped mod. |
| R11.9 | PASS | folder | Not edited. |
| R11.10 | manual | | |
| R12.1 | PASS | (grep) | No `document`, `require(`, `setTimeout`. |
| R12.2 | PASS | main.js:29-55 | Draws only inside its own view. |
| R12.3 | PASS | file-icons.js:37 | Watches only its own folder; no exec or network. |
| R12.4 | PASS | (grep) | No `process.run`. |
| R12.5 | N/A | | |
| R12.6 | N/A | | |
| R12.7 | N/A | | |
| R12.8 | manual | | |

## 3. Timers

None in this mod. `main.js` has no timer and never calls `followFileIcons`, so the watch loop and its 10 s fallback (file-icons.js:25-44) do not run here. In the consumers (awsome-changes, awsome-filetree, awsome-viewer), each copy of that loop runs its own `watchFolder` on `mods/awsome-icons` and, only if the watch fails, a 10 s one-shot (file-icons.js:39). Classification of that fallback: (b) external-data gate. Not checked here whether the consumers' copies pause when the window is hidden (R3.5 FAIL in principle).

## 4. Render-path side effects, module scope, kept cx

- **Render path:** `render` (main.js:29-55) only reads `theme()` and `this.table`, and calls `fileIcon` (pure) and `isLight` (pure). No writes. Clean.
- **Module scope (R1.2/R1.3/R1.5):** `let table = null` (file-icons.js:9) and `const POLL_MS` / `RULE_PARTS` (file-icons.js:10-12). `table` is the only mutable module state in the repo's copies of this file; it is shared by every copy, so `reread` in one copy changes the table seen by all. The fix is in section 6, item 1.
- **Kept cx (R1.6):** none stored. `show(cx, reread)` (file-icons.js:27-32) gets the `cx` from its caller.

## 5. Boundary (REQUIREMENTS 4.0) and duplication

**Boundary: compliant.** It is a 资源 mod (4.0 table): it owns the icon files and reads them by path. It does not write shared state and does not run programs. The view (`main.js`) is a demo panel, which 4.0 does not forbid.

**Duplication (SHARED):** `file-icons.js` (81 lines) is byte-identical in awsome-changes, awsome-filetree, awsome-viewer/files and here (`scripts/ui-check.py:20` SHARED). Allowed by the list, but:
- In this mod the watch loop (`followFileIcons`, file-icons.js:25-44) has no caller: dead code here, kept only to stay identical with the copies. Changing the shared copy requires changing the dead branch in four places.
- The watch / reread logic is three independent loops in the consumers. Each watches the same folder.

## 6. Top refactor items (ordered: performance, then correctness, then structure)

1. **[correctness, S] Make the table per copy.** file-icons.js:9, 18: replace the module-level `table` with state on the view (`view.fileIcons`, already used at file-icons.js:26-31), and fix the comment at file-icons.js:8. Rules R1.2, R1.5. Effort S (it is a SHARED file: change all four copies together).
2. **[perf, S] Keep one folder watch for all consumers.** The consumers (awsome-changes, awsome-filetree, awsome-viewer) each run a watch loop on `mods/awsome-icons` (file-icons.js:33-43 in each). Only the first watch is needed per copy; a single watcher per process would avoid repeated reads of the 235 KB `icons.json` after an update. Measure before changing (REQUIREMENTS 4.0 says one watcher on a folder is cheap). Effort S-M.
3. **[correctness, S] Guard `init` with `checking()`.** main.js:22-26 starts the load during `herdr-app check`. Read-only, but Rule R1.13 says guard helpers. Effort S.
4. **[structure, S] Remove the dead watch loop from this mod's copy** only if the SHARED rule is changed to allow a per-mod copy (see item 2). Otherwise leave it and note it. Effort S.
5. **[structure, S] Fix the stale comment** file-icons.js:8 ("Read once per copy") as part of item 1.

## Summary

- Rules: 108. PASS 29, FAIL 3, N/A 59, manual 17. FAILs: R1.2 and R1.5 (module-level cache shared by copies, file-icons.js:9), R1.13 (no `checking()` guard, main.js:22-26).
- Timers: none run in this mod. The copy's 10 s fallback (file-icons.js:39) and the watch loop run in the three consumer mods only when the watch fails or the copy is used.
- Top 3: (1) module-level `table` shared across copies (file-icons.js:9); (2) three independent watch loops on one folder in consumers; (3) dead watch loop in this mod's copy (file-icons.js:25-44).
