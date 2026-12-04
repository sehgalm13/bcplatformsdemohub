---
layout: default
class: patterns
pattern_clicks: true
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patterns" :query="'pattern=' + $frontmatter.pattern + ($frontmatter.you ? '&you=1' : '')" :step="$clicks" height="390px" />
