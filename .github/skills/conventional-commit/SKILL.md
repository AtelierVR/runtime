---
name: conventional-commit
description: 'Write Conventional Commits for this repository. Use when composing a commit message, splitting changes into commits, naming the scope, or when asked "commit this". Adapted from github/awesome-copilot (conventional-commit) for the Nox submodule layout.'
---

# Conventional Commits (Nox)

## Format

```
<type>(<scope>): <description>

<body>

<footer>
```

- **Type**: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- **Scope**: the package or area, short and lowercase. Prefer the submodule name without the `nox.` prefix (`avatars`, `sessions`, `ui`, `xr`, `relay`, `loader`). Omit the scope only when the change is repo-wide.
- **Description**: imperative mood, lowercase, no trailing period (`add`, not `added`). One line, <= 72 chars.
- **Body**: the *why*, wrapped at 72 chars. Reference the constraint or bug that motivated the change.
- **Footer**: `BREAKING CHANGE: ...` when applicable, issue references (`Refs: #123`).

## Rules specific to this repo

- All real code lives in `Packages/nox.*` **submodules**. Commit inside the submodule, never in the host repo, for package changes.
- Keep a source file and its `.meta` together in the same commit.
- Do not commit font assets (`fonts/`, `* SDF.asset`, `*.fontsettings`).
- Split unrelated edits into several commits; one logical change per commit.
- Manifests: a `nox.mod.json` relation change is its own commit (`chore(<pkg>): declare X relation`) unless it is inseparable from the feature.

## Examples

```
feat(sessions): add per-player property replication
fix(xr): keep poke interactor alive across avatar reload
refactor(ui): move declarative containers into Runtime
perf(relay): pool transform packets
chore(avatars.modules): require nox.search
feat(assets)!: drop legacy bundle header

BREAKING CHANGE: bundles built before 1.0.x no longer load.
```

## Workflow

1. `git status --short` and `git diff` inside the submodule.
2. Group changes into logical commits.
3. Stage explicit paths (`git add -- <path>`), never `-A` when fonts may be present.
4. `git commit -m "<type>(<scope>): <description>"` (add `-m` for the body).
5. Verify with `git log --oneline -n <n>`.

For a full submodule pass, delegate to the `Submodule Committer` agent instead of committing by hand.
