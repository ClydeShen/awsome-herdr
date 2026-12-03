---
name: herdr-upgrade
description: Adapt the mods to a new Herdr release. Use when herdr-app or herdr-core was upgraded, or a new Herdr release is out.
---

# Herdr upgrade

Same process every release, so the work turns into a pipeline over time. Each run reuses the script and the case log below, then moves one more manual step into the script.

## 1. Gather evidence

1. Fast-forward the reference source: `git -C ../herdr-app pull --ff-only` (clone <https://github.com/herdrdev/herdr-app> there if missing).
2. Read the old versions: the last entry in the case log below.
3. Run `python scripts/herdr-upgrade-report.py --from <old app tag> --to <new app tag> --core-from <old core tag> --core-to <new core tag> > bot/research/upgrade-report-<new>.md`.
4. Read `herdr-app status` for runtime `errors` on the live window.

**Done when:** the report exists, exit code is noted (1 = a certain break), and live errors are read.

## 2. Triage

Put every changelog bullet, every herdr.d.ts diff line and every touched built-in mod into exactly one bucket:

- **break**: something our mods do stops working or is wrong under the new release (removed import, changed default, new mode like WSL that a platform branch mishandles). Check the platform list in report section 4 against every new environment the release adds.
- **simplify**: Herdr now provides what we built ourselves (example: `agents()[].since` replacing our own state-change record). Delete our copy.
- **opt-in**: a new capability our layout or mods only get by declaring it (Look options, header styles, layout keys). Needs the user's decision.
- **free**: fixes we inherit without code (core send, env, CPU).
- **n/a**: does not touch our mods; say why in one line.

For each built-in mod our layout embeds (report section 3) and each new built-in feature, compare against the matching awsome mod: Herdr's own code is the reference (`herdr-first`).

**Done when:** every bullet and diff line has a bucket; none is left unread.

## 3. Report and decide

Tell the user, in their language: compatibility verdict first, then break, simplify, opt-in (as a table with the trade-off), free. Recommend: break and simplify now; opt-ins one by one. Wait for the user's choice of opt-ins.

## 4. Build

1. Write a spec in `bot/research/`: one task per mod owner (docs/ARCHITECTURE.md), the rules from CLAUDE.md, and the demo-instance rule below.
2. Dispatch executors per task; review their diffs against the spec.
3. Live checks and screenshots run only in the isolated demo instance (`HERDR_APP_HOME`, `HC_SESSION`, `XDG_STATE_HOME` pointing at a temp home, launched separately from the user's window). The user's own Herdr gets `npm run sync` only after approval.

**Done when:** `npm run check` passes, `herdr-app check` passes for every changed mod, dark and light screenshots of every UI change are approved by the user.

## 5. Record

1. Append a case to the log below: versions, one line per bucket item, what the next run should reuse.
2. Promote one repeated manual step into `scripts/herdr-upgrade-report.py` or a check, and delete its text here.

## Pipeline roadmap

Automated now: changelogs, API diff, removed-import break detection, embedded and copied built-in mod diff (`COPIED` in the script: add a line whenever we copy a built-in mod), Look options listing, platform branch list, `herdr-app check` on every mod.

Next candidates, in order: a scheduled workflow that detects a new herdr-app or herdr-core tag and opens an issue with the report; a check that every Look option in Herdr's main layout is declared in `config/layouts/awsome.json`; WSL-mode tests in CI for every files/commands platform branch.

## Case log

### herdr-app 0.1.18 -> 0.1.20, herdr-core 0.1.20 -> 0.1.23 (2026-12-04)

- break: WSL mode (`settings().wsl`): local exec and files run in the distro with Linux paths while `window().platform` stays "windows". Fixed with shared `host-os.js` (`filesPlatform`, `inWsl`, `wslExplorer`, `wslOpen`); keys and labels keep the window platform.
- simplify: awsome-sidebar recency now reads core `agents()[].since`; the local record is only the fallback for null.
- opt-in, taken: Settings > Look options (`pane_gaps`, `sidebar_button`, `space_marks`, `helpers`) declared in `config/layouts/awsome.json`, read with `layoutOptions()`; letter space marks copy `sheet-side/spaces.js`.
- opt-in, declined for now: program-colored pane header (`program_background`), rounded pane corners.
- free: `hc send` 60 s wait fix (agent-send), terminal env no longer inherited from the core's starter, built-in Files/Changes CPU sharing (ours already pauses when the window is inactive).
- reuse next time: the report script; the bucket table format; the demo-instance spec rules.
