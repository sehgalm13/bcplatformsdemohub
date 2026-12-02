---
layout: default
class: proof
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="treatments" :query="$frontmatter.chart_query" height="330px" title="First-line treatment, share of patients by country" />

<p class="caption">{{ $frontmatter.caption }} [[cap:catalyst-standard-of-care]]</p>
