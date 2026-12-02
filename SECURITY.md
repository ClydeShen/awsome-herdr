# Security Policy

## Security & Privacy Model

`awsome-herdr` runs inside the [Herdr](https://herdr.dev/) mod runtime:

- **No unsolicited network requests**: Mods make no background network calls on their own. `awsome-viewer` fetches remote images via `curl` only when previewing a Markdown file that contains remote image URLs.
- **Read-only background Git polling**: All background Git checks use `--no-optional-locks` and read-only commands. Write operations require explicit user action, with confirmation dialogs for destructive actions.
- **Local-only persistent state**: Drafts and mod state are stored locally under `~/.config/herdr-app/data/<mod>/`.
- **Telemetry**: `config/settings.merge.json` defaults `"telemetry": false` when unset.

## Reporting a Vulnerability

If you discover a security issue (such as command injection, path traversal outside the workspace/config directory, or unsafe shell quoting):

1. **Do not** open a public GitHub issue with exploit details.
2. Report it privately using [GitHub Security Advisories](https://github.com/ClydeShen/awsome-herdr/security/advisories/new).
3. Include reproduction steps, affected mod(s), and platform details (Windows, macOS, or Linux).

We will acknowledge reports promptly and coordinate a fix before public disclosure.
