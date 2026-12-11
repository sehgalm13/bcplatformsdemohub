---
layout: default
class: ehds
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '')" height="410px" />
