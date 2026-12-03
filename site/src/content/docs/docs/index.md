---
title: awsome-herdr documentation
description: awsome-herdr is a set of 9 Herdr mods that add a file tree, code viewer, Git changes, diff review and settings next to your terminals. Start here.
---

awsome-herdr is a set of 9 coordinated mods for [Herdr](https://herdr.dev/) that put a file tree, code viewer and editor, Git client, and diff reviewer inside Herdr, next to your terminal agents. It is released under the MIT License.

If you keep VS Code open next to Herdr just to read files and review diffs, awsome-herdr is meant to remove that need.

## What is Herdr?

[Herdr](https://herdr.dev/) is the terminal workspace that runs your coding agents in spaces and tabs. awsome-herdr is built for it: the mods load into Herdr, use its commands and `gpui-component` UI, and need Herdr 0.1.16 or later. awsome-herdr is a separate project and does not bundle Herdr.

## Why awsome-herdr?

Herdr runs terminal coding agents well, and it already has Files and Changes panels. awsome-herdr is for the places where you want more depth next to your terminals:

- Keeping VS Code open just to read files and review diffs: [awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/) and [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/) add a viewer, inline agent edits with Keep / Revert, Split and Inline diffs, line comments, and Finish review.
- A long, flat sidebar once you have many spaces: [awsome-sidebar](/awsome-herdr/docs/mods/awsome-sidebar/) adds collapsible, drag-and-drop groups and a rail that folds narrow.
- Changing shortcuts and settings by editing JSON: [awsome-config](/awsome-herdr/docs/mods/awsome-config/) opens on `Alt+~` with a live shortcut recorder.
- A file panel with more depth: [awsome-filetree](/awsome-herdr/docs/mods/awsome-filetree/) adds Git colors, `+/-` line counts, content search, and Trash undo.
- Theme contrast: the `awsome-dark` and `awsome-light` themes are checked against contrast floors of 4.5:1 for normal text, 4.0:1 for hover and selected text, and 3.0:1 for indicator bars.
- Telemetry on by default: the installer sets `"telemetry": false` in Herdr's `settings.json`, only if you have not set it.

## How is the workspace laid out?

The `awsome` layout places the mods in four zones:

```text
+------------------+-----------------------+------------------------------------------+
|                  |  Files / Changes      |  awsome-tabs (bar + Files/Git toggle)    |
|  awsome-sidebar  |  (awsome-filetree /   +----------------------+-------------------+
|  Spaces, Groups  |   awsome-changes)     |  Terminals / Editor  |  Preview Column   |
|  & Agents        |                       |  (awsome-viewer)     |  (awsome-viewer)  |
+------------------+-----------------------+----------------------+-------------------+
|  Sidebar Footer  |  awsome-statusline (Machine, Branch, Agent, Editor, Settings)    |
+------------------+------------------------------------------------------------------+
```

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/overview-dark.webp" width="1600" height="1000" alt="Herdr with the awsome layout: sidebar, file tree, code viewer and agent terminals" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/overview-light.webp" width="1600" height="1000" alt="Herdr with the awsome layout: sidebar, file tree, code viewer and agent terminals" loading="lazy" decoding="async" /></p>

- Left: `awsome-sidebar` for spaces, groups, and the Agents rail.
- Side panel: `awsome-filetree` (Files) or `awsome-changes` (Git), switched from the top-right bar.
- Center and right: terminals and editor tabs, plus the Preview column, both from `awsome-viewer`. The tab strip is `awsome-tabs`.
- Bottom: `awsome-statusline`.
- Overlays and resources: `awsome-menu` hosts the `+` launcher, context menus, and confirm dialogs. `awsome-config` is the settings dialog. `awsome-icons` supplies icons.

## Which mods are included?

| Mod | What it does |
| --- | --- |
| [awsome-sidebar](/awsome-herdr/docs/mods/awsome-sidebar/) | Spaces in collapsible groups, branch and PR status, and the live Agents rail |
| [awsome-tabs](/awsome-herdr/docs/mods/awsome-tabs/) | Draggable wrapping tab strip with Files / Git panel toggles |
| [awsome-filetree](/awsome-herdr/docs/mods/awsome-filetree/) | File explorer with Git colors, `+/-` line deltas, content search, and Trash undo |
| [awsome-icons](/awsome-herdr/docs/mods/awsome-icons/) | Material file icons and Phosphor UI icons shared by the other mods |
| [awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/) | Code editor, Preview column, Markdown preview, and inline agent edits |
| [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/) | Git staging, commit history, diff review, and conflict resolution |
| [awsome-statusline](/awsome-herdr/docs/mods/awsome-statusline/) | Bottom bar with branch picker, agent counts, Git sync state, and editor indicators |
| [awsome-menu](/awsome-herdr/docs/mods/awsome-menu/) | The `+` launcher, context menus, appearance picker, and confirm dialogs |
| [awsome-config](/awsome-herdr/docs/mods/awsome-config/) | One settings dialog with a live shortcut recorder |

## Where do I go next?

- [Install awsome-herdr](/awsome-herdr/docs/install/) on macOS, Linux, WSL, or Windows.
- Look up a key in the [shortcuts reference](/awsome-herdr/docs/shortcuts/).
- Read the [FAQ](/awsome-herdr/docs/faq/) for data, backups, and platform questions.

## Credits

awsome-herdr draws on upstream work from [munza/herdr-mods](https://github.com/munza/herdr-mods), [cybertron288/herdr-mods](https://github.com/cybertron288/herdr-mods), [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme), [Phosphor Icons](https://phosphoricons.com/), and [shadcn/ui](https://ui.shadcn.com/).
