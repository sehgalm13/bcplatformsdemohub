---
layout: default
class: appendix
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

```mermaid
flowchart LR
  subgraph Partner[Partner environment]
    S[Source data] --> U[Harmonized data]
  end
  subgraph TRE[BC Mosaic workspace]
    A[Analysis] --> L[Audit log and lineage]
  end
  A -->|federated query| U
  U -->|results| A
```

<p class="caption">[[claim:mosaic-tre]]</p>

<p class="todo-line"><ClaimText>TODO-CLAIM: diagram needs review and a claim entry from solutions architecture.</ClaimText></p>
