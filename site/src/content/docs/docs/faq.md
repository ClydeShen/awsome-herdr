---
title: awsome-herdr FAQ
description: "Answers about awsome-herdr: Herdr version, backups, telemetry, Windows and WSL support, agents, the 200-file limit in Changes, and uninstalling."
---

Short answers to the questions people ask before installing awsome-herdr.

## Do I need Herdr to use awsome-herdr?

Yes. awsome-herdr is a set of Herdr mods and needs Herdr 0.1.16 or later. Launch Herdr once before installing so `~/.config/herdr-app` exists.

## Will awsome-herdr overwrite my Herdr setup?

No. Replaced mod, layout, and theme files move into `~/.config/herdr-app/.awsome-herdr-backup-<timestamp>/`. Existing entries in `keys.json` and `settings.json` are never overwritten. The only setting it adds is `"telemetry": false`, and only if you have not set `telemetry`. Delete `config/settings.merge.json` before running `./install.sh` if you prefer Herdr's default.

## Does awsome-herdr send data anywhere?

No. The mods run locally with no background telemetry or external API calls. The only network request is `curl` fetching a remote image URL inside a Markdown preview in [awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/). Clicked links open in your default browser. The mods call `git`, `hc`, a shell, and your OS file manager.

## Does awsome-herdr work on Windows?

Yes. Run `irm https://clydeshen.github.io/awsome-herdr/get.ps1 | iex` in PowerShell. It needs Git for Windows (Git Bash) and Python 3, because the installer is a POSIX shell script. See [Install](/awsome-herdr/docs/install/).

## Does it work in WSL?

Yes, through the macOS and Linux command. If your Linux home has no `~/.config/herdr-app` but your Windows profile does, `get.sh` uses the Windows profile's Herdr folder.

## Which agents does awsome-herdr work with?

awsome-herdr sends review comments and `Ctrl+K` edits to the active agent in the current space through Herdr's `hc` command. The install prompt in the README names Claude Code, Codex, Gemini, and Antigravity. For commit messages, `commit.agent` in [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/) accepts `auto`, `claude`, `codex`, `gemini`, `opencode`, `cursor`, `copilot`, or `custom`.

## Do I still need VS Code open next to Herdr?

Usually not for reading files and reviewing diffs, which is what awsome-herdr is meant to cover. It is not a full editor replacement. What it gives you inside Herdr:

- A file tree with Git colors and content search ([awsome-filetree](/awsome-herdr/docs/mods/awsome-filetree/)), and a viewer with a Preview column and Markdown preview ([awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/)).
- `Ctrl+K` (`Cmd+K` on macOS) on selected code, then **Keep** or **Revert** for each changed hunk.
- Split or Inline diffs with line comments and **Finish review**, which sends the notes to your agent ([awsome-changes](/awsome-herdr/docs/mods/awsome-changes/)).
- Staging, commits, and history in the same mod.

## Does it replace Herdr's built-in Files and Changes panels?

In the `awsome` layout, yes: the Files and Changes zones of the side panel are filled by `awsome-filetree` and `awsome-changes`. The layout (`config/layouts/awsome.json`) is cloned from Herdr's own `main` layout, and the terminal panes and the top brand block still use Herdr's own `pane` and `workspace-chrome`. The installer adds the `awsome` layout next to your others and does not delete Herdr's. Switch back with `Ctrl+Shift+L` (`Cmd+Shift+L` on macOS).

## Why does Changes show at most 200 files?

Herdr aborts views that take too long to render. [awsome-changes](/awsome-herdr/docs/mods/awsome-changes/) caps the listed changed files at 200 (setting `limits.files`) and shows the remaining count.

## Can I change shortcuts without editing JSON?

Yes. Press `Alt+~`, open the mod, and use the live shortcut recorder in [awsome-config](/awsome-herdr/docs/mods/awsome-config/). It writes to `keys.json` for you. Settings are changed in the same dialog, and the defaults are in the [shortcuts reference](/awsome-herdr/docs/shortcuts/).

## Does awsome-herdr turn off Herdr telemetry?

By default, yes, if you have not chosen otherwise. The installer sets `"telemetry": false` in `settings.json` from `config/settings.merge.json` only when `telemetry` is unset. If you already set it, the installer leaves your value alone. To keep telemetry on, set `"telemetry": true` in `settings.json` before you install, or change it back afterward; re-running the installer will not overwrite it.

## Why does awsome-herdr use "awsome" and not "awesome"?

That is the project's name. The mods, layout, and themes are all spelled `awsome-*`.

## How do I update awsome-herdr?

Run the install command again. It is safe to re-run, and the previous mod folders move into a new backup folder.

## How do I uninstall awsome-herdr?

Delete `~/.config/herdr-app/mods/awsome-*` and `layouts/awsome.json`, restore what you need from the backup folder, and switch layouts with `Ctrl+Shift+L` (`Cmd+Shift+L` on macOS).

## What license is awsome-herdr under?

The MIT License.
