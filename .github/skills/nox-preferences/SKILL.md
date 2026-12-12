---
name: nox-preferences
description: 'Living record of the user''s coding preferences for this project. Read before writing or editing code. Update it (and the linked files) whenever the user states a new rule: "do it like this", "I prefer…", "never…", "from now on…", a style/architecture decision, a tooling choice.'
argument-hint: 'Optional: a new rule to record, or "show" to list current rules'
---

# Nox preferences (self-updating)

This skill is the **single place where the user's decisions are recorded**. It is expected to change often. Every time the user expresses a preference, a correction, or a "do it this way from now on", you MUST persist it here before continuing.

## When to update

Trigger phrases (any language): "fais comme ça", "je préfère", "à partir de maintenant", "ne fais plus", "toujours", "jamais", "use X instead of Y", "on ne fait pas ça ici", "style", "convention", "règle".

Also update when the user edits your output in a way that reveals a rule you did not know (e.g. they re-align a block you left unaligned, rename a field, remove a comment you added).

## How to update

1. Read `./references/preferences.md`.
2. Append (or amend) a **single bullet** under the right heading. Keep it one line, imperative, testable. No prose, no rationale unless the reason changes the rule.
3. If the rule has a machine-checkable form, propagate it:
   - formatting / naming → `.editorconfig`
   - a repeatable command → `.vscode/tasks.json`
   - a hard "never touch X" → `.github/copilot-instructions.md`
   - a whole topic → the matching skill (`nox-csharp-style`, `nox-architecture`, `nox-build-verify`)
4. Remove or fix rules that the new instruction contradicts. Never keep two conflicting bullets.
5. Tell the user, in one line, which file(s) you changed.

## Rules

- Only record what the user actually said or demonstrated. Do not invent preferences.
- Keep `references/preferences.md` short: it is loaded often. One bullet = one rule.
- Do not rewrite the user's wording into a long paragraph; compress to the decision.
- If a "rule" is a one-off request (this file, this time), do not record it.
- If you are unsure whether it is a lasting rule, ask once, then record the answer.

## Layout of the rule file

`references/preferences.md` is grouped by topic and only contains bullets:

```
## Code style
- …

## Architecture
- …

## Tooling / workflow
- …

## Text and communication
- …
```

Start from the current file; extend it, do not replace it.
