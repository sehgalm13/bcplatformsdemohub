---
layout: default
class: proof
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid card-grid-3">
  <div class="feature-card"><strong>Buy</strong>BC Mosaic is available on AWS Marketplace.</div>
  <div class="feature-card"><strong>Work</strong>Secure research workspaces<br />Role-based access</div>
  <div class="feature-card"><strong>Trace</strong>Audit logging and lineage</div>
</div>

<div class="steps steps-tight">
  <div class="step" v-for="s in $frontmatter.steps" :key="s.title"><span class="step-n">{{ s.title }}</span>{{ s.text }}</div>
</div>
