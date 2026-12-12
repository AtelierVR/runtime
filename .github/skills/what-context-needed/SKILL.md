---
name: what-context-needed
description: 'List the files and information needed before answering a wide or ambiguous question about this codebase. Use when a request spans several packages, when the owning file is not obvious, or when the user asks "what do you need to see". Adapted from github/awesome-copilot (what-context-needed).'
---

# What context do you need?

Before answering a question about this codebase, produce this inventory instead of guessing.

## Procedure

1. Restate the question in one line.
2. Search first (`grep_search`, `file_search`) so the list is real, not speculative.
3. List what is still required, in three tiers.
4. Stop and ask for the missing pieces only when they are genuinely unreachable (external files, runtime state, credentials).

## Output format

```markdown
## Files I need

### Must see (required for an accurate answer)
- `Packages/nox.<pkg>/<Folder>/<File>.cs` - why it is needed

### Should see (useful for a complete answer)
- `Packages/nox.<pkg>/nox.mod.json` - why it helps

### Already have
- `path` - from earlier in the conversation

### Uncertainties
- what cannot be determined without more context
```

## Repo-specific defaults

- C# lives in `Packages/nox.<name>/{SDK,CCK,Runtime,Editor}` and is mirrored by asmdefs; check the owning package's `nox.mod.json` for its relations.
- Package connections are in `.github/skills/nox-architecture/references/dependency-graph.md`.
- Runtime behaviour needs the Unity editor (MCP `nox` server) or a `_*` probe, not more `.cs` reading.
- Large generated artifacts (`Library/`, `Temp/`) are noise; ask for a log excerpt instead.
