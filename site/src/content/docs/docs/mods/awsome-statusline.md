---
title: awsome-statusline
description: awsome-statusline is a Herdr mod that adds a bottom bar with machine info, a branch picker, agent counts, Git sync state, and editor indicators.
---

awsome-statusline is a Herdr mod that draws the bottom bar of the `awsome` layout, combining Herdr's host items with Git and editor status.

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/statusline-dark.webp" width="1600" height="36" alt="The bottom status bar" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/statusline-light.webp" width="1600" height="36" alt="The bottom status bar" loading="lazy" decoding="async" /></p>

## Where does awsome-statusline live?

Along the bottom edge, to the right of the sidebar footer. It combines Herdr host items, the Git sync indicator, and the active editor's indicators. Item menus open through [awsome-menu](/awsome-herdr/docs/mods/awsome-menu/).

## What does awsome-statusline show?

- Machine info.
- A clickable branch picker. Clicking it asks [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/) to open the checkout picker.
- Agent status counts.
- The Git sync state, published by awsome-changes.
- Editor indicators from [awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/): line and column, indent, encoding, EOL, and wrap.

## Shortcuts

None.

## Settings

awsome-statusline declares no settings of its own.

## Works with

[awsome-changes](/awsome-herdr/docs/mods/awsome-changes/) supplies the Git sync state and handles branch checkout. [awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/) supplies the editor indicators. [awsome-menu](/awsome-herdr/docs/mods/awsome-menu/) hosts the item menus.

## Credits

New in this project, built from Herdr's own `workspace-status` mod.
