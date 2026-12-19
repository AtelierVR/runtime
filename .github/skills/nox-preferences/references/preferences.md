# Nox preferences — living rules

Read before any edit. Append when the user states a rule (see `SKILL.md`).

## Code style
- Use `Nox.CCK.Utils` extensions: `gameObject.Destroy()` / `DestroyImmediate()`, `obj.IsDestroyed()`, `GetOrAddComponent<T>()`, `HasComponent<T>()`, `prefab.Instantiate(parent)` (not raw `Object.Destroy` / `Instantiate` / `AddComponent`).
- Never write `#if UNITY_EDITOR` blocks around destroy/lifetime calls: `Nox.CCK.Utils.Destroy` / `DestroyImmediate` already handle editor vs play mode.
- No comments in code (no explanatory comments, no XML doc). English if one is unavoidable.
- Private fields `_camelCase`; consts `SCREAMING_SNAKE_CASE`; `static readonly` and properties `PascalCase`.
- Tabs, K&R braces, block-scoped namespaces, `var` everywhere legal.
- Align adjacent declarations / assignments on their operator after formatting (`Align C# declarations (=)` task).
- Keep lines around 100 columns: break long call chains at each `.`, wrap long `if` conditions/calls (only when the line is actually too long), and write ternary assignments across lines (operators at line start).

## Architecture
- `SDK/` = interfaces only. Concrete classes, enums and static constant holders go to `CCK/` (shared) or `Runtime/` (internal). An enum/value type present in an SDK interface signature stays in `SDK/`.
- A mod never references another package's `Nox.<name>.Runtime` assembly (in particular `Nox.UI.Runtime` is forbidden outside `nox.ui`): reference only the package's `SDK` and `CCK` assemblies and go through its SDK API (add one when it is missing).
- Every `ModAPI.GetMod("<id>")` must have a matching `relations` entry in the caller's `nox.mod.json`. `recommends` / `suggests` when access is optional, `depends` only when required.
- Add `{ "type": "after", "id": "<dep>" }` to `constraints` so a mod is torn down before its dependency.
- Wire references in the prefab (serialized fields); never resolve them with `GetComponentInParent` / `GetComponentsInChildren` at runtime.
- `register` URLs in `nox.mod.json` and CI stay `git+https://…`; local git remotes stay SSH. Never change manifests to SSH.
- Native code is Rust, not C++: `Packages/nox.cck/Windows/Native~` is a Cargo workspace + `xtask` modeled on `nox.v8/Native~`. Build with `cargo xtask build windows-x64` (MSVC, CRT statique), which installs `uwin.dll` into `Windows/Plugins/`. Keep the exported C ABI (`UW_*`, `UnityPluginLoad`/`UnityPluginUnload`) stable for `Native.cs`.
- In the CSH compiler, the role of a function comes from its decorator (`@vertex`, `@fragment`, `@validate`, any method name, `main` and `validate` being the name aliases), the `.shader` pragmas are `#pragma <decorator> <method>`, and the `.csa` sections are titled `.<decorator> <method>`: never rename an entry point on the way out.

## Tooling / workflow
- Work only inside `Packages/nox.<name>/<SDK|CCK|Runtime|Editor>/`; never edit generated root `.csproj`.
- Never touch root `_*.cs.txt`, `_*.json`, `_*.ps1`, `Temp/`, `Library/`, `Logs/`, `Build/` unless explicitly debugging one.
- `.meta` files are hidden but tracked: keep a source file and its `.meta` together.
- In `fr.hactazia.bundle/Shaders`, the opcode table lives in `Native~/src/lib.rs`; never hand-edit the `#define OP_*` / `case` of `Resources/CshInterpreter.shader`: run `cshc --interp <shader>` after any table change, and `cshc --oplist 32` to refresh the DOC.md table.
- In that compiler, a default width is the target one (`UNITY_TARGET` / `LANE`, `INT`), never a hardcoded `32`.
- Fix minimal and straight to the point: no over-engineering, no "pretty" rewrite, no fix that only patches a symptom of another bug. Rewrite a whole block only when its logic is broken.
- On every edit, verify the touched files: no unused `using` directives (IDE0005, flagged by `get_errors`) and no stray or excessive indentation (tabs only, matching surrounding lines) — do not leave new inconsistencies behind.
- After each non-trivial edit, record the change and the problem met in `/memories/repo/` (one note per topic), so the same trap is not reproduced.
- Editor-side persistence uses `Nox.CCK.Utils.Config.LoadEditor()` (Set/Get/Remove + Save), never Unity `SessionState` / `EditorPrefs`.
- `grep_search` / `file_search` do not see the `Packages/nox.*` submodules: use terminal `Select-String` (or `read_file`) instead.
- Before any workspace-wide search, read the **Fast lookup** table in `.github/copilot-instructions.md` and search only the owning package (never `Packages/com.*`).
- Do not run `dotnet build` after every edit: builds are on demand only (the user asks, or `get_errors` reports an error to diagnose); default verification is `get_errors`.
- Consult the code graph for a file's surroundings and history instead of chaining `git log` / `git show` calls: MCP `nox-graph` (`graph_search`, `graph_symbol`, `graph_path`, `graph_file`) or `scripts/Get-NoxCodeGraph.ps1`; the static graph lives in `.github/skills/nox-architecture/references/graph/`.
- A `nox` MCP server exists (`.vscode/mcp.json` → `Packages/nox.control/Tools~/mcp.js bridge`) to drive the running editor and trigger compiles.
- Unity editor work (create/edit assets or scenes, hierarchy, play mode, compile/reload) goes through the `nox` control MCP, not by hand-editing Unity files; if the server does not respond use the CLI `node Packages/nox.control/Tools~/mcp.js <tool> ...`, and edit files manually only as a last resort.
- Validate XR math (fingers, poses) with a fake-device simulation through the `execute` operator before claiming a fix (`Packages/nox.xr/Tests~/Simulation/`, recipe in `nox-control-execute-simulation.md`). Measure a joint angle with a dot product on its axis, never by projecting the bone on a plane: a projection collapses when the joint bends.

## Audio (nox.ui)
- UI sounds live in `Packages/nox.ui/Assets/ui/Audios/<group>/*.wav` (48 kHz mono 16-bit) and are built by `Packages/nox.ui/Tools~/audio/generate.py` from `templates/*.json` (original synthesis via `synth.py`) + `assets.json` (kept project assets only: VR template hover/click, nox.camera shutter/tick, grab/release, all validated "parfait").
- **No copying** (AOSP/VS Code/internet are references only). **Study real UI sounds**: analyzed Kenney CC0 Interface Sounds + AOSP + VS Code: real "open" is a **rising filtered-noise swell that sweeps up and ends abruptly**, real "close" is a **noise attack+decay with a falling sweep** (noise, flatness ~0.5-0.8, 150-300 ms), NOT a tonal glide. Tactile cues (grab/release/click/hover) are short damped low thuds (damped gliding sine ~200-450 Hz, 10-20 ms decay) or tiny noise ticks.
- **The validated design family (the ONLY reference the user accepts)**: hover 10 ms / 793 Hz, click 50 ms / 2626 Hz, grab 80 ms / 335 Hz + low body (decay 20 ms), release 100 ms / 235 Hz + low body (decay 30 ms), timer_tick 60 ms / 1400 Hz + 2800 Hz harmonic, shutter 190 ms / 3.4 kHz noise (flatness 0.43), notification_silent 400 ms mallet G4 (peak 0.09, decay 150 ms). Short damped single-pitch resonances + tiny noise transient, peaks 0.09-0.28, no melody, no reverb, no whoosh.
- **Notification is secondary/background**: subtle, must not stop the player's action. **Modal** must stay in the same design family (no melody). **menu open/close** must sound like click/hover/grab/release (tactile ticks), NOT noise whooshes (whooshes rejected 3 times). **recording start/stop** must read as camera recording, distinct from join/leave/success. **player join/leave** closer to grab/release/notification_silent (peak <= 0.06). **success/failure**: user prefers the VS Code low pure-sine register (success 205->262 Hz, error 311,311,245 Hz; flatness 0.00) over the mallet version.
- **menu open/close = grab/release recipe** (user instruction 2026-12-18): delete them and rebuild like grab/release, i.e. one pure damped sine, no harmonic, no noise, ~1.5 ms attack, exponential decay, 84-100 ms, peak 0.18: open = 392 Hz (G4), close = 262 Hz (C4). Measured: grab = 328 Hz pure tone (99.7 % of energy in 100-500 Hz, 0 % > 800 Hz), decay ~10 ms; release = 232 Hz, decay ~12 ms.
- **When unsure: propose several variants (a/b/c) in `candidates.json` + `candidates.py` and let the user pick** before promoting one to `templates/*.json`. Never rework a validated sound (notification_silent was silently changed to sine and the user noticed).
- Current files: notification_silent restored to the validated mallet G4 (amp 0.9).
- Removed: `save`, `toggle_on`, `toggle_off`, `task_completed`, `task_failed`, `progress`, `misc/message_sent`, `misc/message_received` (the whole `misc/` group is gone).
- **FL Studio 2026 (trial) + flmcp MCP** are installed: `pip install --user flmcp-studio[audio]`, bridge `flmcp install --install-loopmidi` (loopMIDI port `fLMCP`). CLI driver: `python tools/nox-audio/flm3.py call <tool> @args.json` (args: `{"action": "...", "args": {...}}` for routers). Validated: `fl_flp flp_build` (generator `3x Osc` grafts its factory `.fst`) then `fl_project render` (FL closed) produces a WAV.
- Never hand-edit a generated WAV: edit the JSON template or `assets.json` and rerun `generate.py` (`.meta` GUID = md5 of the asset path, never overwritten).
- **Audio calls live in nox.audio, not nox.ui**: `IAudioAPI.Play(AudioClip | ResourceIdentifier, AudioPlaybackOptions)` returns `Nox.Audio.IAudioPlayback` (`IsEnded`, `IsLoop`, `Source`, `Dispose()` to stop before the end, `WhenDone`). Options: `Channel` (volume channel, e.g. "ui"), `Source` (external source, else the API owns a root-level one), `Follow` (transform followed every frame), `Spatial` (3D vs 2D), `KeepAlive` (followed target destroyed: keep playing where it was, else end the playback), `Volume`, `Pitch`, `Delay`, `Loop`, `MinDistance`, `MaxDistance`, `Rolloff`. `IUiAPI.Play(MenuSound)` was rejected by the user and removed (never add a Play to the UI API). The menu audio (`IAudioMenu.Play` / `ExternalAudioMenu`, `MenuSound`) is redirected onto the nox.audio playback on channel "ui"; nox.ui no longer owns an `AudioPlay`/`IAudioPlay` (types deleted). Consumers that call `IAudioMenu.Play` or `IAudioAPI` need the `Nox.Audio` asmdef reference + the `audio` relation in their nox.mod.json. Notifications and sessions play by resource (`ui:Audios/<group>/<id>.wav`). Wired: MainMenu Show/Hide, BaseModal Modal, camera RecordingStart/RecordingStop, notifications Notification/NotificationSilent, sessions PlayerJoin/PlayerLeave.
- Full bank and schema: `Packages/nox.ui/Tools~/audio/README.md`.
- **Never reference `Nox.ModLoader` from a mod assembly** (asmdef reference): forbidden, the user calls it a critical security hole. When a mod needs to know whether the loader finished booting, read `IModCoreAPI.Loaded` (added to nox.cck, implemented in the loader's `CoreAPI`). Same spirit: a mod only talks to the kernel through the CCK core API, never by referencing the loader assembly.
- **No `Preload` on the audio API**: preloading in every mod would load hundred of clips for one-shot sounds. The caller resolves its own clip (`AssetAPI.GetAssetAsync<AudioClip>`) and passes the `AudioClip` to `IAudioAPI.Play(clip, options)` (`DesktopGrabber` does it for grab/release, `PersonalMirrorSpawner` for its spawn/close sounds).
- **Nothing plays while the mods boot**: `AudioPlaybackManager.Play` returns `NullAudioPlayback` while `Main.CoreAPI.Loaded` is false.

## Text and communication
- Never use an em dash `—` or any dash as a separator. Use the middle dot `·` (U+00B7), parentheses and colons.
- No ellipsis character `…`; write three dots `...`.
- Comments in code, when unavoidable, are in English.
