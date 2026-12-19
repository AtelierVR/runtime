---
name: nox-build-verify
description: 'How to compile, format, launch Unity and verify changes in the Nox runtime. Use ONLY when the user asks to build/compile/check errors, when a compile error must be explained, when starting/stopping the Unity editor, or when running dotnet/Unity builds. Do not build after every edit. Covers runtime.slnx, StyleExample, unity.sh, the nox MCP control server and the logs.'
---

# Nox build & verify

## When to build (on demand)

- **Do not run `dotnet build` after every edit.** A build takes minutes and is not needed to deliver a change; the user asked to skip it.
- Build only when: the user explicitly asks (`build`, `compile`, `check errors`, `est-ce que ça compile`), `get_errors`/the editor reports a compile error to diagnose, or just before a commit when the user asks for a verified commit.
- After an edit, the default verification is `get_errors` on the touched files (editor diagnostics); report only what it returned.
- Never claim a build passed without having run it.

## What "building" means here

- Unity generates one `.csproj` per `.asmdef`. The whole graph is `runtime.slnx` (desktop) and `runtime.linux.slnx`.
- Do **not** build the root `Assembly-CSharp.csproj` or the generated `Nox.*.csproj` by hand as a source of truth; they only mirror the asmdefs inside `Packages/nox.*`.
- `StyleExample/StyleExample.csproj` is a scratch project used to exercise `.editorconfig` with `dotnet format`. It is not part of the Unity build.

## Fast compile check (no editor)

```powershell
dotnet build runtime.slnx -v m
```

Filter to one assembly when iterating:

```powershell
dotnet build runtime.slnx -v m /p:BuildProjectReferences=false --no-restore
```

A green `dotnet build` on `runtime.slnx` is the quickest way to confirm no C# error was introduced in the packages. It does not run Unity-specific importers, so an asset/`.meta` mistake only shows up in the editor.

## Formatting check

- `dotnet format` applies `.editorconfig` and **removes** the manual declaration alignment.
- Order of operations: `dotnet format` (or Format Document) → then the `Align C# declarations (=)` task on the touched files.
- Never commit a file that only differs by alignment churn in unrelated regions; align only the block you touched.

## Unity editor

Use `./unity.sh` (repo root, bash) on the Linux side of the setup:

- `./unity.sh start` — removes `_Recovery` folders (they block startup behind a modal), clears the lock, launches the editor detached with `-force-vulkan`.
- `./unity.sh stop` — kills every editor instance and removes `Temp/UnityLockfile`.
- `./unity.sh restart` — stop then start.

Environment knobs: `UNITY_EDITOR` (editor binary, default the `6000.4.4f1` install), `UNITY_GFX` (default `-force-vulkan`, required by the OpenXR shim), `UNITY_WORKERS` (default `4`, keep low to avoid swapping on reimport).

## MCP control server

- `.vscode/mcp.json` exposes a `nox` stdio server: `node Packages/nox.control/Tools~/mcp.js bridge`.
- It talks to the running editor. If MCP calls fail, the editor is either not running or blocked by a modal (`_Recovery`, import dialog); run `./unity.sh restart` first.
- Compiling inside the editor is triggered through the control server / `_reqcompile` style helpers; do not rely on a stale `.csproj` after adding a file.

## Logs and failure triage

| Symptom | Where to look |
|---------|---------------|
| Compile errors | `get_errors` on the file, then `dotnet build runtime.slnx` for the real diagnostic list. |
| Editor hangs at startup | `_Recovery` folders, `Temp/UnityLockfile`, `Logs/`. |
| Package not loaded | `Logs/` player/editor log; check `nox.mod.json` `relations` and the `provides` ids. |
| Shader / URP issue | `Packages/nox.*` shader and URP remap skills, not `dotnet build`. |

## Verifying a change

1. `get_errors` on every edited file — this is the default check, no build needed.
2. `dotnet build runtime.slnx -v m` only on demand (see above) — must be clean, no new warnings.
3. For runtime behaviour, start Unity and exercise the feature through the `nox` MCP control server (or a probe script), then stop it.
4. Report the exact command run and its result; do not claim a build passed without the output.

## Simulating devices without hardware

When the behaviour depends on XR input (HMD, controllers, hand skeleton), do not reason on the code
alone: run a **fake-device simulation** through the control server. The editor must be running.

- The `execute` operator (REST: `POST /api/call/execute` with the bearer token) compiles and runs a C#
  snippet on the main thread. Any loaded assembly is reachable, so build synthetic poses and call the
  real math.
- Put the snippet body in a `Tests~` folder (Unity ignores it) with a README holding the run command.
  Example: `Packages/nox.xr/Tests~/Simulation/hand-abduction.body.cs.txt`.
- PowerShell pitfalls, all hit for real:
  - read files with `[System.IO.File]::ReadAllText`, never `Get-Content`: on this shell `Get-Content`
    returns a `PSObject` (`value`, `PSPath`), which the operator rejects for `code`;
  - the HTTP answer is a JSON **string with a BOM**: `[string]`, `TrimStart([char]0xFEFF)`, then
    `ConvertFrom-Json`; the snippet result is `$outer.value.result`;
  - use `Invoke-RestMethod` (no `-UseBasicParsing` prompt);
  - `execute` runs on the main thread: in Play mode, do not make the snippet trigger a recompile.
- Check `editor_get_play_state` before anything that compiles: Unity defers script compilation during
  Play, so the C# you just edited is **not** the code running until Play stops.

