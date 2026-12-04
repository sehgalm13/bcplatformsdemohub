---
layout: default
class: proof
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="cols cols-omop">
  <div class="omop">
    <div class="omop-card">
      <div class="omop-title">Source record (synthetic)</div>
      <div v-for="l in $frontmatter.source" :key="l">{{ l }}</div>
    </div>
    <div class="omop-arrow">↓ harmonized</div>
    <div class="omop-card omop-target">
      <div class="omop-title">OMOP CDM</div>
      <div v-for="l in $frontmatter.omop" :key="l">{{ l }}</div>
    </div>
  </div>
  <HubChart chart="completeness" :query="'level=country&' + ($frontmatter.chart_query ?? '')" height="260px" title="Share of the cohort with each data type, by country" />
</div>

<p class="caption">Harmonization to OMOP and other standards</p>
