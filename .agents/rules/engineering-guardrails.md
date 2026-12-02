---
trigger: model_decision
description: Engineering guardrails for awsome-herdr mods, state ownership, timers, processes, file safety, tests, and programmatic checks.
---

# Engineering Guardrails

Rules enforced by `npm run check` (oxfmt, oxlint + sonarjs, dependency-cruiser, knip, `scripts/ui-check.py`, node tests, `herdr-app check`) and `.githooks/` are not repeated here. Keep baselines strictly non-increasing; ask the user before relaxing any baseline or adding a `Relaxes-check:` commit footer.

## 1. Mod Ownership, Settings & Shared State

- **One owner per data domain**: Assign features by the data they act on (see `docs/ARCHITECTURE.md`), not by display name. Consume external tools and other mods' outputs; keep project build/lint/format tools outside mods.
- **Standalone resilience**: Each mod must run cleanly when installed alone. Detect sibling mods solely by checking `mods/<name>/mod.json` existence; omit optional decorations silently when absent.
- **Single source of truth for settings**:
  - Route user-configurable mod options through `awsome-config` (`mod.schema.json` + `mod.json` `settings`).
  - Keep shortcuts solely in `keys.json` (read/written directly by `awsome-config`); keep `keys.*` out of `mod.json` and `DEFAULT_SETTINGS`.
  - Use `localStorage` for 1-click toolbar UI state rather than `default.*` settings, and keep redundant defaults out of `mods/*/mod.json`.
  - Keep user appearance overrides in `settings.json`, read via `settings()`.
- **Cross-mod requests & shared keys**:
  - Store instance state on `this` in `constructor`/`init`. Document any intentional cross-instance cache.
  - Write only your own `<mod>.*` keys in `setShared`. Send cross-mod requests by writing your own entry `<mod>` with `n: Date.now()` in `<owner>.requests`.
  - Consume other mods' events (such as status bar clicks) via monotonic timestamps (e.g., `lastClickAt`) rather than clearing another mod's shared key.
  - Broadcast `setShared` only when values actually change and only for low-frequency, user-intent data; keep pointer/cursor state local to the instance.
- **`SHARED` pure modules**: Place byte-identical pure helpers at `mods/<mod>/<name>.js` so `ui-check.py` C5 guards parity automatically. Stateful or UI-owning code belongs in a single owner mod, never duplicated as `SHARED`.

## 2. State Convergence, Caching & Timers

- **Stale-While-Revalidate LRU**: When switching files, Spaces, or Diffs, serve bounded instance-level LRU caches immediately (`0ms`) and validate silently in the background to avoid `Loading...` flashes. Parallelize independent I/O and reuse caller context.
- **Coarse convergence over micro-tracking**: For idempotent work (refresh, cache sweep, debounce, reflow), converge via coarse dirty/running flags at natural boundaries rather than maintaining fine-grained timestamps or counters. Keep strict sequential queues for non-idempotent writes (Git writes, file moves/deletes, undo stacks).
- **Completion callbacks over polling**: Chain follow-up work via `finally` drain callbacks rather than polling your own boolean lock (`this.busy`) on a `cx.timer`.
- **Timers & due-gate polling**:
  - Use timers only for external data polling (never poll live Herdr state). Run at the slowest frequency the data requires.
  - Pause background polling when `!window()?.active` and refresh once on return.
  - Keep `watchFolder` local-only, paired with a due-gate polling fallback (Linux inotify limits).
  - Respect the performance budget: hidden mod instances still run timers; keep synchronous timer callbacks `<= 2ms` and total timer CPU `<= 2ms/s` per mod.
  - Use optimistic UI updates on user actions, letting disk/Git reconciliation follow.
  - Use fresh `cx` passed into each callback; use `cx.timer.after` for one-shot delays.

## 3. Processes, Git, Paths & File Safety

- **Processes**: Batch work and run via `sh` / `cmd` rather than spawning per-file processes. Serialize Git reads (coalescing concurrent requests into one pending rerun). Build pure-function parsers tested against real CLI output fixtures.
- **Environment-accurate probes**: Probe tool availability in the target execution environment (`hc exec` or mod `exec`), not the local dev shell.
- **Agent messaging**: Send keys or text to an agent terminal only after confirming `status` is `idle` or `done` and reading the screen; skip `null` or `blocked` states and never answer interactive agent prompts automatically.
- **Cross-platform paths & scripts**: Write scripts in POSIX `sh` and branch runtime behavior on `window().platform` (support recent ~5 years of Windows, macOS, Linux). When normalizing Windows paths, if slash-collapsing (`[\\/]+` -> `/`) runs first, strip the verbatim prefix with `/^\/+\?\//` and include a `\\?\c:\...` unit test.
- **File & Git safety**:
  - Route all user-initiated deletions to the system Recycle Bin / Trash via `trash.js` (no in-app undo for deletes).
  - Support `Ctrl+Z` / `Cmd+Z` undo only for low-risk filetree operations (create, rename, move) while the filetree has focus.
  - Require confirmation before destructive Git operations (`discard`, `reset --hard`, `clean`); enable `Don't ask again` only on recoverable actions (e.g., snapshot-backed discard).
  - Write mod persistent state/drafts/backups solely under `~/.config/herdr-app/data/<mod>/`.

## 4. Trust Contract, Testing & Check Promotion

- **Trust Contract**: Trust Herdr APIs (`.d.ts`) and sibling module contracts. Omit defensive `try/catch`, `?.`, or `??` fallbacks around guaranteed host fields or already-guarded helpers.
- **Behavioral tests over brittle snapshots**: Test observable behavior through narrow public interfaces. Avoid `Object.keys(mod)` export-snapshot tests and avoid mocking private View-mixin `this` internals.
- **Promote repeated rules**: When the same rule reminder appears in `>= 3` code comments, promote it to a check in `scripts/ui-check.py` with a fault-injection case in `scripts/check-checks.py`, then delete the comments.

## 5. Repository & Agent Workflow

- Never edit generated `AGENTS.md` or `.d.ts` files (Herdr overwrites them). Official built-in mods are read-only unless cloned via `mod.clone`.
- Build agent-agnostic features using Herdr commands only; avoid branching logic for specific agent CLIs.
- Keep all tracked documentation, code, comments, UI copy, and commits in English (ASCII-only commits).
- Never `git push` unless the user explicitly asks.
- Never `live-sync` a mod while a subagent is still editing it; restore probes from pre-injection backups.
- Avoid disruptive tests in a live user window (`hc run --bg` for terminal tests; announce before changing themes or opening dialogs).
