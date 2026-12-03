---
layout: default
class: limits
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid">
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong><ClaimText :text="l.text" /></div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>
