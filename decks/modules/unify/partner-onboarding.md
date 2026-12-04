---
layout: default
class: proof
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="flow">
  <div class="flow-step" v-for="(s, i) in $frontmatter.steps" :key="s.title">
    <span class="flow-n">{{ s.title }}</span>
    <span>{{ s.text }}</span>
  </div>
</div>

<div class="chips-row">
  <span class="cap-chip">Harmonization to OMOP and other standards</span>
  <span class="cap-chip">Federated access to partner data</span>
</div>
