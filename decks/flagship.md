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
  description: Scoped feasibility study for the external comparator.
  owners:
    - BC Platforms solutions lead (name TBD)
    - Example Biotech RWE lead (name TBD)
  date: TBD - agree in the meeting
hubQuery: indication=nsclc&countries=FI%2CEE%2CES%2CJP&stages=III%2CIV&subtypes=Adenocarcinoma&biomarkers=egfr%3Apositive
fonts:
  provider: none
layout: default
class: recap
---

<p class="eyebrow">What we heard</p>

# Your situation

<div class="cols cols-recap">
  <p class="lead">{{ $slidev.configs.situation }}</p>
  <ol class="priority-list">
    <li v-for="p in $slidev.configs.priorities" :key="p">{{ p }}</li>
  </ol>
</div>

<p class="ask">Did we get this right?</p>

<!--
Read back the study question, target countries and the DPO constraint. Ask: did we get this right? Adjust before going further.
-->

---
layout: default
class: payoff
---

<p class="eyebrow">The answer first</p>

# What a feasibility answer looks like

<HubChart chart="payoff" height="400px" />

<p class="caption">Sites and countries are synthetic, not the partner network. Prompt-based cohort building</p>

<!--
Open the feasibility simulator in the hub with the NSCLC preset and the four target countries. Point at the label: illustrative, synthetic data. Then say what the real answer would come from: a scoped feasibility study.
-->

---
layout: default
class: proof
---

<p class="eyebrow">For HEOR / RWE</p>

# From a plain-language question to a cohort you can defend

<div class="cols cols-prompt">
  <div>
    <div class="prompt-bubble">Adults with advanced EGFR-mutated adenocarcinoma of the lung, diagnosed in the study period, in our target countries.</div>
    <p class="caption">Funnel: simulator view on synthetic data. Prompt-based cohort building</p>
  </div>
  <HubChart chart="funnel" height="330px" title="How each criterion narrows the cohort" />
</div>

<!--
Show how the cohort on the payoff screen was defined. Walk the inclusion and exclusion criteria concept by concept, so the HEOR lead can map them to the protocol.
-->

---
layout: default
class: trust
---

<p class="eyebrow">Trust</p>

# Partners keep ownership of their data

<div class="fed">
  <div class="fed-node fed-you">Your research team<span>asks the question</span></div>
  <div class="fed-flow">
    <div class="fed-arrow">query travels →</div>
    <div class="fed-arrow back">← results return</div>
  </div>
  <div class="fed-sites">
    <div class="fed-node">Partner site<span>data stays here</span></div>
    <div class="fed-node">Partner site<span>data stays here</span></div>
    <div class="fed-node">Partner site<span>data stays here</span></div>
  </div>
</div>

<p class="statement">Partners keep ownership; data is accessed, never physically shared.</p>

<!--
Explain federation with one picture: data is accessed where it sits and is never physically shared. Use the approved claim wording only.
-->

---
layout: default
class: proof
---

<p class="eyebrow">For governance / DPO</p>

# Who ran what, on which data

<div class="audit">
  <div class="audit-row audit-head"><span>Who</span><span>Action</span><span>Data</span><span>Outcome</span></div>
  <div class="audit-row"><span>RWE analyst</span><span>Cohort defined</span><span>Harmonized NSCLC tables</span><span>Logged</span></div>
  <div class="audit-row"><span>RWE analyst</span><span>Feasibility counts</span><span>All target sites</span><span>Logged</span></div>
  <div class="audit-row"><span>Data steward</span><span>Roles assigned</span><span>Workspace</span><span>Logged</span></div>
  <div class="audit-row"><span>Biostatistician</span><span>Survival analysis</span><span>Cohort, outcomes</span><span>Lineage recorded</span></div>
</div>

<p class="label-synthetic">Illustrative (synthetic data)</p>

<div class="chips-row">
  <span class="cap-chip">Audit logging and lineage</span>
  <span class="cap-chip">Role-based access</span>
  <span class="cap-chip">Secure research workspaces</span>
</div>

<!--
Show the audit log and lineage for this analysis. Let the DPO ask the questions.
-->

---
layout: default
class: proof
---

<p class="eyebrow">For translational science</p>

# Compare a biomarker-defined subgroup

<HubChart chart="survival" query="biomarkers=egfr:tested&survivalBy=biomarker:egfr" height="360px" />

<p class="caption">Same cohort, split by EGFR status among tested patients. Biomarker intelligence</p>

<!--
Split the cohort by EGFR status among tested patients and compare survival. Same label: illustrative, synthetic data.
-->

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

<p class="caption">Harmonization to OMOP and other standards</p>

<!--
Show one source record next to its harmonized OMOP form, then how a completeness view would show which sites hold which data (synthetic here).
-->

---
layout: default
class: limits
---

<p class="eyebrow">Honest limits</p>

# What this data cannot answer

<div class="card-grid">
  <div class="limit-card"><strong>Real patient numbers today</strong>The demo runs on synthetic data. A scoped study gives real counts.</div>
  <div class="limit-card"><strong>Enrolment</strong>A feasibility count is not an enrolment number. Eligibility still needs protocol-level criteria.</div>
  <div class="limit-card"><strong>Uniform coverage</strong>Sites differ in what they capture. A scoped study's completeness view shows where.</div>
  <div class="limit-card"><strong>Causation</strong>Comparative effectiveness needs a pre-specified study design.</div>
</div>

<p class="ask">Which of these matter most for your study?</p>

<!--
Be specific. Name the questions that need a different design or data source. This is where trust is won.
-->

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
