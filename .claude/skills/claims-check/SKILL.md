---
name: claims-check
description: Verify every figure, certification and capability in decks, storylines and hub content against the claims files, and report what needs a claim, owner or review.
---

# Claims check

1. Run `pnpm content:validate` and `pnpm claims:check --strict`. Report errors grouped by file.
2. Then use the `claims-reviewer` subagent for what the script cannot see: capability statements in prose that go beyond the claim text, customer or partner names, roadmap items presented as available, retired products, and missing "Illustrative (synthetic data)" labels.
3. For each problem propose one fix: reference an existing claim, reword to match the claim, or add `TODO-CLAIM` and list the claim that would be needed (statement, suggested source type, owner team). Never invent a source, owner or figure.
4. Summarise: errors, warnings, TODO-CLAIMs, and claims whose `review_by` is within 30 days.
