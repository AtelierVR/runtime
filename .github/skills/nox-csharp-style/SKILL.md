---
name: nox-csharp-style
description: 'House C# style for the Nox runtime. Use before editing any .cs file (formatting, naming, alignment, braces, var, null checks, comments, extension helpers). Also describes the manual declaration-alignment step and the two reference files that define the target shape.'
---

# Nox C# style

Authoritative sources: `.editorconfig` at the repo root and `StyleExample/MyFormatting.cs` (the file that "Format Document" must leave untouched). When the two disagree, `.editorconfig` wins.

## Layout

- **Tabs** for indentation, 4-column width (`editor.tabSize = 4`, `insertSpaces = false`). Space padding is only used for alignment inside a line.
- **K&R braces**: opening brace on the same line as the declaration / `else` / `catch` / `finally`.
- **Block-scoped namespaces**: `namespace Nox.Foo {` … `}`, never file-scoped.
- **Block-scoped** `using` directives go **outside** the namespace; `System.*` first, one group (no blank line between System and the rest).
- One `#region` per logical area (`Fields`, `Constructors`, `Properties`, `Public API`, `Control flow`, …), not per member.
- `#if` / `#else` / `#endif` at column 0 (the Roslyn formatter has no option).

## Naming

- Private instance / static fields: `_camelCase`.
- Constants (`const`): `SCREAMING_SNAKE_CASE` (`MAX_RETRIES`, `DEFAULT_KEY`).
- `static readonly` fields and properties: `PascalCase`.
- Public fields: only on pure data holders.
- Members in interfaces: no accessibility modifier.
- Accessibility modifiers always written on non-interface members.

## Types and statements

- `var` everywhere it is legal; explicit type only when `var` would be unclear.
- Expression-bodied members for single-line bodies; block body otherwise. Constructors are never expression-bodied unless they chain (`: this(...)` on the next line, `{ }` on the same line).
- `if (x) return;` and other one-line statements stay on one line. A block with **more than one statement always takes braces**, whichever branch.
- `== null` / `!= null` — do not rewrite to `is null`.
- Pattern matching (`is string s`, `is int n and > 0`), `?.`, `??`, target-typed `new()`.
- Wrapped boolean / arithmetic / ternary expressions put the operator at the **start** of the continuation line (`&&`, `+`, `?`, `:`).
- `switch` labels one level under `switch`, bodies one level under the label, `case X: {` for a scoped body, `break` on its own line. `switch` expressions aligned with padded `=>` and a trailing comma on each arm.
- No index / range operators, no primary constructors (LangVersion 9, netstandard2.1).
- `using var x = ...;` preferred over a `using (...) { }` block when the scope is the method.

## Line wrapping

- Keep lines around 100 columns; wrap long fluent chains at **each** `.` (the `.` starts the continuation line).
- Wrap an `if` condition (`&&` / `||`) across lines **only when the line is too long** (around 100 columns); a short condition stays on one line. Operator at the start of the continuation.
- A ternary in a declaration or assignment goes across lines: condition first, then `? ...` and `: ...` indented (`var x = c` / `? a` / `: b;`).
- Long call arguments go one per line between the parentheses (closing `)` on its own line); long messages are wrapped rather than left on one line.

## Alignment (manual, after formatting)

Adjacent lines at the **same indentation**, with no blank line and no comment between them, are aligned as a group:

- declarations (`var x = …`, `Type x = …`, `private const int X = …`) on their `=`;
- assignment statements (`_locked = true;`, `Application.update += Update;`) on the assignment operator;
- object-initializer members and enum members are aligned by hand.

Run the repo task **`Align C# declarations (=)`** (or `powershell StyleExample/Align-CSharpDeclarations.ps1 -Path <file> -Names`) **after** any `dotnet format` / Format Document, because the Roslyn formatter strips the alignment. A line that starts inside parentheses (multi-line call / parameter list) is never aligned.

## Comments

- **No comments in new or edited code.** No XML doc, no explanatory `//`, no `TODO` breadcrumbs. Names and structure must carry the intent. Put explanations in the chat message instead.
- If a comment is truly unavoidable, it must be in **English** (existing files still hold legacy French comments; leave them, do not translate).
- Never add `/// <summary>` just to match a file that has them; only keep what is already there.

## Common compile traps

- `Logger` collides with `UnityEngine.Logger` when both namespaces are imported: alias it (`using Logger = Nox.CCK.Utils.Logger;`).
- `.meta` for a script referenced by a scene needs the right `guid` (create the `.meta` yourself when adding a script).
- `IAssetDescriptor` lives in `Nox.CCK.Assets`: an Editor asmdef must reference it explicitly.

## Unity / project helpers

Prefer the `Nox.CCK.Utils` extensions over raw Unity calls:

- `gameObject.Destroy()` / `gameObject.DestroyImmediate()` instead of `Object.Destroy(…)`.
- `obj.Destroy()` / `obj.DestroyImmediate()` / `obj.IsDestroyed()` on any `UnityEngine.Object`.
- `GetOrAddComponent<T>()` / `HasComponent<T>()` instead of `AddComponent` / `GetComponent` + null check.
- `prefab.Instantiate(parent)` (`InstantiateHelper`) instead of `Object.Instantiate`; it handles RectTransform UI fixups and the `OnInstantiate` hook.
- Deferred destroy goes through the project's deferred destroy helper, not `DestroyImmediate` in runtime code.

## Text content (UI strings, docs, commit messages)

- Separator is the middle dot `·` (U+00B7). **Never** an em dash `—` or any dash-as-separator.
- No ellipsis character `…`; write three dots `...`.
- No carriage-return / mnemonic fixes in generated files beyond what the file already uses.

## Workflow for a .cs edit

1. Read `nox-preferences` (living rules) and the neighbouring file for local conventions.
2. Write the code with tabs, K&R braces, `var`, `_camelCase`, `SCREAMING_SNAKE_CASE`.
3. No new comments.
4. Check the touched file for unused `using` directives (IDE0005) and stray/excessive indentation (tabs only, aligned with the surrounding code).
5. Run `Align C# declarations (=)` on the edited file if it contains adjacent declaration/assignment groups.
6. Build/verify with the `nox-build-verify` skill; check `get_errors` on the file.
