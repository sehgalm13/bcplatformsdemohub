---
layout: default
class: unify
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />
