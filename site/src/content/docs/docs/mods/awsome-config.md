---
title: awsome-config
description: awsome-config is a Herdr mod with one settings dialog on Alt+~ for all 9 awsome mods, a live shortcut recorder, an Installed mods list, and two themes.
---

awsome-config is a Herdr mod that gives all 9 awsome mods one settings dialog. Press `Alt+~` anywhere to open it. Settings and shortcuts that would otherwise mean editing JSON files are changed in place.

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/config-dark.webp" width="1600" height="1000" alt="The settings dialog listing each mod and its options" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/config-light.webp" width="1600" height="1000" alt="The settings dialog listing each mod and its options" loading="lazy" decoding="async" /></p>

## Where does awsome-config live?

It is a dialog overlay (860 by 620) with no panel of its own. It is the single source of truth for shortcuts: it reads and writes the `settings` block of each mod's `mod.json` and the bindings in `keys.json`.

## How do I change a setting?

Press `Alt+~`, pick a mod, and change the control. Settings are written straight to that mod's `mod.json`.

## How do I rebind a shortcut?

Press `Alt+~`, open the mod, and use the live shortcut recorder. It writes the new key directly to `keys.json`. While you record, awsome-config intercepts the keys that other mods have bound and passes through the ones you are not recording.

## What does awsome-config do?

- Lists the settings declared by each mod's schema, grouped by section.
- Records shortcuts live and writes them to `keys.json`.
- Lists **Installed mods**.
- Edits agent launch templates on the **Agents & templates** page.

## What are the awsome-dark and awsome-light themes?

Two paired themes ship in `config/themes/` and are installed into Herdr's `themes/` folder by the installer. They follow Herdr's light or dark appearance setting.

<div class="shot-pair">
<img src="/awsome-herdr/media/shots/config-dark.webp" width="1600" height="1000" alt="The settings dialog in the awsome-dark theme" loading="lazy" decoding="async" />
<img src="/awsome-herdr/media/shots/config-light.webp" width="1600" height="1000" alt="The settings dialog in the awsome-light theme" loading="lazy" decoding="async" />
</div>

## Shortcuts

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Open mod settings | `Alt+~` | `Alt+~` |

## Settings

awsome-config declares no settings of its own.

## Works with

Every other mod. See the [shortcuts reference](/awsome-herdr/docs/shortcuts/) for every binding you can change here.

## Credits

Based on `better-config` from [munza/herdr-mods](https://github.com/munza/herdr-mods). The themes draw on [shadcn/ui](https://ui.shadcn.com/) and Apple HIG tokens.
