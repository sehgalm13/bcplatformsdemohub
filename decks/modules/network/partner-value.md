---
layout: default
class: proof
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="cols cols-prompt">
  <div class="card-grid card-grid-1">
    <div class="feature-card" v-for="v in $frontmatter.values" :key="v.title"><strong>{{ v.title }}</strong><ClaimText :text="v.text" /></div>
  </div>
  <HubChart chart="map" :query="$frontmatter.chart_query" height="330px" title="How one feasibility question reaches sites (synthetic example)" />
</div>
