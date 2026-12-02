---
theme: default
title: A lab-rich type 2 diabetes cohort, harmonized and ready for analysis
generated_from: content/storylines/t2d-cardiometabolic.yaml
prospect: Example Cardiometabolic Pharma (fictional)
situation: Example Cardiometabolic Pharma is planning real-world studies of adults with type 2 diabetes whose HbA1c is above target. Their data science team has been burned before by sources with missing lab values, so lab completeness matters more than raw size. Medical affairs wants to see how newer agents are used across countries.
priorities:
  - Lab results that are actually there, site by site
  - A cohort size that holds up after the lab criteria
  - How newer glucose-lowering agents are used by country
nextStep:
  description: Lab-completeness assessment for an adult type 2 diabetes cohort.
  owners:
    - BC Platforms data science lead (name TBD)
    - Example Cardiometabolic Pharma data science lead (name TBD)
  date: TBD - agree in the meeting
hubQuery: indication=t2d&countries=FI%2CDE%2CGB&biomarkers=hba1c-high%3Apositive&data=labs&age=40-75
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
Read back the lab-completeness concern first. It is their main worry; say it in their words.
-->

---
layout: default
class: payoff
heading: Adults with HbA1c above target and lab results, by site
eyebrow: The answer first
caption: Prompt-based cohort building
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="payoff" :query="$frontmatter.chart_query" height="400px" />

<p class="caption">Sites and countries are synthetic, not the partner network. {{ $frontmatter.caption }}</p>

<!--
Show the map, then say the number already includes the lab-results criterion. Point at the label: illustrative, synthetic data.
-->

---
layout: default
class: proof
heading: Harmonized to OMOP, with the gaps in plain view
eyebrow: For data science
source:
  - 'diag: "T2DM, poorly controlled"'
  - 'lab: "HbA1c, above target"'
omop:
  - "condition_occurrence: Type 2 diabetes concept"
  - "measurement: HbA1c above target, Detected"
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

<!--
Show the source record and its OMOP form, then the completeness view. Point at the lab column first: that is the question they came with.
-->

---
layout: default
class: proof
heading: From a plain-language question to a cohort you can defend
eyebrow: For HEOR / RWE
prompt: Adults in our target age range with type 2 diabetes, HbA1c above target, and lab results available, in Finland, Germany and the UK.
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
Walk the funnel. The step to watch is lab results: it shows how much a lab requirement costs in cohort size.
-->

---
layout: default
class: proof
heading: How newer agents are used, country by country
eyebrow: For medical affairs
caption: First-line treatment for the same cohort, before any treatment criterion.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="treatments" :query="$frontmatter.chart_query" height="330px" title="First-line treatment, share of patients by country" />

<p class="caption">{{ $frontmatter.caption }} Standard-of-care insights</p>

<!--
Compare SGLT2 and GLP-1 shares across countries. Say that these differences are configured in the synthetic data, not observed. Ask what a real study should check.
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
class: limits
heading: What this data cannot answer
eyebrow: Honest limits
limits:
  - title: Real patient numbers today
    text: The demo runs on synthetic data. A scoped study gives real counts.
  - title: Labs outside the source systems
    text: Tests done elsewhere may be missing. Completeness shows what each site holds.
  - title: Adherence
    text: A prescription record does not show whether the medicine was taken.
  - title: Causation
    text: Comparing agents needs a pre-specified study design.
ask: Which gaps would change your study design?
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid">
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong>{{ l.text }}</div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
Lead with labs outside the source systems; it ties back to their main concern.
-->

---
layout: default
class: next-step
heading: Proposed next step - a lab-completeness assessment
eyebrow: Proposed next step
steps:
  - title: Scope
    text: Agree the lab variables, age range and countries.
  - title: Assess
    text: Completeness and counts per partner site that holds relevant data. Data stays with partners.
  - title: Decide
    text: Which sites are fit for the study, and what the data cannot answer.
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
Propose the assessment. Agree owners and a date before the meeting ends.
-->
