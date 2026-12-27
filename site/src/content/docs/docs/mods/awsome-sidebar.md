---
title: awsome-sidebar
description: awsome-sidebar is a Herdr mod that groups spaces, shows branch and PR status, and lists live agent states (working, needs you, done, idle) in one rail.
---

awsome-sidebar is a Herdr mod that replaces the flat space list with collapsible, drag-and-drop space groups and an Agents rail that tracks every agent across every space. If you run many spaces, groups keep the list short instead of one long flat column.

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/sidebar-dark.webp" width="270" height="620" alt="The sidebar with grouped spaces" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/sidebar-light.webp" width="270" height="620" alt="The sidebar with grouped spaces" loading="lazy" decoding="async" /></p>

## Where does awsome-sidebar live?

On the left edge of the `awsome` layout, above the sidebar footer. It owns spaces, groups, their ordering, and the agent list and its order. Context menus are delegated to [awsome-menu](/awsome-herdr/docs/mods/awsome-menu/).

## What does awsome-sidebar do?

- Shows spaces in collapsible groups that you can reorder by drag and drop.
- Shows branch and pull request status next to each space.
- Lists agents below the spaces with their state: `working`, `needs you`, `done`, or `idle`. A group shows a marker when one of its agents needs you.
- Folds the whole rail into a narrow strip when you want width, or hides it completely; the tab bar brings it back.
- Follows the `awsome` layout's options in Settings > Look: spaces marked by color or by letter, and an agent's helpers shown or folded at the start.
- Renames a space or group with `F2`.

## How do I turn off pull request status?

Open settings with `Alt+~` ([awsome-config](/awsome-herdr/docs/mods/awsome-config/)) and switch off pull request status. The setting is `pull_request_status`, on by default, and it needs the GitHub CLI (`gh`).

## Shortcuts

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Rename a space or group | `F2` | `F2` |

## Settings

| Setting | Default | Notes |
| --- | --- | --- |
| `pull_request_status` | `true` | Requires GitHub CLI (`gh`) |
| `agent_name` | `tab` | Name agents by `tab` or `title` |

## Limits

- Pull request status needs `gh` on your `PATH`.

## Works with

[awsome-menu](/awsome-herdr/docs/mods/awsome-menu/) provides the space, group, and agent menus. [awsome-statusline](/awsome-herdr/docs/mods/awsome-statusline/) shows agent quotas and background sessions at the bottom.

## Credits

Based on `better-sidebar` from [munza/herdr-mods](https://github.com/munza/herdr-mods).
