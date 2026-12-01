---
trigger: model_decision
description: Engineering guardrails for awsome-herdr mods, settings, tests, path normalization, and programmatic checks.
---

# awsome-herdr Engineering Guardrails

1. **Single Source of Truth for Settings & State**
   - Shortcuts live solely in `keys.json` (read/written directly by `awsome-config`); never mirror `keys.*` into `mod.json` or `DEFAULT_SETTINGS`.
   - Never add `default.*` settings for UI states already persisted in `localStorage` with 1-click toolbar toggles, and never ship redundant default values in `mods/*/mod.json`.
   - Never write another mod's `shared("<owner>.*")` state key (consume clicks/events via monotonic timestamps such as `lastClickAt`).

2. **Completion Callbacks over Self-State Polling**
   - Never poll your own boolean lock (e.g., `this.busy`) on a `cx.timer`; enqueue follow-up callbacks and drain them in `finally`.

3. **Narrow Deep-Module Interfaces & Behavioral Tests**
   - Test observable behavior through narrow public interfaces; never write `Object.keys(mod)` export-snapshot tests or mock private View-mixin `this` internals.

4. **Cross-Platform Path Normalization Order**
   - When normalizing Windows paths, if slash-collapsing (`[\\/]+` → `/`) runs first, strip the verbatim prefix with `/^\/+\?\//` (since `\\?\` collapses to `/?/`), and always include a `\\?\c:\...` unit test.

5. **Programmatic Check Promotion & `SHARED` Placement**
   - When the same rule reminder appears in ≥ 3 code comments, promote it to a check in `scripts/ui-check.py` + a fault-injection case in `scripts/check-checks.py`, then delete the comments.
   - Place byte-identical `SHARED` modules at `mods/<mod>/<name>.js` (mod root) so `c5_shared` in `scripts/ui-check.py` checks them automatically.
