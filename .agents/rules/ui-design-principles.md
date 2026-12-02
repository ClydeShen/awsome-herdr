---
trigger: model_decision
description: UI/UX design principles, native Herdr alignment, interaction conventions, copy restraint, keybinding stability, and visual verification.
---

# UI & Design Principles

Design tokens, icons, flows, and conventions live in `design/` (`tokens.json`, `icons.json`, `flows.json`, `conventions.json`) and `config/themes/sources.json`, verified by `scripts/ui-check.py`.

## 1. Visual System & Native Alignment

- **Source-backed values (I1)**: Derive every color, size, radius, and spacing value from `design/tokens.json` (`shadcn/ui`, Apple HIG, or Herdr's own mods). Never tune colors or pixel sizes by intuition.
- **Theme contrast & surface discipline (I1, I3)**:
  - Use `dim` only for intentionally de-emphasized decorative metadata; use `muted` for readable secondary text.
  - Avoid vertical dividers other than indicator bars, 2px colored focus rings, full-row solid fills, colored pill tags, gradients, or decorative animations.
  - Keep text buttons styled consistently (`raised` background, `input` border, `foreground` text; `blocked` for danger).
- **Whole-surface grid alignment (I2)**: Design all states, parts, and alignment lines of a surface together before coding. Keep sibling panels in the same layout slot (e.g., Files & Changes) identical in header height, button size, and content alignment.
- **Minimum-width & max-data design (I2)**: Design every row for minimum panel width and maximum data (e.g., `1,000` changes): compact format first -> priority-based hiding (move hidden details to tooltip) -> truncation last; never wrap single-line rows.
- **Native Herdr patterns (I8)**: Match Herdr's built-in elements (`pane`, `menu`, `confirm`, `tabs`, `spaces`, `files`, `peek`) by target object and interruption level. Reuse Herdr's `confirm` for simple command confirmations. Reserve centered dialogs for blocking decisions; place frequent/lightweight inputs inline inside their target panel.

## 2. Interaction, Boundaries & Copy Restraint

- **Round-trip affordances (I4)**: Register every new navigation or mode transition in `design/flows.json` with symmetric forward and return paths (mouse-to-mouse, keyboard-to-keyboard) and a clear post-action screen state.
- **Common software conventions (I4)**: Before designing or inheriting any interaction, document at least two mainstream references (VS Code, Windows Explorer, macOS Finder, Chrome, Herdr) in `design/conventions.json`.
- **Proximity & four-boundary separation (I9, I13)**:
  - Place controls next to the object they act on; reserve panel headers for container-level actions; keep `Close` as the top-rightmost action.
  - Separate action, UI, module, and code boundaries: when reusing underlying helpers (e.g., commit details for stashes), preserve the original object's full data semantics and keep high-frequency next actions 1 click away in place.
  - Context menus show only actions valid for the entire selection (unavailable items disabled with a reason tooltip) in fixed group order: Open -> New -> Edit -> Organize -> Copy/Reveal -> Separator -> Danger.
- **Complete, selectable outcomes (I10)**: Ensure requested content is visible (auto-expand if collapsed), avoid duplicate surfaces for the same file, make readable text selectable (`Editor` / `TextView`), and end scrollable lists with `panel.end` spacing.
- **Copy & tooltip restraint (I3, I5)**:
  - Omit text when layout, icons, or convention already communicate the meaning.
  - Add tooltips only for color-encoded state, off-screen facts, or truncated text.
  - Register every action icon in `design/icons.json` (one icon, one meaning across the entire workspace).
- **Keybinding stability**: Keep `config/keys.merge*.json` and `format: "key"` defaults frozen unless the user requests a change. Avoid `ctrl-alt-<letter>`, `option-<letter>`, standalone `ctrl-<letter>`, and shift-punctuation bindings; never bind Herdr-reserved keys (`alt-up/down`, `alt-1..9`, `alt-h/j/k/l`, `alt-left/right`, `ctrl-1..`, `ctrl-alt-shift-escape`).

## 3. UI Delivery Workflow

1. **Spec first**: Define complete dimensions, tokens, states, and boundaries in `docs/ARCHITECTURE.md` / `design/*.json` before editing mod code.
2. **Cross-check**: Validate against `ui-ux-pro-max` and check all visible mods on screen for duplicate info, terminology, or icon collisions.
3. **Preview & verify (I6)**: Show dark and light theme previews for visual confirmation before finalizing. After syncing into Herdr, verify live rendering programmatically (`python scripts/ui-open-check.py <mod>` for popups, `python scripts/ui-shot-check.py` for layouts) and provide an interactive test checklist for mouse/drag/keyboard behaviors.
