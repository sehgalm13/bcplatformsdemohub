---
layout: default
class: capabilities
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid card-grid-3 capability-grid">
  <div v-for="v in $frontmatter.values" :key="v.title" class="feature-card">
    <strong>{{ v.title }}</strong>
    <p>“{{ v.text }}”</p>
  </div>
</div>

<p class="caption">Quoted from {{ $frontmatter.source }}. Shown as the product is described; this deck does not demonstrate each capability.</p>
