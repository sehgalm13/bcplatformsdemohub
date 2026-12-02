---
layout: default
class: next-step
---

<p class="eyebrow">Proposed next step</p>

# {{ $slidev.configs.nextStep.description }}

<div class="steps">
  <div class="step"><span class="step-n">Scope</span>Agree the protocol synopsis, criteria and countries.</div>
  <div class="step"><span class="step-n">Run</span>Federated feasibility across partner sites that hold relevant data. Data stays with partners.</div>
  <div class="step"><span class="step-n">Read out</span>Counts by site, data completeness, and what the data cannot answer.</div>
</div>

<div class="owners">
  <div><span class="muted">Owners</span><span v-for="o in $slidev.configs.nextStep.owners" :key="o" class="owner">{{ o }}</span></div>
  <div><span class="muted">Target date</span><span class="owner">{{ $slidev.configs.nextStep.date }}</span></div>
</div>
