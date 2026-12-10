---
layout: default
class: ehds
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="primary-use" :query="'view=' + ($frontmatter.view ?? 'coverage')" height="410px" />
