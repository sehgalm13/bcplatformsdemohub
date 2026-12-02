---
layout: default
class: proof
---

<p class="eyebrow">For data science</p>

# Harmonized to OMOP, with the gaps in plain view

<div class="cols cols-omop">
  <div class="omop">
    <div class="omop-card">
      <div class="omop-title">Source record (synthetic)</div>
      <div><code>dx_text</code> "NSCLC adenocarcinoma"</div>
      <div><code>egfr</code> "positive, exon deletion"</div>
    </div>
    <div class="omop-arrow">↓ harmonized</div>
    <div class="omop-card omop-target">
      <div class="omop-title">OMOP CDM</div>
      <div><code>condition_occurrence</code> NSCLC concept</div>
      <div><code>measurement</code> EGFR mutation · Detected</div>
    </div>
  </div>
  <HubChart chart="completeness" query="level=country" height="260px" title="Share of the cohort with each data type, by country" />
</div>

<p class="caption">[[cap:unify-omop-harmonization]]</p>
