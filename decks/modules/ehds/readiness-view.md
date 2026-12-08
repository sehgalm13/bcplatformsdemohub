---
layout: default
class: ehds
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="readiness" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.domain ? '&domain=' + $frontmatter.domain : '') + ($frontmatter.question ? '&question=' + $frontmatter.question : '')" height="410px" />
