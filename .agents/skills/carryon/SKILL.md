---
name: carryon
description: Manual session handoff loader. Use ONLY when the user explicitly invokes carryon or asks to resume from HANDOFF.md in a new session.
---

# Carryon: Clean Session Resume

Resume work from `HANDOFF.md` with minimal context load and consistent project continuity. Do not duplicate rules from `CLAUDE.md`, `docs/RULES.md`, or `docs/REQUIREMENTS.md`—load only the targeted sections needed for the current task.

## 1. Orient from `HANDOFF.md`

1. Read `HANDOFF.md` at the repo root.
2. Run `git status --short` and `git log -1 --oneline` to verify that the current branch, HEAD commit, and working-tree state match `HANDOFF.md`.
   - If they diverge, report the exact discrepancy before making edits.

## 2. Load Minimal Context on Demand

Keep the context window clean—never dump whole spec files when a targeted section suffices:

- Read **only** the specific `docs/REQUIREMENTS.md` section(s) named in `HANDOFF.md` for the next task (locate with `Select-String` / `rg` first).
- Consult `CLAUDE.md` and `docs/RULES.md` on demand for the task's domain (UI design intent, Herdr API facts, Trust Contract, language split: Chinese with user/docs, English for code/comments/UI/commits).

## 3. Start or Confirm

Follow the working principles and boundaries in `HANDOFF.md`:
- Align UX with VS Code within actual Herdr host capabilities (`gpui-kit.d.ts` / `herdr.d.ts`); avoid brittle hacks.
- Fix clear bugs encountered along the way (with tests) without adding unrequested features.
- Never push to a remote unless explicitly asked.

Decide how to proceed:
- **With directive** (e.g., `carryon start`, `carryon go`, or a specific task): begin executing the handoff's next task immediately.
- **Bare invocation** (`carryon`): present a brief status summary (branch/HEAD, working-tree state, next target, key caveats) and ask the user to confirm starting.

## 4. Session Closeout (Delivery Loop)

Before finishing a session's main task:

1. Run `npm run check` (0 errors, 0 warnings). On Windows PowerShell, prepend `C:\Program Files\Git\usr\bin` to `$env:PATH`; if `sh.exe` hits `NtCreateDirectoryObject` in sandbox, run `herdr-app check`, `npm run sync`, and `git commit` outside sandbox.
2. For any modified mod: run `herdr-app check mods/<mod>` and `npm run sync -- <mod>`.
3. Commit locally using Conventional Commits (pure English ASCII); do not push.
4. Rewrite `HANDOFF.md` (gitignored) with the new HEAD, branch/ahead count, completed summary, pending user-test items, and the next session's single target.
