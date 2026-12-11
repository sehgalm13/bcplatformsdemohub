---
layout: default
class: evidence
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" :query="'pattern=' + ($frontmatter.pattern ?? 'federated-query') + ($frontmatter.you ? '&you=1' : '') + ($frontmatter.chart_query ? '&' + $frontmatter.chart_query : '')" height="390px" />
