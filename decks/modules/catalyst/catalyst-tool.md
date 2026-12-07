---
layout: default
class: catalyst
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="catalyst" :query="'tool=' + ($frontmatter.tool ?? 'catalyst-360') + ($frontmatter.prompt ? '&prompt=' + encodeURIComponent($frontmatter.prompt) : '') + ($frontmatter.segment ? '&segment=' + $frontmatter.segment : '')" height="410px" />
