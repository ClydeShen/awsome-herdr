---
title: awsome-menu
description: awsome-menu is a Herdr mod that hosts the + launcher for terminals, agents and worktrees, plus space, group, agent and statusline menus and confirm dialogs.
---

awsome-menu is a Herdr mod that hosts the overlays the other awsome mods open: the `+` launcher, context menus, the appearance picker, and confirm dialogs.

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/menu-dark.webp" width="1600" height="1000" alt="The plus menu open over the terminal area" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/menu-light.webp" width="1600" height="1000" alt="The plus menu open over the terminal area" loading="lazy" decoding="async" /></p>

## Where does awsome-menu live?

It has no fixed panel (`place: none`). It appears as a popup over the workspace when another mod asks for it. Requests arrive through `awsome-menu.requests`, and actions go back through each mod's own requests or through Herdr commands.

## What does awsome-menu do?

- Opens the `+` launcher for terminals, agents, and worktrees.
- Shows the space, group, running agent, and statusline menus.
- Shows the appearance picker (color and icon).
- Shows shared confirm dialogs, including the Close and Kill confirmations.

The overlay scopes are `plus`, `space`, `spaces`, `group`, `looks`, `agent`, `statusline`, `close`, and `killagent`.

## Shortcuts

None.

## Settings

| Setting | Default | Notes |
| --- | --- | --- |
| `terminals.hide` | empty list | Hidden terminals |
| `terminals.extra` | empty list | More terminals |

## Works with

[awsome-sidebar](/awsome-herdr/docs/mods/awsome-sidebar/), [awsome-tabs](/awsome-herdr/docs/mods/awsome-tabs/), and [awsome-statusline](/awsome-herdr/docs/mods/awsome-statusline/) open their menus through it.
