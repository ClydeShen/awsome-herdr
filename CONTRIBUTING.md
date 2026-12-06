# Contributing to awsome-herdr

Thank you for contributing to `awsome-herdr`! This guide covers local setup, quality gates, live-syncing into Herdr, and our automated tooling.

## Prerequisites

- **Node.js 24+** (26 recommended, see `.node-version`) and `npm`
- **Python 3.10+** (standard library only)
- **Git** (on Windows, run shell scripts in **Git Bash** with `python3` on `PATH`)
- **Herdr 0.1.20+** (optional for static checks; required for `herdr-app check` and live testing)

## Local Setup

```sh
git clone https://github.com/ClydeShen/awsome-herdr.git
cd awsome-herdr
npm install
```

`npm install` runs the `prepare` script, which configures `git config core.hooksPath .githooks` automatically:

- `.githooks/pre-commit` regenerates and stages `gallery/` (the herdr.dev gallery entries, build output of `scripts/gallery.mjs`; edit `mods/` and `config/`, never `gallery/`), then runs `npm run check`.
- `.githooks/commit-msg` enforces ASCII-only [Conventional Commits](https://www.conventionalcommits.org/) via `commitlint`.

## Quality Gates

Every pull request and commit must pass `npm run check` with 0 errors and 0 warnings:

| Script | Tool | Scope |
| --- | --- | --- |
| `npm run lint` | `oxfmt --check` + `oxlint` (`sonarjs`) | Formatting, LF line endings on JS/JSON, syntax, complexity, and code smells |
| `npm run deps` | `dependency-cruiser` | No cross-mod imports, no circular dependencies, allowed Herdr runtime built-ins only |
| `npm run unused` | `knip` | No dead files, unused exports, or unused dependencies |
| `npm run ui` | `scripts/ui-check.py` | 27 project checks: theme sources, WCAG contrast, layout geometry, `SHARED` parity, icon semantics, English docs/UI, no local paths, `oxlint` hygiene |
| `npm run test` | `node --test` | Unit tests for pure modules under `tests/` |
| `npm run mods` | `scripts/check-mods.sh` | Runs `herdr-app check` on modified mods when `herdr-app` is on `PATH` |
| `npm run check:checks` | `scripts/check-checks.py` | Fault-injection suite verifying every check catches its target mistake |

## Live-Syncing & UI Verification

```sh
npm run sync -- <mod-name>            # Sync a mod into ~/.config/herdr-app/mods/
python scripts/ui-open-check.py <mod> # Verify popup/overlay renders in Herdr
python scripts/ui-shot-check.py       # Capture and verify live layout rendering
```

## Pull Request Guidelines

1. Keep changes focused and respect mod boundaries (see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)).
2. Keep all tracked documentation, code, comments, UI strings, and commit messages in English.
3. Never relax baselines (`.oxlintrc.json` overrides, `scripts/ui-check-baseline.json`, `scripts/ui-text-baseline.json`) without explicit approval and a `Relaxes-check:` footer explaining why.
4. When adding or modifying a check in `scripts/ui-check.py`, add a matching fault-injection case in `scripts/check-checks.py` and run `npm run check:checks`.

## Open-Source Tooling & Automation

We rely on standard open-source linters in CI (`.github/workflows/ci.yml`) rather than duplicating them in prose:

- **`shellcheck`** (`-s sh`): Validates POSIX shell compatibility across `install.sh`, `sync.sh`, `scripts/*.sh`, and `.githooks/*`.
- **`markdownlint-cli2`**: Enforces consistent Markdown formatting (`.markdownlint-cli2.yaml`).
- **`lychee`**: Detects broken links across all Markdown files (`.lycheeignore`).
- **Recommended optional local tools**: [`ast-grep`](https://ast-grep.github.io/) for declarative multi-language AST pattern rules (`render` side effects, `exec` options, `window()?.active`) and [`gitleaks`](https://github.com/gitleaks/gitleaks) for pre-push secret scanning.
