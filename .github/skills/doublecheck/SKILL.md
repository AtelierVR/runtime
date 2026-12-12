---
name: doublecheck
description: 'Verify factual claims in a response before presenting them: extract claims, check consistency, rate confidence, and flag likely hallucinations. Use for documentation, protocol or API claims, version specifics, and any statement that cites a source. Adapted from github/awesome-copilot (doublecheck) and trimmed for this repository.'
---

# Doublecheck

For responses that assert facts (API behaviour, version specifics, protocol details, Unity/VRChat semantics, citations), run this check before answering.

## When it applies

- Applies: factual or technical claims, summaries of documents, version-dependent behaviour, anything with a citation or a precise number.
- Does not apply: code generation, refactors, brainstorming, status updates. Skip silently.

## Steps

1. **Extract claims.** Pull every verifiable assertion (fact, statistic, citation, entity, causal or temporal claim). Give each an id.
2. **Internal consistency.** Flag contradictions between claims; no external check needed for those.
3. **Source check.** For version-specific, API, or protocol claims, verify against the actual code in `Packages/nox.*`, the committed docs, or the upstream docs. Prefer the primary source over memory.
4. **Adversarial pass.** Look for: fabricated API names, precise numbers with no source, confident specifics on uncertain topics, correct name attached to the wrong behaviour, outdated-version claims, overgeneralization, missing qualifiers.
5. **Rate** each claim: `VERIFIED` (source found), `PLAUSIBLE` (consistent, no source), `UNVERIFIED`, `DISPUTED`, `FABRICATION RISK`.

## Output

Append a short block only when something is uncertain:

```
Verification
- [VERIFIED] "<claim>" - <file:line or URL>
- [PLAUSIBLE] "<claim>" - no source found
- [DISPUTED] "<claim>" - <contradicting source>
```

If any claim is `DISPUTED` or `FABRICATION RISK`, put the warning at the top of the answer.

## In this repo

- The code is the source of truth: cite `Packages/...` paths and symbols, not memory.
- Unity/OpenXR/VRChat behaviour: cite the version (`6000.4.4f1`) and the package, and say when it was observed in the running editor rather than read from code.
- Never state that a build passed, a test ran, or a symbol exists without the command output or a file reference.
