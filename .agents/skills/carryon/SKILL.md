---
name: carryon
description: Resume a session from HANDOFF.md. Use only when the user invokes carryon or asks to resume from HANDOFF.md.
---

# Carryon

Resume work from `HANDOFF.md` with minimal context load and checkable gates.

## 1. Verify State

1. Read `HANDOFF.md`.
2. Run `git branch --show-current`, `git log -1 --oneline`, and `git status --short`.
3. Compare the output with the branch, HEAD, and working-tree state in `HANDOFF.md`.
4. If any item differs, stop and report the exact difference before editing files.

**Done when:** Reported state matches `HANDOFF.md`, or the difference is reported to the user.

## 2. Load Targeted Context

1. Search `docs/REQUIREMENTS.md` for the section headings named in `HANDOFF.md`'s next target, and read only those sections.
2. Read `CLAUDE.md` and the relevant section of `docs/RULES.md` only when the task changes code, UI, or git state.
3. Follow the working principles, scope limits, and platform notes in `HANDOFF.md`.

**Done when:** Only the target spec section and applicable rules are in context.

## 3. Branch on User Input

- If the user passes a directive with `carryon` (for example `carryon start` or a task), start the next target from `HANDOFF.md`.
- If the user invokes `carryon` alone, output a 4-line brief (branch and HEAD, working-tree state, next target, open blockers) and wait for confirmation.

## 4. Close the Session

Complete every gate in order after the main task finishes:

1. Run `npm run check` using the platform setup in `HANDOFF.md`, and confirm 0 errors and 0 warnings.
2. If any mod changed, run `herdr-app check mods/<mod>` and `npm run sync -- <mod>`, and confirm 0 errors.
3. Create a local commit with an English ASCII Conventional Commit message. Leave the remote unpushed unless the user requests a push.
4. Rewrite `HANDOFF.md` with the new HEAD, branch and ahead count, completed work, pending user-test items, and the next single target.

**Done when:** All checks pass, modified mods are synced, the local commit is created, and `HANDOFF.md` matches the new HEAD.
