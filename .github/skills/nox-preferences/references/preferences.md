# Nox preferences — living rules

Read before any edit. Append when the user states a rule (see `SKILL.md`).

## Code style
- Use `Nox.CCK.Utils` extensions: `gameObject.Destroy()` / `DestroyImmediate()`, `obj.IsDestroyed()`, `GetOrAddComponent<T>()`, `HasComponent<T>()`, `prefab.Instantiate(parent)` (not raw `Object.Destroy` / `Instantiate` / `AddComponent`).
- Never write `#if UNITY_EDITOR` blocks around destroy/lifetime calls: `Nox.CCK.Utils.Destroy` / `DestroyImmediate` already handle editor vs play mode.
- No comments in code (no explanatory comments, no XML doc). English if one is unavoidable.
- Private fields `_camelCase`; consts `SCREAMING_SNAKE_CASE`; `static readonly` and properties `PascalCase`.
- Tabs, K&R braces, block-scoped namespaces, `var` everywhere legal.
- Align adjacent declarations / assignments on their operator after formatting (`Align C# declarations (=)` task).

## Architecture
- `SDK/` = interfaces only. Concrete classes, enums and static constant holders go to `CCK/` (shared) or `Runtime/` (internal). An enum/value type present in an SDK interface signature stays in `SDK/`.
- Every `ModAPI.GetMod("<id>")` must have a matching `relations` entry in the caller's `nox.mod.json`. `recommends` / `suggests` when access is optional, `depends` only when required.
- Add `{ "type": "after", "id": "<dep>" }` to `constraints` so a mod is torn down before its dependency.
- Wire references in the prefab (serialized fields); never resolve them with `GetComponentInParent` / `GetComponentsInChildren` at runtime.
- `register` URLs in `nox.mod.json` and CI stay `git+https://…`; local git remotes stay SSH. Never change manifests to SSH.
- Native code is Rust, not C++: `Packages/nox.cck/Windows/Native~` is a Cargo workspace + `xtask` modeled on `nox.v8/Native~`. Build with `cargo xtask build windows-x64` (MSVC, CRT statique), which installs `uwin.dll` into `Windows/Plugins/`. Keep the exported C ABI (`UW_*`, `UnityPluginLoad`/`UnityPluginUnload`) stable for `Native.cs`.

## Tooling / workflow
- Work only inside `Packages/nox.<name>/<SDK|CCK|Runtime|Editor>/`; never edit generated root `.csproj`.
- Never touch root `_*.cs.txt`, `_*.json`, `_*.ps1`, `Temp/`, `Library/`, `Logs/`, `Build/` unless explicitly debugging one.
- `.meta` files are hidden but tracked: keep a source file and its `.meta` together.
- Fix minimal and straight to the point: no over-engineering, no "pretty" rewrite, no fix that only patches a symptom of another bug. Rewrite a whole block only when its logic is broken.
- After each non-trivial edit, record the change and the problem met in `/memories/repo/` (one note per topic), so the same trap is not reproduced.
- `grep_search` / `file_search` do not see the `Packages/nox.*` submodules: use terminal `Select-String` (or `read_file`) instead.
- A `nox` MCP server exists (`.vscode/mcp.json` → `Packages/nox.control/Tools~/mcp.js bridge`) to drive the running editor and trigger compiles.
- Validate XR math (fingers, poses) with a fake-device simulation through the `execute` operator before claiming a fix (`Packages/nox.xr/Tests~/Simulation/`, recipe in `nox-control-execute-simulation.md`). Measure a joint angle with a dot product on its axis, never by projecting the bone on a plane: a projection collapses when the joint bends.

## Text and communication
- Never use an em dash `—` or any dash as a separator. Use the middle dot `·` (U+00B7), parentheses and colons.
- No ellipsis character `…`; write three dots `...`.
- Comments in code, when unavoidable, are in English.
