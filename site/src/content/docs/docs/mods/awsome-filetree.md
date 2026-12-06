---
title: awsome-filetree
description: awsome-filetree is a Herdr mod that adds a file explorer with Git status colors, +/- line counts, content search, Trash, and undo.
---

awsome-filetree is a Herdr mod that adds a file explorer to Herdr's side panel, with Git status colors, `+/-` line deltas, content search, Trash, and undo. If you want more depth in the file panel, it adds Git colors, line deltas, and content search.

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/filetree-dark.webp" width="374" height="924" alt="The file tree with Git colors and change counts" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/filetree-light.webp" width="374" height="924" alt="The file tree with Git colors and change counts" loading="lazy" decoding="async" /></p>

## Where does awsome-filetree live?

In the side panel, shown when you click **Files** in the top-right bar. It owns the directory tree, content search, and file operations (create, rename, move, copy, Trash). It reads Git status but never writes to Git. Files open in [awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/), and diffs open in [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/).

## What does awsome-filetree do?

- Colors modified and untracked files and shows `+/-` line counts. A clean repository collapses into a single status bar.
- Filters entries as you type.
- Has a **Search** view for full-text search across file contents.
- Creates, renames, and drag-moves files inline.
- Copies files in when you drop them from your file manager, and copies and pastes files with the system clipboard.
- Moves files to the Trash, and undoes a create, rename, move, drop, or paste.
- Follows the focused terminal's folder, with shortcuts to go up or into a folder.
- Uses file icons from [awsome-icons](/awsome-herdr/docs/mods/awsome-icons/).

## How do I open a file?

Single-click a file to inspect it in the Preview column. Double-click it, or press `Enter`, to open it in its own tab. The `open.double` setting controls what a double-click opens: `awsome-viewer` by default, or `preview`, the OS default app, or a command.

## Shortcuts

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Parent folder | `Ctrl+Alt+Backspace` | `Ctrl+Alt+Backspace` |
| Enter folder | `Ctrl+Alt+Enter` | `Ctrl+Alt+Enter` |
| Follow active pane | `Ctrl+Alt+Home` | `Ctrl+Alt+Home` |
| Open the menu | `Shift+F10` | `Shift+F10` |
| Rename | `F2` | `F2` |
| Move to Trash | `Delete` | `Cmd+Backspace` |
| Copy files | `Ctrl+C` | `Cmd+C` |
| Paste files | `Ctrl+V` | `Cmd+V` |
| Undo file operation | `Ctrl+Z` | `Cmd+Z` |

## Settings

| Setting | Default | Notes |
| --- | --- | --- |
| `confirm.delete` | `true` | Ask before moving to the Trash |
| `open.preview` | `slot` | `slot` previews in the Preview column, `off` only selects |
| `open.double` | `awsome-viewer` | Or `preview`, `blank` (OS default), or a command with `{path}` and `{dir}` |
| `row.statusLetter` | `false` | Git status letter beside file names |
| `row.git` | `auto` | `auto` follows awsome-changes, or `on` / `off` |
| `row.lineDelta` | `true` | `+/-` counts in detailed rows |
| `row.column` | `time` | `time`, `size`, or `none` |

The key settings (`keys.up`, `keys.into`, `keys.follow`, `keys.menu`, `keys.rename`, `keys.trash`, `keys.undo`, `keys.copy`, `keys.paste`) can be changed in [awsome-config](/awsome-herdr/docs/mods/awsome-config/).

## Works with

[awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/) opens files, [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/) opens diffs, and [awsome-icons](/awsome-herdr/docs/mods/awsome-icons/) draws the icons.

## Credits

Based on `filetree` from [cybertron288/herdr-mods](https://github.com/cybertron288/herdr-mods).
