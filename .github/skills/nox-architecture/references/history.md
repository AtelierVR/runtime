# History — learned specifics

Verified facts and traps from past sessions. Keep this file short and concrete; move anything that
becomes a general rule into the matching skill or `nox-preferences`.

## Nox Loader / play mode

- Play-mode hook: `Packages/nox.loader/Loader/EditorLoader.cs` (menus `Nox/Play Mode/*`, `Auto Start`, `Wants To Load`, `OnPlayModeStateChanged`, `mod_can_load`), `RuntimeLoader.cs`, `LoaderManager.cs`.
- Generic asset descriptors: `IAssetDescriptor` / `AssetDescriptor<T>` in `Packages/nox.assets/CCK` (`Kind` = `"avatar"` / `"world"`); concrete `AvatarDescriptor` in `nox.avatars/CCK`, `WorldDescriptor` in `nox.worlds/CCK`.
- `IAssetDescriptor` lives in `Nox.CCK.Assets`: an editor asmdef must reference it explicitly (`Nox.ModLoader` already does).
- The loading scene is `main.unity` (usually `Packages/nox.game.builder/BuildScenes/main.unity`), sorted first by `GameBuilder.GetScenesToBuild`. Resolve it by scanning the mods' folders (`Mod.GetData<string>("folder")` -> `BuildScenes`) like `GameBuilder`, never hardcode the path.
- Editor play-mode transition: set `EditorSceneManager.playModeStartScene` in `ExitingEditMode` (leaves the edited scene and Hierarchy foldouts untouched) and restore it in `ExitingPlayMode`. Persist cross-reload values in `Nox.CCK.Utils.Config.LoadEditor()`.
- `LoadingScreen` (`nox.loader/Loader/LoadingScreen.cs`) is a pure view over serialized scene objects (camera + world-space canvas at 5 m + logo + progress bar fed by `Logger.OnProgress`). It never loads scenes; `EditorLoader`/`RuntimeLoader` own the launch. Its camera is neutralized by `CameraGuard` (`nox.cck/Utils/CameraGuard.cs`) once a controller spawns, so no runtime camera creation is needed.
- Built player: `main.unity` is the first build scene; the loading UI is serialized in the scene.

## Traps

- `Nox.CCK.Utils.Logger` conflicts with `UnityEngine.Logger` when both namespaces are imported: alias `using Logger = Nox.CCK.Utils.Logger;`.
- A script referenced from a `.unity`/`.prefab` needs the `guid` from its `.meta` (create the `.meta` alongside a new script).
- `FindFirstObjectByType<T>()` is obsolete in Unity 6000.4: use `FindAnyObjectByType<T>()`.
- Editor-side persistence goes through `Nox.CCK.Utils.Config.LoadEditor()`, not `SessionState`/`EditorPrefs`.
- `grep_search` / `file_search` skip the `Packages/nox.*` submodules: use terminal `Select-String` or `read_file`.
- When the VS Code `nox` MCP client is down, the HTTP control server usually still answers: use the CLI `node Packages/nox.control/Tools~/mcp.js <tool> ...` (token read from `%APPDATA%\.nox\config.json`).
