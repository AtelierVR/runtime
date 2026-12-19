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

## Where to look

- **Architecture & locations**: `.github/skills/nox-architecture/SKILL.md`, plus its `references/` (`dependency-graph.md`, `code-graph.md`, `graph/<package>.md`, `history.md` for verified facts and traps from past sessions).
- **Coding rules**: `.github/skills/nox-preferences/references/preferences.md` and `.github/skills/nox-csharp-style/SKILL.md`.
- **Searching**: search the owning package folder only; never scan `Packages/com.*`, `Library/`, `Temp/` or `_*` probe files (vendored/scratch). `grep_search` / `file_search` skip the `Packages/nox.*` submodules: use terminal `Select-String` or `read_file`.
- **Code graph**: use the `nox-graph` MCP (`graph_search`, `graph_symbol`, `graph_path`, `graph_file`) or `scripts/Get-NoxCodeGraph.ps1` before chaining `git log` / `git show`.
- **Unity editor / scene / asset work**: use the `nox` control MCP (`.vscode/mcp.json`) instead of hand-editing Unity files (`execute`, `hierarchy_*`, `editor_*`, `menu_*`, `screenshot`, ...). If the VS Code MCP client is down, the CLI `node Packages/nox.control/Tools~/mcp.js <tool> ...` talks to the same server; edit files by hand only when the server does not respond.
- **Editor-side persistence**: `Nox.CCK.Utils.Config.LoadEditor()` (Set / Get / Remove + Save), never Unity `SessionState` / `EditorPrefs`.

## Delegation

- Use the `nox-csharp-implementer` subagent for multi-file C# changes that must follow the house style.
- Use the `nox-build-verifier` subagent to compile/format/validate after an implementation pass.
- Use the built-in `Explore` subagent for wide read-only searches instead of chaining many searches yourself.
