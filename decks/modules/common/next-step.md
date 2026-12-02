---
layout: default
class: next-step
---

# Proposed next step

<p class="lead">{{ $slidev.configs.nextStep.description }}</p>

<table>
  <thead><tr><th>Owner</th></tr></thead>
  <tbody><tr v-for="o in $slidev.configs.nextStep.owners" :key="o"><td>{{ o }}</td></tr></tbody>
</table>

<p><strong>Target date:</strong> {{ $slidev.configs.nextStep.date }}</p>
