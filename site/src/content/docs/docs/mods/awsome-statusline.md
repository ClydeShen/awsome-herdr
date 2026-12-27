---
title: awsome-statusline
description: awsome-statusline is a Herdr mod that adds a bottom bar with agent quotas, worktrees, listening ports, background sessions, Git state, and editor indicators.
---

awsome-statusline is a Herdr mod that draws the bottom bar of the `awsome` layout, built from small widgets you can move or hide.

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/statusline-dark.webp" width="1600" height="32" alt="The bottom status bar" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/statusline-light.webp" width="1600" height="32" alt="The bottom status bar" loading="lazy" decoding="async" /></p>

## Where does awsome-statusline live?

Along the bottom edge, to the right of the sidebar footer. It combines Herdr host items, the Git sync indicator, and the active editor's indicators. Item menus open through [awsome-menu](/awsome-herdr/docs/mods/awsome-menu/).

## What does awsome-statusline show?

- A machine chip. Clicking it lists the address, user, and password hint the Herdr phone app needs to connect to this computer.
- The current folder, with a menu to copy its path or open it in Files, a terminal, or an external editor.
- The current branch.
- Worktrees: open one in a split pane, create one, or clean up those already merged.
- Background and settled sessions of the active space.
- Agent usage: remaining quota, reset time, and prompt cache hit rate for Claude, Codex, and Antigravity. Tick an agent to keep it on the bar.
- Listening ports: open, copy the URL, or stop the process.
- Zoom, and a jump to the bottom when a terminal is scrolled up.
- The Git sync state, published by awsome-changes.
- Editor indicators from [awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/): line and column, indent, encoding, EOL, and wrap.

## How do I rearrange it?

Long-press an item and drag it. Right-click the bar to show or hide items, or to reset the layout.

## Shortcuts

`Alt` + mouse wheel over the bar changes the zoom.

## Settings

`usage.style` sets how quotas appear on the bar: `bar`, `percent`, or `compact`.

## Works with

[awsome-changes](/awsome-herdr/docs/mods/awsome-changes/) supplies the Git sync state and handles branch checkout. [awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/) supplies the editor indicators. [awsome-menu](/awsome-herdr/docs/mods/awsome-menu/) hosts the item menus.

## Credits

New in this project, built from Herdr's own `workspace-status` mod.
