---
layout: default
class: payoff
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="payoff" :query="$frontmatter.chart_query" height="345px" />

<p class="caption">Sites and countries are synthetic, not the partner network. {{ $frontmatter.caption }}</p>
