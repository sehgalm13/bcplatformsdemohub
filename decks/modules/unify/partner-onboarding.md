---
layout: default
class: proof
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="flow">
  <div class="flow-step" v-for="(s, i) in $frontmatter.steps" :key="s.title">
    <span class="flow-n">{{ s.title }}</span>
    <span><ClaimText :text="s.text" /></span>
  </div>
</div>

<div class="chips-row">
  <span class="cap-chip">[[cap:unify-omop-harmonization]]</span>
  <span class="cap-chip">[[cap:network-federated-access]]</span>
</div>
