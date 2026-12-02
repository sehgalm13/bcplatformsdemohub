---
theme: default
title: From study question to feasible cohort, without moving the data
generated_from: content/storylines/flagship.yaml
prospect: Example Biotech (fictional)
situation: Example Biotech is planning a real-world external comparator for an EGFR-mutated non-small cell lung cancer programme. They need to know quickly whether enough patients exist in their target countries, and their DPO will not approve any design that copies patient-level data out of a partner's environment.
priorities:
  - Feasibility answer for the external comparator, by country
  - Data stays under partner control, with a full audit trail
  - Biomarker-defined subgroup (EGFR-mutated)
  - Analysts can work on harmonized data with their own methods
nextStep:
  description: Scoped feasibility study for the external comparator in the target countries.
  owners:
    - BC Platforms solutions lead (name TBD)
    - Example Biotech RWE lead (name TBD)
  date: TBD - agree in the meeting
fonts:
  provider: none
layout: default
class: recap
---

# Your situation, as we heard it

<p class="lead">{{ $slidev.configs.situation }}</p>

<h3>Your priorities, in your order</h3>
<ol>
  <li v-for="p in $slidev.configs.priorities" :key="p">{{ p }}</li>
</ol>

<p class="ask">Did we get this right?</p>

<!--
Read back the study question, target countries and the DPO constraint. Ask: did we get this right? Adjust before going further.
-->

---
layout: center
class: payoff
---

# An illustrative feasibility view

<p class="label-synthetic">Illustrative (synthetic data)</p>

Live in the hub: **Feasibility simulator**, indication and countries from your brief.

<p class="caption">The simulator uses a synthetic extract, not partner data. Prompt-based cohort building</p>

<!--
Open the feasibility simulator in the hub with the NSCLC preset and the four target countries. Point at the label: illustrative, synthetic data. Then say what the real answer would come from: a scoped feasibility study.
-->

---
layout: two-cols
class: proof
---

# From question to cohort

<p class="persona">For HEOR / RWE</p>

**The question, in plain language**

> Adults with EGFR-mutated non-small cell lung cancer, diagnosed in the study period, in our target countries.

::right::

**The cohort definition behind it**

- Condition: non-small cell lung cancer
- Biomarker: EGFR mutation detected
- Age: adults
- Countries: from your brief

<p class="caption">Prompt-based cohort building</p>

<!--
Show how the cohort on the payoff screen was defined. Walk the inclusion and exclusion criteria concept by concept, so the HEOR lead can map them to the protocol.
-->

---
layout: default
class: trust
---

# Partners keep ownership of their data

```mermaid
flowchart LR
  R[Your researcher] -->|query| P1[Partner site A]
  R -->|query| P2[Partner site B]
  P1 -->|results| R
  P2 -->|results| R
```

<p class="caption">Partners keep ownership; data is accessed, never physically shared</p>

<!--
Explain federation with one picture: data is accessed where it sits and is never physically shared. Use the approved claim wording only.
-->

---
layout: default
class: proof
---

# Who ran what, on which data

<p class="persona">For governance / DPO</p>

- Audit logging and lineage
- Role-based access
- Secure research workspaces

**Live:** open the audit trail for the analysis behind the payoff.

<!--
Show the audit log and lineage for this analysis. Let the DPO ask the questions.
-->

---
layout: center
class: proof
---

# The EGFR-mutated subgroup

<p class="persona">For translational science</p>

Same cohort, one more filter. The subgroup is shown per country in the simulator.

<p class="label-synthetic">Illustrative (synthetic data)</p>

<p class="caption">Biomarker intelligence</p>

<!--
Apply the biomarker filter in the simulator and show the subgroup per country. Same label: illustrative, synthetic data.
-->

---
layout: two-cols
class: proof
---

# Harmonized to OMOP

<p class="persona">For data science</p>

**Source record (synthetic)**

```text
pt_ref: SYN-00042
dx_text: "NSCLC adenocarcinoma"
egfr: "positive (exon 19 del)"
```

::right::

**Harmonized (OMOP CDM, synthetic)**

```text
person_id: 42
condition_concept_id: <NSCLC concept>
measurement_concept_id: <EGFR mutation concept>
value_as_concept_id: <Detected>
```

<p class="caption">Harmonization to OMOP and other standards</p>

<!--
Show one source record next to its harmonized OMOP form, then a query on the harmonized tables.
-->

---
layout: default
class: limits
---

# What this data cannot answer

- **Today's demo numbers are not real.** They come from a synthetic extract and say nothing about actual patient counts.
- **A feasibility count is not an enrolment number.** Eligibility still needs protocol-level criteria and, where relevant, chart review.
- **Coverage differs by partner and country.** Some variables are not captured in every source.
- **Association is not causation.** Comparative effectiveness needs a pre-specified study design.

<p class="ask">Which of these matter most for your study?</p>

<!--
Be specific. Name the questions that need a different design or data source. This is where trust is won.
-->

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

<!--
Propose the scoped feasibility study. Agree owners and dates in the room and write them on the slide before the meeting ends.
-->

---
layout: default
class: appendix
---

# Architecture (appendix)

```mermaid
flowchart LR
  subgraph Partner[Partner environment]
    S[Source data] --> U[Harmonized data]
  end
  subgraph TRE[BC Mosaic workspace]
    A[Analysis] --> L[Audit log and lineage]
  end
  A -->|federated query| U
  U -->|results| A
```

<p class="caption">BC Mosaic trusted research environment</p>

<p class="todo">TODO-CLAIM: diagram needs review and a claim entry from solutions architecture.</p>
