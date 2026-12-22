---
trigger: model_decision
description: Herdr host runtime APIs, gpui-kit constraints, virtual list pitfalls, overlay lifecycle, and hc CLI reference.
---

# Herdr Runtime & API Reference

Authoritative source: `herdr-app` (`defaults/AGENTS.md`, `defaults/herdr.d.ts`, `src/mods.rs`, `defaults/mods/`) plus each mod's generated `gpui-kit.d.ts` and `jsconfig.json`. Always verify exact signatures in `.d.ts` before guessing.

## 1. Runtime Capabilities & Limits

- **No DOM / Node**: No HTML, CSS, webviews, `setTimeout`, `document`, `URL`, or arbitrary npm runtime packages. Bundle pure-JS npm libraries into the mod folder if needed; React/shadcn components cannot run directly.
- **Allowed built-ins**: `path`, `fs/promises` (read home; write only under `~/.config/herdr-app`), `fetch`, `crypto`, `os`.
- **Drawing & built-in components**: `PathBuilder` + `paint_path`, shadows, rounded corners, opacity, `transition` (spring), `loop`, `.frames([...], ms)`, `svg(...).spin(ms)` (no gradients). Built-ins from `gpui-base` / `gpui-component`: `Button`, `Switch`, `Tabs`, `Table`, `Popover`, `Select`, `Input`, `Textarea`, `Slider`, `Accordion`, `v_virtual_list` / `h_virtual_list`, `ScrollHandle`, `Editor` (`EditorState.selected_range()` uses UTF-16 offsets; no selection-change event), `TextView` (Markdown, supports `on_selection_change`).
- **Processes (`exec`)**: Runs in the user's real shell environment without stdin; default `timeout` 30,000 ms (max 600,000 ms); pass `on: space.machine` for remote spaces.
- **Theme tokens**: Always use `theme()` semantic tokens (`background`, `canvas`, `chrome`, `surface`, `popover`, `raised`, `hover`, `selected`, `border`, `input`, `foreground`, `muted`, `dim`, `accent`, `accent_foreground`, `solid`, `solid_foreground`, `selection`, `working`, `blocked`, `done`, `idle`, `unknown`, `ansi0..15`). Check dark/light via `settings().dark`.

## 2. Lifecycle, Rendering & Virtual Lists

- **Module scope**: Each mod's `main.js` executes once per source version and is shared across instances; each instance gets its own `View` object and tasks. Never use top-level `await` or `globalThis`.
- **View methods**:
  - `init(props, cx)`: Runs once per instance. During `herdr-app check`, `init()` runs with `window() === null`; guard timers, watchers, I/O, and command loops with `if (checking()) return;`.
  - `render(cx)`: Re-runs on `cx.notify()` and live Herdr state changes (`spaces()`, `agents()`, `terminals()`, `panes()`, `focused()`, `layout()`, `theme()`, `settings()`, `window()`). Keep `render` side-effect-free; defer state/focus updates via `later()`.
  - `async close(cx)`: Optional cleanup on pane/tab/slot/overlay close or app exit (250 ms budget; hidden instances are not called). Never name custom helper methods `close` (use `dismiss`).
- **Hidden blocks & wakeup ordering**: Hidden layout blocks (`hidden: true` or inactive stack children) stay alive in memory but do **not** run `render(cx)` while hidden, so instance fields tracking live Herdr state (e.g. active space) can be stale when a sibling wakes the block via `*.requests` + `layout.show`. Always consume incoming `*.requests` **before** running space/visibility reconciliation that can call `layout.hide`, and drain pending requests inside the reconciliation handler as a safeguard.
- **Virtual list pitfall**: `v_virtual_list` / `h_virtual_list` require an explicit container height (a pure `flex_1()` chain renders blank). **Never register event handlers** (`on_click`, `on_hover`, etc.) inside a virtual list row — Herdr throws silently (`status.errors` stays empty) and renders zero rows. Use `on_item_click(key, cx)` and `on_item_secondary_click` on the list itself; `hover` styles and `tooltip` work on rows.
- **Draggable areas**: Call `stop_propagation` on interactive controls inside draggable regions.
- **Window activity**: `herdr.d.ts` documents `window()?.visible`, while official `files`/`changes` mods use `window()?.active`. Use `window()?.active` for pausing background polling.

## 3. Files, Watchers & Storage

- **`watchFolder(dir)`**: Local spaces only. One-shot promise resolving with changed paths (re-await in a loop); exposes `.cancel()` (resolves `[]`). Limit: 64 pending watches; Linux skips gitignored dirs and rejects trees over 4,096 non-ignored dirs.
- **Assets**: Reference images/SVGs relative to `~/.config/herdr-app`: `image("mods/<name>/logo.svg")` (full color), `svg("mods/<name>/icon.svg")` (tinted by text color).
- **Storage**: `localStorage` is scoped per mod + props and persists across restarts. `shared(key)` / `setShared(key, val)` is readable by all mods and **triggers a global redraw of all mods** on every write. Publish agent navigation order with `setAgentOrder`.

## 4. Commands, Focus, Overlays & `hc`

- **Commands (`run(name, args)`)**: Pass all required arguments; target IDs (`id`, `pane`, `space`, `terminal`) must be strings; unknown args throw. `<mod>.<command>` routes only to visible instances listening on `nextCommand()`. Set `"focusable": true` in `mod.json` so `pane.go` can focus the view.
- **Keyboard focus**: `this.h = cx.focus_handle()`, `.track_focus(this.h).on_key_down(...)`, `this.h.focus()`. Mod keybindings live in `keys.json` under `mod:<name>`.
- **Overlays (`openOverlay`)**: Returns an overlay ID (read via `props().overlay`); close with `closeOverlay(id)`. `Esc` closes the topmost dialog/popup automatically. `frame: "none"` removes host border/radius/shadow; `kind: "window"` floats above layout and below dialogs.
- **Link handlers**: Declare `link_handlers` in `mod.json` and export `handleLink(click)` in `link.js`, returning `"handled"` or `"pass"` within 30s (no UI allowed).
- **`hc` CLI**: `hc send <t> <text>` (`--if idle|working`, `--force`, `--json`), `hc keys <t> enter|esc|...`, `hc read <t>`, `hc put`. Starting agents may drop early messages.
- **Manifest `place`**: Set `"place": "none"` for layout-managed mods; non-`none` or newly seen mod folders auto-dock into the active layout.
