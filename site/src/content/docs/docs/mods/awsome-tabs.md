---
title: awsome-tabs
description: awsome-tabs is a Herdr mod that provides a draggable, wrapping tab strip with auto-named tabs and Files and Git panel toggles that remember each space.
---

awsome-tabs is a Herdr mod that draws the tab strip across the top of the workspace and the **Files** and **Git** toggles at its top-right.

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/tabs-dark.webp" width="1330" height="46" alt="The tab bar with Files and Git toggles" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/tabs-light.webp" width="1330" height="46" alt="The tab bar with Files and Git toggles" loading="lazy" decoding="async" /></p>

## Where does awsome-tabs live?

At the top of the main area in the `awsome` layout. It never imports sibling mods. It decides which toolbar buttons to show by looking for the other `awsome-*` mods, and it delegates menus to [awsome-menu](/awsome-herdr/docs/mods/awsome-menu/).

## What does awsome-tabs do?

- Shows a draggable, wrapping tab strip.
- Names tabs automatically (setting `tabs.auto_name`).
- Switches the side panel between **Files** and **Git** with the top-right toggles.
- Remembers the panel choice per space.
- Closes a tab on middle-click by default.

## How do I switch between Files and Git?

Click **Files** or **Git** in the top-right bar. **Files** shows [awsome-filetree](/awsome-herdr/docs/mods/awsome-filetree/) and **Git** shows [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/).

## Shortcuts

awsome-tabs ships no default shortcuts. It has one optional key setting, `keys.space_menu`, which is empty by default and opens the space menu when you assign it in [awsome-config](/awsome-herdr/docs/mods/awsome-config/).

## Settings

| Setting | Default |
| --- | --- |
| `tabs.max_width` | `170` |
| `tabs.drag_delay` | `0ms` |
| `tabs.auto_name` | `true` |
| `tabs.middle_click_close` | `true` |
| `menu.width` | `240` |
| `keys.space_menu` | empty |

## Works with

[awsome-filetree](/awsome-herdr/docs/mods/awsome-filetree/), [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/), and [awsome-menu](/awsome-herdr/docs/mods/awsome-menu/).

## Credits

Based on `better-tabs` from [munza/herdr-mods](https://github.com/munza/herdr-mods).
