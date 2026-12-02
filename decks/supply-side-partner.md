---
theme: default
title: Join the network without giving up control of your data
generated_from: content/storylines/supply-side-partner.yaml
prospect: Example University Hospital (fictional)
situation: Example University Hospital wants its clinicians to take part in more international research. Its data protection officer will not allow patient-level data to leave the hospital, and its IT team has little capacity for new systems. The research office wants to know what the hospital would gain.
priorities:
  - Patient-level data never leaves the hospital
  - Clear benefits for the hospital's research
  - A light load on hospital IT
nextStep:
  description: Data partnership assessment with Example University Hospital.
  owners:
    - BC Platforms partnerships lead (name TBD)
    - Example University Hospital research director (name TBD)
  date: TBD - agree in the meeting
hubQuery: indication=t2d&countries=FI%2CEE%2CES%2CJP%2CDE%2CGB&biomarkers=hba1c-high%3Apositive
fonts:
  provider: none
layout: default
class: recap
heading: Your situation
eyebrow: What we heard
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="cols cols-recap">
  <p class="lead">{{ $slidev.configs.situation }}</p>
  <ol class="priority-list">
    <li v-for="p in $slidev.configs.priorities" :key="p">{{ p }}</li>
  </ol>
</div>

<p class="ask">Did we get this right?</p>

<!--
Read back the DPO's condition first. Then the research office's question: what does the hospital gain?
-->

---
layout: default
class: payoff
heading: How a researcher's question reaches sites (synthetic example)
eyebrow: The answer first
caption: An example question about adults with type 2 diabetes.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="payoff" :query="$frontmatter.chart_query" height="400px" />

<p class="caption">Sites and countries are synthetic, not the partner network. {{ $frontmatter.caption }}</p>

<!--
Show how one feasibility question returns counts per site. Point at the label: synthetic sites, not the real network. Their hospital would be one of the circles; patient-level data would stay with them.
-->

---
layout: default
class: trust
heading: Partners keep ownership of their data
eyebrow: Trust
asker: A life-science research team
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="fed">
  <div class="fed-node fed-you">{{ $frontmatter.asker ?? "Your research team" }}<span>asks the question</span></div>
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
This is the DPO's slide. The query travels to the hospital; results return; patient-level data stays. Use the approved claim wording only.
-->

---
layout: default
class: proof
heading: Queries are logged and traceable
eyebrow: For your DPO
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="audit">
  <div class="audit-row audit-head"><span>Who</span><span>Action</span><span>Data</span><span>Outcome</span></div>
  <div class="audit-row"><span>Analyst</span><span>Cohort defined</span><span>Harmonized cohort tables</span><span>Logged</span></div>
  <div class="audit-row"><span>Analyst</span><span>Feasibility counts</span><span>All target sites</span><span>Logged</span></div>
  <div class="audit-row"><span>Data steward</span><span>Roles assigned</span><span>Workspace</span><span>Logged</span></div>
  <div class="audit-row"><span>Biostatistician</span><span>Outcome analysis</span><span>Cohort, outcomes</span><span>Lineage recorded</span></div>
</div>

<p class="label-synthetic">Illustrative (synthetic data)</p>

<div class="chips-row">
  <span class="cap-chip">Audit logging and lineage</span>
  <span class="cap-chip">Role-based access</span>
  <span class="cap-chip">Secure research workspaces</span>
</div>

<!--
Show the audit trail. Then say what still needs to be confirmed in writing: who approves which studies run on the hospital's data.
-->

---
layout: default
class: proof
heading: What the hospital could gain
eyebrow: For research leadership
chart_query: indication=t2d
values:
  - title: Research collaborations
    text: "TODO-CLAIM: how partners take part in studies that use their data."
  - title: Visibility
    text: "TODO-CLAIM: how partner sites are presented to research sponsors."
  - title: Return for the hospital
    text: "TODO-CLAIM: the partner model and what partners receive."
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="cols cols-prompt">
  <div class="card-grid card-grid-1">
    <div class="feature-card" v-for="v in $frontmatter.values" :key="v.title"><strong>{{ v.title }}</strong>{{ v.text }}</div>
  </div>
  <HubChart chart="map" :query="$frontmatter.chart_query" height="330px" title="How one feasibility question reaches sites (synthetic example)" />
</div>

<!--
Do not improvise numbers or terms here. Every card still needs an approved claim. Say that the partnership terms come in writing.
-->

---
layout: default
class: proof
heading: From your source systems to federated access
eyebrow: For hospital IT
steps:
  - title: Assess
    text: Map your source systems and the data they hold.
  - title: Harmonize
    text: "Your data is mapped to OMOP. TODO-CLAIM: where harmonization runs."
  - title: Connect
    text: Federated access only. Partners keep ownership; data is accessed, never physically shared.
  - title: Operate
    text: "TODO-CLAIM: support model and ongoing effort for hospital IT."
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="flow">
  <div class="flow-step" v-for="(s, i) in $frontmatter.steps" :key="s.title">
    <span class="flow-n">{{ s.title }}</span>
    <span>{{ s.text }}</span>
  </div>
</div>

<div class="chips-row">
  <span class="cap-chip">Harmonization to OMOP and other standards</span>
  <span class="cap-chip">Federated access to partner data</span>
</div>

<!--
Walk one step at a time. Do not estimate effort or timelines without an approved claim; make them part of the assessment.
-->

---
layout: default
class: limits
heading: What joining does not change
eyebrow: Honest limits
limits:
  - title: Your approvals
    text: Who holds consent, legal basis and ethics approvals is confirmed in writing.
  - title: Data you do not capture
    text: Harmonization maps what exists. It cannot fill gaps in the source systems.
  - title: Study volume
    text: We cannot promise how many studies will use your data.
  - title: Clinical workload
    text: Research participation still needs your clinicians' time.
ask: Which of these needs a written answer before you decide?
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid">
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong>{{ l.text }}</div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
Honest limits win the DPO and the research director. Do not soften them.
-->

---
layout: default
class: next-step
heading: Proposed next step - a data partnership assessment
eyebrow: Proposed next step
steps:
  - title: Assess
    text: Review source systems, data coverage and governance requirements.
  - title: Pilot
    text: Harmonize a defined data scope, with the set-up confirmed in writing.
  - title: Decide
    text: The hospital decides on joining, with the partnership terms in writing.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $slidev.configs.nextStep.description }}

<div class="steps">
  <div class="step" v-for="s in $frontmatter.steps" :key="s.title"><span class="step-n">{{ s.title }}</span>{{ s.text }}</div>
</div>

<div class="owners">
  <div><span class="muted">Owners</span><span class="owner-list"><span v-for="o in $slidev.configs.nextStep.owners" :key="o" class="owner">{{ o }}</span></span></div>
  <div><span class="muted">Target date</span><span class="owner">{{ $slidev.configs.nextStep.date }}</span></div>
</div>

<!--
Propose the assessment. Agree owners on both sides and a date.
-->
