---
layout: default
class: ehds
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="category" :query="'category=' + ($frontmatter.category ?? 'discharge-reports') + ($frontmatter.indication ? '&indication=' + $frontmatter.indication : '')" height="410px" />
