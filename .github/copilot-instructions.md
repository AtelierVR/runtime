# Nox Runtime — agent baseline

Unity 6000.4.4f1 project. The real source lives in the **git submodules** under `Packages/nox.*`; the root folder is a host project full of generated `.csproj`, throwaway `_*` probe files and scratch scripts.

## Always load the matching skill

- **`nox-preferences`** — the living record of the user's coding rules. Read it before writing code, and update it whenever the user states a new rule ("do it like this", "I prefer…", "never…").
- **`nox-architecture`** — package/mod layout, the SDK/CCK/Runtime/Editor split, the mod manifest and relations. Read it before adding or moving a file.
- **`nox-csharp-style`** — formatting, naming, alignment and comment rules for any `.cs` edit.
- **`nox-build-verify`** — how to compile, run Unity, format, and check results.

Optional workflow skills: `csharp-async` (before async code), `conventional-commit` (when committing), `what-context-needed` (wide questions), `doublecheck` (factual claims), and the `nox-architecture` dependency graph (`references/dependency-graph.md`).

## Hard rules

- Work inside `Packages/nox.<name>/<SDK|CCK|Runtime|Editor>/`, never in the generated root `.csproj`.
- Never touch or "fix" the root `_*.cs.txt`, `_*.json`, `_*.ps1`, `Temp/`, `Library/`, `Logs/`, `Build/` unless the user is explicitly debugging one.
- No explanatory comments in code. Identifiers and structure must read on their own.
- Do not edit `.editorconfig`, `copilot-instructions.md` or the skills' rule files on your own initiative; only when the user asks (see `nox-preferences`).
- `.meta` files are hidden in the explorer but still tracked: keep a source file and its `.meta` together.
- `Packages/nox.relay` is the C# client; the vendored Rust relay lives in `_relay/` and the bot workspace lives elsewhere. Do not mix them.

## Delegation

- Use the `nox-csharp-implementer` subagent for multi-file C# changes that must follow the house style.
- Use the `nox-build-verifier` subagent to compile/format/validate after an implementation pass.
- Use the built-in `Explore` subagent for wide read-only searches instead of chaining many searches yourself.
