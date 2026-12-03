---
title: awsome-herdr keyboard shortcuts
description: Every awsome-herdr keyboard shortcut for Windows, Linux, and macOS, grouped by mod. Open settings with Alt+~ and rebind any of them with the recorder.
---

awsome-herdr binds default shortcuts for the file tree, editor, and Git changes, with macOS overrides where Cmd replaces Ctrl. Every one can be rebound in [awsome-config](/awsome-herdr/docs/mods/awsome-config/) (`Alt+~`).

## How do shortcuts work?

The installer adds missing bindings from `config/keys.merge.json` to Herdr's `keys.json`. On macOS it applies `config/keys.merge.macos.json` on top, which replaces the binding for the same action. Existing bindings in your `keys.json` are never overwritten.

Herdr reserves some keys, so awsome-herdr never binds them: `alt-up/down`, `alt-1..9`, `alt-h/j/k/l`, `alt-left/right`, `ctrl-1..`, most `ctrl-shift-*`, and `ctrl-alt-shift-escape` (emergency reset).

## Global

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Open mod settings | `Alt+~` | `Alt+~` |

## awsome-filetree

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Parent folder | `Ctrl+Alt+Backspace` | `Ctrl+Alt+Backspace` |
| Enter folder | `Ctrl+Alt+Enter` | `Ctrl+Alt+Enter` |
| Follow active pane | `Ctrl+Alt+Home` | `Ctrl+Alt+Home` |
| Open the menu | `Shift+F10` | `Shift+F10` |
| Rename | `F2` | `F2` |
| Move to Trash | `Delete` | `Cmd+Backspace` |
| Undo file operation | `Ctrl+Z` | `Cmd+Z` |

See [awsome-filetree](/awsome-herdr/docs/mods/awsome-filetree/).

## awsome-viewer

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Save | `Ctrl+S` | `Cmd+S` |
| Edit with agent | `Ctrl+K` | `Cmd+K` |
| Go to line | `Ctrl+G` | `Ctrl+G` |
| Toggle line comment | `Ctrl+/` | `Cmd+/` |
| Toggle block comment | `Alt+Shift+A` | `Ctrl+Shift+A` |
| Move line up | `Ctrl+Shift+Up` | `Cmd+Ctrl+Up` |
| Move line down | `Ctrl+Shift+Down` | `Cmd+Ctrl+Down` |
| Duplicate line | `Ctrl+Shift+D` | `Cmd+Shift+D` |
| Insert line below | `Ctrl+Enter` | `Cmd+Enter` |
| Insert line above | `Ctrl+Shift+Enter` | `Cmd+Shift+Enter` |
| Select line | `Ctrl+L` | `Cmd+L` |
| Indent | `Ctrl+]` | `Cmd+]` |
| Outdent | `Ctrl+[` | `Cmd+[` |
| Go to matching bracket | `Ctrl+Shift+M` | `Ctrl+Shift+M` |
| Join lines | `Ctrl+J` | `Ctrl+J` |
| Toggle word wrap | `Alt+Z` | `Ctrl+Alt+Z` |

See [awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/).

## awsome-changes

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Next repository with changes | `Alt+N` | `Ctrl+Alt+N` |
| Commit (in the commit box) | `Ctrl+Enter` | `Cmd+Enter` |

See [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/).

## Other mods

[awsome-sidebar](/awsome-herdr/docs/mods/awsome-sidebar/) renames a space or group with `F2`. `Esc` cancels or clears the selection in the active panel. [awsome-tabs](/awsome-herdr/docs/mods/awsome-tabs/), [awsome-statusline](/awsome-herdr/docs/mods/awsome-statusline/), [awsome-menu](/awsome-herdr/docs/mods/awsome-menu/), and [awsome-icons](/awsome-herdr/docs/mods/awsome-icons/) ship no default shortcuts.

## How do I switch layouts?

Herdr's own layout switch, `Ctrl+Shift+L` (`Cmd+Shift+L` on macOS), changes layouts. The installer switches to `awsome` for you when Herdr is running.
