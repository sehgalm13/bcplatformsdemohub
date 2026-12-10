---
layout: default
class: ehds
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patient-summary" :query="'stage=' + ($frontmatter.stage ?? 'deliver') + '&setting=' + ($frontmatter.setting ?? 'hospital') + ($frontmatter.indication ? '&indication=' + $frontmatter.indication : '')" height="410px" />
