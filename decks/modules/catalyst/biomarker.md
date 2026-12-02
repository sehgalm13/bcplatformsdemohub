---
layout: default
class: proof
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="survival" :query="$frontmatter.chart_query" height="360px" />

<p class="caption">{{ $frontmatter.caption }} [[cap:catalyst-biomarker-intelligence]]</p>
