---
title: awsome-viewer
description: awsome-viewer is a Herdr mod with a code editor, Preview column, Markdown preview, and Ctrl+K inline agent edits with Keep and Revert review per hunk.
---

awsome-viewer is a Herdr mod that opens files in an editor tab or in the right-hand Preview column, and sends selected code to your space's agent for hunk-by-hunk review. If you keep VS Code open beside Herdr just to read files, this is meant to remove that need.

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/viewer-dark.webp" width="546" height="924" alt="The code viewer beside the terminals" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/viewer-light.webp" width="546" height="924" alt="The code viewer beside the terminals" loading="lazy" decoding="async" /></p>

## Where does awsome-viewer live?

In two places: editor, diff, and file tabs in the main area, and the Preview column on the right. It owns the code editor, syntax highlighting, hot-exit drafts, the AI edit bar, conflict compare, and the preview slot. It reads open requests from [awsome-filetree](/awsome-herdr/docs/mods/awsome-filetree/) and [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/).

## What does awsome-viewer do?

- Shows files with syntax coloring and fold toggles.
- Previews a file on single-click in the tree, and opens it in its own tab on double-click or `Enter`.
- Keeps unsaved edits across restarts as hot-exit drafts.
- Toggles Markdown files between source and rendered preview, with Mermaid diagrams, callouts, task lists, footnotes, collapsible sections, and a frontmatter table. `.mermaid` and `.mmd` files preview too.
- Draws Mermaid with the local `mmdc` CLI when it is installed, and otherwise sends the diagram source to [mermaid.ink](https://mermaid.ink).
- Sends selected lines to the active space agent with an edit instruction, then shows each changed hunk for **Keep** or **Revert**.
- Offers the usual line commands: move, duplicate, comment, indent, join, go to line.

## How do I edit code with my agent?

Select a block of code, press `Ctrl+K` (`Cmd+K` on macOS), type an instruction, and accept or reject each changed hunk inline. The request goes to the agent in the current space through `hc`.

## Shortcuts

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Save | `Ctrl+S` | `Cmd+S` |
| Edit with agent | `Ctrl+K` | `Cmd+K` |
| Go to line | `Ctrl+G` | `Ctrl+G` |
| Toggle line comment | `Ctrl+/` | `Cmd+/` |
| Toggle block comment | `Alt+Shift+A` | `Ctrl+Shift+A` |
| Move line up / down | `Ctrl+Shift+Up` / `Down` | `Cmd+Ctrl+Up` / `Down` |
| Duplicate line | `Ctrl+Shift+D` | `Cmd+Shift+D` |
| Insert line below / above | `Ctrl+Enter` / `Ctrl+Shift+Enter` | `Cmd+Enter` / `Cmd+Shift+Enter` |
| Select line | `Ctrl+L` | `Cmd+L` |
| Indent / outdent | `Ctrl+]` / `Ctrl+[` | `Cmd+]` / `Cmd+[` |
| Go to matching bracket | `Ctrl+Shift+M` | `Ctrl+Shift+M` |
| Join lines | `Ctrl+J` | `Ctrl+J` |
| Toggle word wrap | `Alt+Z` | `Ctrl+Alt+Z` |

A `keys.deleteLine` setting exists but has no default key.

## Settings

| Setting | Default | Notes |
| --- | --- | --- |
| `markdown` | `code` | Open Markdown as `code` or `preview` |
| `wrap` | `markdown` | Wrap lines for `markdown` only, or `on` / `off` |
| `trimTrailingWhitespace` | `false` | Trim on save |
| `insertFinalNewline` | `false` | Insert a final newline on save |
| `gutter` | `false` | Inline diff gutter; turning it on disables native selection |
| `editors` | empty | Extra macOS bundle IDs, for example `dev.zed.Zed` |

## Limits

- Clicked links open in your default browser.

## Works with

[awsome-filetree](/awsome-herdr/docs/mods/awsome-filetree/) opens files here, [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/) opens diff and `HEAD` views here, and [awsome-statusline](/awsome-herdr/docs/mods/awsome-statusline/) shows line and column, indent, encoding, EOL, and wrap.

## Credits

Based on `better-files` from [munza/herdr-mods](https://github.com/munza/herdr-mods).
