# awsome-herdr

VS Code-inspired workspace setup for [Herdr](https://herdr.dev/): 9 coordinated mods under `mods/awsome-*`, layout/theme/keybinding configs under `config/`, and POSIX shell installers (`install.sh`, `sync.sh`).

**Language policy**: Keep all tracked documentation, code, comments, UI copy, and commit messages in English (commits are ASCII-only). Reply to the user in the language they use.

**Agent output**: research, reviews, analyses, specs and reports that agents produce while working go in `bot/` (git-ignored; research in `bot/research/`), never in tracked folders.

## Context Pointers

Load only what the current task requires:

| When working on... | Read |
| --- | --- |
| Mod code, state, timers, processes, safety, tests | [`.agents/rules/engineering-guardrails.md`](.agents/rules/engineering-guardrails.md) |
| Herdr APIs, `gpui-kit`, virtual lists, overlays, `hc` | [`.agents/rules/herdr-api.md`](.agents/rules/herdr-api.md) |
| UI changes, tokens, layout alignment, copy, keybindings | [`.agents/rules/ui-design-principles.md`](.agents/rules/ui-design-principles.md) |
| Mod ownership, layout zones, shortcuts, open decisions | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| Quality gates, live-sync, PRs, CI tooling | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| A new herdr-app or herdr-core release | [`.agents/skills/herdr-upgrade/SKILL.md`](.agents/skills/herdr-upgrade/SKILL.md) |

## Core Workflow

1. **Inspect before building**: Check Herdr's built-in mods (`~/.config/herdr-app/mods/`) and generated `gpui-kit.d.ts` / `herdr.d.ts` first; borrow patterns, never paste whole upstream modules without asking.
2. **Glue over custom logic**: Prefer Herdr commands and `gpui-component`, then single-file bundled pure-JS npm libs, then mature CLI tools via `exec`. Alert the user if custom logic grows significantly.
3. **Respect boundaries**: Route features to the mod that owns the underlying data (`docs/ARCHITECTURE.md`), and route user-facing options through `awsome-config`.
4. **Spec & preview UI**: Define dimensions, tokens, flows, and conventions before editing UI; show dark/light screenshots for confirmation before finalizing.
5. **Verify**: Run `npm run check` before committing, `herdr-app check mods/<name>` and `npm run sync -- <name>` after mod changes, and `python scripts/ui-open-check.py <mod>` / `python scripts/ui-shot-check.py` after UI changes.

## Herdr CLI Quick Reference

- `herdr-app check mods/<name>` — Load and validate a mod in Herdr.
- `herdr-app status` — Inspect runtime `errors` and active overlays.
- `herdr-app shot <file.png>` — Capture the live Herdr window for visual inspection.
- `herdr-app do layout.select '{"stack":"panel-body","child":"changes"}'` — Switch side panel (`changes` or `files`).

## Runtime Pitfalls (Not Caught by Static Checks)

- **Render timeout**: Views taking too long to render abort with `"This view could not be re-rendered"` and no log. Benchmark long lists first (e.g., `awsome-changes` caps `limits.files` at `200`).
- **Silent blank virtual lists**: If a virtual list renders blank with empty `status.errors`, check for row-level event handlers (`C20`) or missing explicit container height; temporarily wrap the row renderer in `try/catch` to surface runtime errors on screen.
- **Unloading a running mod**: Removing a live mod folder causes repeated `... does not exist` errors until Herdr restarts.
- **Backslash escaping in shell commands**: Paired `\\` in command strings collapses to `\`; use `String.fromCharCode(92)` or `[/]` in regexes and edit files with `Edit` / `Write` tools.
- **Visual-only verification**: Agent tools can capture screenshots but cannot click, drag, or right-click; list interactive behaviors for the user to verify.
