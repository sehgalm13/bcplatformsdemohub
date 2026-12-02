---
theme: default
title: A country-by-country first-line treatment view for HER2-positive metastatic breast cancer
generated_from: content/storylines/breast-her2.yaml
prospect: Example Oncology Pharma (fictional)
situation: Example Oncology Pharma's medical affairs team is preparing a launch in HER2-positive metastatic breast cancer. They need a current view of first-line treatment patterns in their launch countries, a defensible patient count, and outcomes by HER2 status. Procurement wants to buy through their existing cloud account.
priorities:
  - First-line treatment patterns in each launch country
  - A defensible count of HER2-positive metastatic patients
  - Outcomes by HER2 status
  - Buying through the existing cloud account
nextStep:
  description: Standard-of-care landscape study for HER2-positive metastatic breast cancer.
  owners:
    - BC Platforms solutions lead (name TBD)
    - Example Oncology Pharma medical affairs lead (name TBD)
  date: TBD - agree in the meeting
hubQuery: indication=breast-cancer&countries=ES%2CJP%2CDE%2CGB&stages=IV&biomarkers=her2%3Apositive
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
Read back the launch countries and the three questions: treatment patterns, patient numbers, outcomes. Confirm the procurement route.
-->

---
layout: default
class: payoff
heading: HER2-positive metastatic patients, by site
eyebrow: The answer first
caption: Prompt-based cohort building
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="payoff" :query="$frontmatter.chart_query" height="400px" />

<p class="caption">Sites and countries are synthetic, not the partner network. {{ $frontmatter.caption }}</p>

<!--
Lead with the map. Point at the label: illustrative, synthetic data. The real answer comes from a scoped study across partner sites.
-->

---
layout: default
class: proof
heading: First-line treatment, country by country
eyebrow: For medical affairs
caption: HER2-positive metastatic patients only. Shares come from the synthetic configuration, not observed practice.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="treatments" :query="$frontmatter.chart_query" height="330px" title="First-line treatment, share of patients by country" />

<p class="caption">{{ $frontmatter.caption }} Standard-of-care insights</p>

<!--
Compare countries side by side. Say plainly that these differences are configured in the synthetic data, not observed. Ask what they would expect a real study to show.
-->

---
layout: default
class: proof
heading: From a plain-language question to a cohort you can defend
eyebrow: For HEOR / RWE
prompt: Women with HER2-positive breast cancer, metastatic at diagnosis, in our launch countries.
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
Walk the funnel step by step: stage, HER2 testing, HER2 result. Each step is a criterion the HEOR lead can map to the protocol.
-->

---
layout: default
class: proof
heading: Outcomes by HER2 status
eyebrow: For translational science
chart_query: biomarkers=her2:tested&survivalBy=biomarker:her2
caption: Metastatic patients tested for HER2, split by result.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="survival" :query="$frontmatter.chart_query" height="360px" />

<p class="caption">{{ $frontmatter.caption }} Biomarker intelligence</p>

<!--
Compare the curves and the medians. Same label: illustrative, synthetic data. Ask which subgroup they would want to examine next.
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
One picture: the query travels, results return, data stays with the partner. Use the approved claim wording only.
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
Keep it short and factual. Confirm the procurement route and who runs the security review on their side.
-->

---
layout: default
class: limits
heading: What this data cannot answer
eyebrow: Honest limits
limits:
  - title: Real patient numbers today
    text: The demo runs on synthetic data. A scoped study gives real counts.
  - title: Why a treatment was chosen
    text: Prescribing reasons are rarely recorded. Patterns show what happened, not why.
  - title: Uniform HER2 testing
    text: Testing practice differs by site and year. Untested patients cannot be classified.
  - title: Causation
    text: Outcome differences between groups are not treatment effects without a pre-specified design.
ask: Which of these matter most for your launch questions?
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid">
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong>{{ l.text }}</div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
Be specific about HER2 testing gaps. This is where medical affairs decides whether the data is fit for purpose.
-->

---
layout: default
class: next-step
heading: Proposed next step - a standard-of-care landscape study
eyebrow: Proposed next step
steps:
  - title: Scope
    text: Agree countries, time window and treatment definitions.
  - title: Run
    text: Federated analysis across partner sites that hold relevant data. Data stays with partners.
  - title: Read out
    text: Treatment patterns by country where partner sites hold data, counts, and what the data cannot answer.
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
Propose the landscape study. Agree owners and a date in the room.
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
