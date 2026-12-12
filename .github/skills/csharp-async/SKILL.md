---
name: csharp-async
description: 'C# async rules for the Nox runtime (Unity + UniTask). Use when writing or reviewing async code: async/await, Task vs UniTask, cancellation, main-thread continuations, coroutine interop, ConfigureAwait, fire-and-forget. Adapted from github/awesome-copilot (csharp-async) and tuned to this project.'
---

# C# async in Nox (Unity + UniTask)

## Naming and return types

- Async methods take the `Async` suffix: `LoadAvatarAsync`, `FlushAsync`.
- `Task<T>` when a value is returned, `Task` otherwise.
- Prefer **`UniTask` / `UniTask<T>`** (the project depends on `com.cysharp.unitask`) for game-loop-bound code. It is allocation-free and runs on the Unity player loop.
- `ValueTask<T>` only for genuinely hot allocation paths.
- Never `async void` except Unity event handlers / `UnityEvent` targets. Wrap the body in `try/catch` and log through the Nox logger.

## Main thread

- Unity API calls must run on the main thread. `UniTask` resumes on the player loop by default; do not add `ConfigureAwait(false)` in Unity code.
- `Task`-based code that must touch Unity objects needs an explicit marshal back (UniTask `SwitchToMainThread()`, or the project's dispatcher). Do not assume the synchronization context.
- Do not block: no `.Result`, `.Wait()`, `.GetAwaiter().GetResult()`. This deadlocks the editor and freezes OpenXR.

## Cancellation

- Every operation that can outlive its owner takes a `CancellationToken`.
- Propagate the token to `UniTask.Delay`, `WhenAll`, and I/O. Check `token.ThrowIfCancellationRequested()` in loops.
- If an object is destroyed while an async operation is pending, cancel it (see `nox-ui-cancellation-tokens`). Do not continue touching destroyed `UnityEngine.Object`s.

## Composition

- `UniTask.WhenAll` for independent work; `UniTask.WhenAny` for timeouts and "first wins".
- Scope to the object lifetime: pass the owner's token, or use `GetCancellationTokenOnDestroy()` where the project already does.
- Coroutine interop: `UniTask.ToCoroutine()`, `await someCoroutine` via the helpers already present; do not mix `StartCoroutine` and `await` without a bridge.

## Pitfalls

- Awaiting a `Task` from a `UniTask` method (or the reverse) allocates and can lose the main-thread guarantee. Pick one per layer.
- Fire-and-forget: keep a reference and observe the exception, otherwise failures vanish.
- `async` lambdas passed to `Action` become `async void`; avoid unless the handler is a deliberate event sink.
- Domain reload / play mode: pending async work is not preserved; cancel on `OnDisable` / `OnDestroy`.

Review posture: when asked to review async code, flag blocking calls, missing cancellation, main-thread violations, and `async void`.
