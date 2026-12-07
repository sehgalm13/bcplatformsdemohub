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
    <span v-if="v.status" class="capability-status">{{ v.status }}</span>
  </div>
</div>

<p class="caption">Quoted from {{ $frontmatter.source }}. The status says what this deck shows on synthetic data.</p>
