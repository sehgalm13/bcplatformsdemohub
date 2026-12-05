---
layout: default
class: unify
unify_clicks: true
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ingest')" :step="$clicks" height="410px" />
