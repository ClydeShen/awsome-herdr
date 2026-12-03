---
title: awsome-changes
description: awsome-changes is a Herdr mod for Git staging, commits, history graph, split and inline diffs, conflicts, and PR-style review notes sent to your agent.
---

awsome-changes is a Herdr mod that adds a Git client and diff reviewer to Herdr's side panel. It is the only awsome mod that writes to Git. If you keep an IDE open beside Herdr to review what an agent changed, Split and Inline diffs with line comments and **Finish review** are meant to remove that need.

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/changes-dark.webp" width="374" height="924" alt="The Changes panel listing edited files" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/changes-light.webp" width="374" height="924" alt="The Changes panel listing edited files" loading="lazy" decoding="async" /></p>

<p class="shot"><img class="shot-dark" src="/awsome-herdr/media/shots/diff-dark.webp" width="1600" height="1000" alt="A split diff of an agent edit, with Keep and Revert buttons" loading="lazy" decoding="async" /><img class="shot-light" src="/awsome-herdr/media/shots/diff-light.webp" width="1600" height="1000" alt="A split diff of an agent edit, with Keep and Revert buttons" loading="lazy" decoding="async" /></p>

## Where does awsome-changes live?

In the side panel, shown when you click **Git** in the top-right bar. It owns the working tree status, commit history graph, stash, branch and remote operations, AI commit messages, and inline diff review. Other mods read Git status but send write requests here.

## What does awsome-changes do?

- Stages and unstages files, then commits or amends. Undoes the last commit without losing working changes.
- Generates a commit message from the staged diff by asking an agent.
- Asks for confirmation before discarding files, and saves a hidden Git snapshot first.
- Shows a History tab that switches between a multi-branch lane graph and a compact commit list, with **Create branch**, **Cherry pick**, and **Checkout** actions.
- Opens a changed file in Split or Inline diff mode.
- Opens merge conflicts in an inline 3-way editor with a live Result preview.
- Handles branch, stash, and remote operations.

## How do I send review comments to my agent?

Hover `+` on a diff line, or drag or `Shift`+Click a range, to draft a PR-style note. Click **Finish review** to send the notes as formatted Markdown to an active agent in the space, through `hc`.

## Why does Changes show at most 200 files?

Herdr aborts views that take too long to render, so awsome-changes caps the listed changed files at 200 and shows the remaining count. The cap is the setting `limits.files`, default `200`.

## Shortcuts

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Commit (in the commit box) | `Ctrl+Enter` | `Cmd+Enter` |
| Next repository with changes | `Alt+N` | `Ctrl+Alt+N` |

## Settings

| Setting | Default | Notes |
| --- | --- | --- |
| `limits.files` | `200` | Maximum files listed |
| `confirm.discard` | `true` | Ask before discarding |
| `discard.snapshot` | `true` | Keep a snapshot before discarding |
| `sync.confirm` | `true` | Ask before syncing |
| `push.confirmPublish` | `true` | Ask before publishing a branch |
| `fetch.auto` | `true` | Active window only; never pulls or pushes |
| `fetch.period` | `3m` | Fetch interval |
| `commit.stageAll` | `ask` | What to do when committing with nothing staged: `ask`, `always`, `never` |
| `commit.agent` | `auto` | Agent for commit messages: `auto`, `claude`, `codex`, `gemini`, `opencode`, `cursor`, `copilot`, or `custom` |
| `commit.command` | empty | Custom command; the prompt is appended as the last argument |
| `commit.timeout` | `60s` | Give up after |
| `commit.instructionText` | empty | How the agent writes commit messages |
| `commit.instructionFiles` | empty list | Paths read before the instruction text |

## Limits

- At most 200 changed files are listed by default.
- Background Git polling uses read-only commands with `--no-optional-locks`. Write operations run only on explicit actions, with confirmation on destructive steps.

## Works with

[awsome-viewer](/awsome-herdr/docs/mods/awsome-viewer/) shows diff and `HEAD` views. [awsome-filetree](/awsome-herdr/docs/mods/awsome-filetree/) opens diffs here. [awsome-statusline](/awsome-herdr/docs/mods/awsome-statusline/) shows the Git sync indicator that awsome-changes publishes and sends branch checkout requests here.

## Credits

Based on `better-changes` from [munza/herdr-mods](https://github.com/munza/herdr-mods).
