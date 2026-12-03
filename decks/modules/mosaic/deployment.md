---
layout: default
class: proof
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid card-grid-3">
  <div class="feature-card"><strong>Buy</strong>[[claim:mosaic-aws-marketplace]]</div>
  <div class="feature-card"><strong>Work</strong>[[cap:mosaic-secure-workspaces]]<br />[[cap:mosaic-rbac]]</div>
  <div class="feature-card"><strong>Trace</strong>[[cap:mosaic-audit-lineage]]</div>
</div>

<div class="steps steps-tight">
  <div class="step" v-for="s in $frontmatter.steps" :key="s.title"><span class="step-n">{{ s.title }}</span><ClaimText :text="s.text" /></div>
</div>
