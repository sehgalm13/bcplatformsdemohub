---
theme: default
title: Seropositive rheumatoid arthritis, analysed inside a governed environment
generated_from: content/storylines/ra-immunology.yaml
prospect: Example Immunology Pharma (fictional)
situation: Example Immunology Pharma wants to understand how biologics and JAK inhibitors are used for seropositive rheumatoid arthritis in Finland, Estonia, Spain and Germany. Their legal team will only approve analyses that run inside a governed environment with a full audit trail. IT wants a short procurement route.
priorities:
  - Analyses run in a governed environment with an audit trail
  - Treatment landscape for biologics and JAK inhibitors by country
  - A cohort size the HEOR team can plan with
  - A short procurement route
nextStep:
  description: Scoped treatment-landscape study for seropositive rheumatoid arthritis.
  owners:
    - BC Platforms solutions lead (name TBD)
    - Example Immunology Pharma medical affairs lead (name TBD)
  date: TBD - agree in the meeting
hubQuery: indication=ra&countries=FI%2CEE%2CES%2CDE&biomarkers=anti-ccp%3Apositive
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
Read back the legal team's condition first: governed environment, full audit trail. Everything else depends on it.
-->

---
layout: default
class: payoff
heading: Seropositive RA patients, by site
eyebrow: The answer first
caption: Prompt-based cohort building
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="payoff" :query="$frontmatter.chart_query" height="400px" />

<p class="caption">Sites and countries are synthetic, not the partner network. {{ $frontmatter.caption }}</p>

<!--
Show the map and the headline number. Point at the label: illustrative, synthetic data.
-->

---
layout: default
class: proof
heading: Who ran what, on which data
eyebrow: For governance / DPO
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
Show the audit trail behind the number on the previous slide. Let legal and the DPO ask their questions; answer from approved claims only.
-->

---
layout: default
class: proof
heading: Biologics and JAK inhibitors, country by country
eyebrow: For medical affairs
caption: Seropositive patients, first-line treatment in the study period.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="treatments" :query="$frontmatter.chart_query" height="330px" title="First-line treatment, share of patients by country" />

<p class="caption">{{ $frontmatter.caption }} Standard-of-care insights</p>

<!--
Compare biologic and JAK shares across countries. Say that these differences are configured in the synthetic data, not observed. Ask what a real study should check.
-->

---
layout: default
class: proof
heading: From a plain-language question to a cohort you can defend
eyebrow: For HEOR / RWE
prompt: Adults with rheumatoid arthritis who tested positive for anti-CCP antibodies, in Finland, Estonia, Spain and Germany.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="cols cols-prompt">
  <div>
    <div class="prompt-bubble">{{ $frontmatter.prompt }}</div>
    <p class="caption">Funnel: simulator view on synthetic data. Prompt-based cohort building</p>
  </div>
  <HubChart chart="funnel" :query="$frontmatter.chart_query" height="330px" title="How each criterion narrows the cohort" />
</div>

<!--
Walk the funnel: testing first, then the result. Untested patients drop out; say so plainly.
-->

---
layout: default
class: trust
heading: Partners keep ownership of their data
eyebrow: Trust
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
One picture: the query travels, results return, data stays with the partner.
-->

---
layout: default
class: proof
heading: How you would buy it and run it
eyebrow: For IT / procurement
steps:
  - title: Procure
    text: Confirm your buying route. Marketplace availability is shown above.
  - title: Review
    text: We propose to include your security review in the scope.
  - title: Use
    text: Your analysts work inside a governed workspace.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid card-grid-3">
  <div class="feature-card"><strong>Buy</strong>BC Mosaic is available on AWS Marketplace.</div>
  <div class="feature-card"><strong>Work</strong>Secure research workspaces<br />Role-based access</div>
  <div class="feature-card"><strong>Trace</strong>Audit logging and lineage</div>
</div>

<div class="steps steps-tight">
  <div class="step" v-for="s in $frontmatter.steps" :key="s.title"><span class="step-n">{{ s.title }}</span>{{ s.text }}</div>
</div>

<!--
Confirm the procurement route and the owner of the security review.
-->

---
layout: default
class: limits
heading: What this data cannot answer
eyebrow: Honest limits
limits:
  - title: Real patient numbers today
    text: The demo runs on synthetic data. A scoped study gives real counts.
  - title: Disease activity
    text: Activity scores are often not recorded in routine data.
  - title: Switching reasons
    text: Why a patient moved to another treatment is rarely recorded.
  - title: Causation
    text: Comparing treatments needs a pre-specified study design.
ask: Which of these would block your study?
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid">
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong>{{ l.text }}</div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
Disease activity scores are the usual surprise. Raise it before they do.
-->

---
layout: default
class: next-step
heading: Proposed next step - a scoped treatment-landscape study
eyebrow: Proposed next step
steps:
  - title: Scope
    text: Agree countries, treatment definitions and the governance setup.
  - title: Run
    text: Analysis inside a governed workspace across partner sites that hold relevant data.
  - title: Read out
    text: Treatment landscape by country where partner sites hold data, counts, and what the data cannot answer.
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
Propose the study and the governance setup together. Agree owners and a date.
-->

---
layout: default
class: appendix
heading: Architecture (appendix)
eyebrow: Appendix
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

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
