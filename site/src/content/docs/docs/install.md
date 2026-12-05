---
title: Install awsome-herdr
description: Install awsome-herdr with one command on macOS, Linux, WSL, or Windows. It needs Herdr 0.1.20 or later, git, and python3, and backs up what it replaces.
---

Install awsome-herdr by running its installer, which copies the 9 mods, the `awsome` layout, and two themes into Herdr's config folder. It needs Herdr 0.1.20 or later, `git`, and `python3`.

## What do I need first?

- Herdr 0.1.20 or later. Launch it once so `~/.config/herdr-app` exists. The installer stops with an error if that folder is missing.
- `git` to clone the repository.
- `python3` to merge `keys.json` and `settings.json`.
- On Windows, Git for Windows (Git Bash) and Python 3. The PowerShell command below runs the shell installer through Git Bash.

If your Herdr folder is somewhere else, set `HERDR_APP_HOME` to it.

## How do I install on macOS, Linux, or WSL?

```sh
curl -fsSL https://clydeshen.github.io/awsome-herdr/get.sh | sh
```

`get.sh` checks for `git` and `python3`, shallow-clones the repository into a temporary folder, runs `install.sh`, and removes the temporary folder.

**WSL:** if the Linux home has no `~/.config/herdr-app` but the Windows profile does, `get.sh` uses the Windows profile's Herdr folder and prints which one it chose.

## How do I install on Windows?

```powershell
irm https://clydeshen.github.io/awsome-herdr/get.ps1 | iex
```

`get.ps1` finds Git Bash, checks for Python 3, downloads `get.sh`, and runs it with Git Bash. It makes no system changes and needs no admin rights.

## Can my coding agent install it?

Paste this prompt into Claude Code, Codex, Gemini, or Antigravity:

```text
Install https://github.com/ClydeShen/awsome-herdr.git into my Herdr setup:
1. Check prerequisites: confirm ~/.config/herdr-app (or $HERDR_APP_HOME) exists, and verify git and python3 are available (on Windows, use Git Bash).
2. Clone the repo and run ./install.sh.
3. Verify `herdr-app status` reports no errors and confirm the `awsome` layout is active (or tell me to switch with Ctrl+Shift+L / Cmd+Shift+L).
4. Summarize what was installed and where backups were saved.
```

## How do I install manually?

```sh
git clone https://github.com/ClydeShen/awsome-herdr.git
cd awsome-herdr
./install.sh
```

## Which environment variables does the installer read?

| Variable | Effect |
| --- | --- |
| `AWSOME_HERDR_REF` | Branch or tag that `get.sh` clones instead of the default branch |
| `HERDR_APP_HOME` | Herdr's config folder, if it is not `~/.config/herdr-app` |

## What does the installer change?

1. Copies all 9 mods from `mods/` into `~/.config/herdr-app/mods/`, and backs up any replaced `better-*`, `filetree`, or `file-icons` folders.
2. Installs `config/layouts/awsome.json` into `layouts/`.
3. Installs `awsome-dark.json` and `awsome-light.json` into `themes/`.
4. Adds missing shortcuts from `config/keys.merge.json` to `keys.json`, with macOS overrides from `config/keys.merge.macos.json`.
5. Sets `"telemetry": false` in `settings.json` only if it is unset.
6. Runs `herdr-app check` on every mod and switches to the `awsome` layout. If Herdr is closed, switch later with `Ctrl+Shift+L` (`Cmd+Shift+L` on macOS).

## Will it overwrite my setup?

No. Anything the installer replaces moves into `~/.config/herdr-app/.awsome-herdr-backup-<timestamp>/`. Existing entries in `keys.json` and `settings.json` are never overwritten. If a key is already bound to something else, the installer prints a line and leaves it alone.

## How do I update?

Run the install command again. Re-running is safe: the previous mod folders move into a new timestamped backup folder before the new copies are installed.

## How do I uninstall?

Delete `~/.config/herdr-app/mods/awsome-*` and `layouts/awsome.json`, restore anything you want back from `~/.config/herdr-app/.awsome-herdr-backup-<timestamp>/`, and switch layouts with `Ctrl+Shift+L` (`Cmd+Shift+L` on macOS).

## What should I try first?

1. Click **Files** in the top-right bar, single-click a file to inspect it in the Preview column, and double-click to open it in its own tab.
2. Select code in [awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/), press `Ctrl+K` (`Cmd+K` on macOS), enter an instruction, and accept or reject each changed hunk.
3. Click **Git**, open a modified file, click `+` on a diff line to leave a note, and click **Finish review** to send the comments to your active agent.
4. Press `Alt+~` to change settings or rebind shortcuts. See [awsome-config](/awsome-herdr/docs/mods/awsome-config/).
