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
**Say:** Before we show anything, let us check that we understood your situation.

**Show:**
- Read the situation aloud, then each priority in order.
- Pause on the DPO condition. It shapes everything that follows.

**Ask:** Did we get this right, and is the order of priorities still the same?

**If asked:**
- *Can we skip ahead to the numbers?* Yes. The next slide is the answer. The rest explains how we got there.

**Next:** Here is what an answer to your first priority looks like.
-->

---
layout: default
class: payoff
heading: What a feasibility answer looks like
eyebrow: The answer first
caption: Prompt-based cohort building
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="payoff" :query="$frontmatter.chart_query" height="345px" />

<p class="caption">Sites and countries are synthetic, not the partner network. {{ $frontmatter.caption }}</p>

<!--
**Say:** This is what a feasibility answer looks like for your question, before any workflow.

**Show:**
- Point at the label first: illustrative, synthetic data.
- Read the headline number, then the country totals beside the map.
- Point at a hollow circle: a site whose small count is hidden to protect privacy.
- For a what-if question, click Open in simulator and change one criterion live.

**Ask:** If this were your real data, which country would you look at first?

**If asked:**
- *Are these real patient numbers?* No. They come from a synthetic extract. Real counts come from a scoped feasibility study across partner sites.
- *Are these your actual partner sites?* No. Sites and countries here are synthetic. Which partners hold relevant data is part of the scoped study.
- *Why are some circles hollow?* Those sites have a small number of matching patients. Small counts are hidden to reduce the risk of re-identification.

**Next:** So how do we get from your question to this number?
-->

---
layout: default
class: proof
heading: From a plain-language question to a cohort you can defend
eyebrow: For HEOR / RWE
prompt: Adults with advanced EGFR-mutated adenocarcinoma of the lung, diagnosed in the study period, in our target countries.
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
**Say:** This is the question in plain language, and the cohort definition behind it.

**Show:**
- Read the prompt aloud.
- Walk the funnel from top to bottom: stage, histology, EGFR testing, EGFR result.
- Stop on the testing step. Untested patients cannot be classified, and the funnel shows what that costs.

**Ask:** Which of these criteria would your protocol define differently?

**If asked:**
- *Can we add our own inclusion criteria?* In the simulator, yes. Click Open in simulator and add a criterion live. In a real study the definition is agreed with you during scoping.
- *How is a concept like EGFR mutation mapped?* Through harmonization to OMOP. The data science slide shows a record before and after.
- *What about the study period?* The synthetic data covers a fixed period. A real study sets the window with you.

**Next:** Before the numbers go any further, here is where the data actually sits.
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
**Say:** Your DPO's condition is the design principle here.

**Show:**
- Follow the arrows: the query travels to the partner site and results return.
- Read the statement at the bottom. It is our approved wording.

**Ask:** Is this what your DPO needs to see?

**If asked:**
- *Does any patient-level data leave the partner?* Partners keep ownership; data is accessed, never physically shared.
- *What exactly comes back to us?* We will confirm the output controls for your study in writing.
- *Which legal basis applies?* That depends on the partner and the country. It is part of the scoped study.

**Next:** Your DPO will also want to know who did what. That is next.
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
**Say:** Here is the trail behind the number you saw at the start.

**Show:**
- Read one row across: who, what action, on which data, the outcome.
- Point at the label: this is an illustrative mock-up with synthetic entries.
- Point at the three capability tags under the table.

**Ask:** What would your DPO want to see in this trail that is not here?

**If asked:**
- *Can our DPO see the audit log directly?* We will confirm who can see the audit log, and how, in writing.
- *Is this the real product screen?* No. It is an illustrative mock-up. We can arrange a walkthrough of the environment in a follow-up session.

**Next:** Now to your third priority: the EGFR-mutated subgroup.
-->

---
layout: default
class: proof
heading: Compare a biomarker-defined subgroup
eyebrow: For translational science
chart_query: biomarkers=egfr:tested&survivalBy=biomarker:egfr
caption: Same cohort, split by EGFR status among tested patients.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="survival" :query="$frontmatter.chart_query" height="360px" />

<p class="caption">{{ $frontmatter.caption }} Biomarker intelligence</p>

<!--
**Say:** Same cohort, one more split: EGFR status among tested patients.

**Show:**
- Point at the label: illustrative, synthetic data.
- Compare the two curves, then the medians in the legend.
- Hover over a curve to read survival at that month.

**Ask:** Which subgroup would you want to examine next?

**If asked:**
- *Is this a treatment effect?* No. It compares groups. A treatment effect needs a pre-specified study design.
- *Why do the groups differ?* The synthetic data is set up so that groups differ, to show how the comparison works. It is not a finding.
- *Can we split by another biomarker?* Yes. Click Open in simulator and pick another biomarker under Compare by.

**Next:** All of this depends on harmonized data. Here is what that means.
-->

---
layout: default
class: proof
heading: Harmonized to OMOP, with the gaps in plain view
eyebrow: For data science
source:
  - 'dx_text: "NSCLC adenocarcinoma"'
  - 'egfr: "positive, exon deletion"'
omop:
  - "condition_occurrence: NSCLC concept"
  - "measurement: EGFR mutation, Detected"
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
**Say:** This is one synthetic source record, and the same record after harmonization.

**Show:**
- Read the source lines, then the OMOP lines below them.
- Move to the completeness view: share of the cohort with each data type, by country.
- Point at the lightest cell and say what it would mean for a study.

**Ask:** Which data type matters most for your analysis plan?

**If asked:**
- *Can our analysts use their own methods and code?* We will confirm the analysis options for your team in writing. Today you see the harmonized data they would work on.
- *How good is the mapping?* Mapping quality is part of the scoped study read-out. We do not quote accuracy figures without a source.

**Next:** Before we propose a next step, here is what this data cannot answer.
-->

---
layout: default
class: limits
heading: What this data cannot answer
eyebrow: Honest limits
limits:
  - title: Real patient numbers today
    text: The demo runs on synthetic data. A scoped study gives real counts.
  - title: Enrolment
    text: A feasibility count is not an enrolment number. Eligibility still needs protocol-level criteria.
  - title: Uniform coverage
    text: Sites differ in what they capture. A scoped study's completeness view shows where.
  - title: Causation
    text: Comparative effectiveness needs a pre-specified study design.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid">
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong><ClaimText :text="l.text" /></div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
**Say:** Here is where this data stops.

**Show:**
- Read each card in one sentence.
- Stop on the card that matches their biggest risk.

**Ask:** Which of these matter most for your study?

**If asked:**
- *So what can we rely on?* The questions the data fits. The scoped study shows which those are, site by site.

**Next:** That leads straight to the next step.
-->

---
layout: default
class: next-step
heading: "Proposed next step: a scoped feasibility study"
eyebrow: Proposed next step
steps:
  - title: Scope
    text: Agree the protocol synopsis, criteria and countries.
  - title: Run
    text: Federated feasibility across partner sites that hold relevant data. Data stays with partners.
  - title: Read out
    text: Counts by site, data completeness, and what the data cannot answer.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $slidev.configs.nextStep.description }}

<div class="steps">
  <div class="step" v-for="s in $frontmatter.steps" :key="s.title"><span class="step-n">{{ s.title }}</span><ClaimText :text="s.text" /></div>
</div>

<div class="owners">
  <div><span class="muted">Owners</span><span class="owner-list"><span v-for="o in $slidev.configs.nextStep.owners" :key="o" class="owner">{{ o }}</span></span></div>
  <div><span class="muted">Target date</span><span class="owner">{{ $slidev.configs.nextStep.date }}</span></div>
</div>

<!--
**Say:** We propose a scoped feasibility study, in three steps, with owners on both sides.

**Show:**
- Walk scope, run and read out.
- Agree the owners and the date with them, and note them on the account page afterwards.

**Ask:** Who on your side owns this, and when should we meet next?

**If asked:**
- *What does it cost?* We will send a proposal after this meeting. Pricing is not part of this deck.
- *How long does it take?* The proposal will include a timeline once the scope is agreed.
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

<p class="todo-line"><ClaimText>TODO-CLAIM: diagram needs review and a claim entry from solutions architecture.</ClaimText></p>

<!--
Only if asked. The diagram still needs review by solutions architecture.
-->

---
layout: default
class: patterns
heading: How data moves, and where it stays
eyebrow: Appendix
pattern: federated-query
clicks: 4
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patterns" :query="'pattern=' + $frontmatter.pattern" :step="$clicks" height="390px" />

<!--
Only if asked where the data goes. Each click is one step; the tabs switch between the patterns. Watch the boundary around each data holder: in federated queries, analysis and learning, no patient record crosses it. In the TRE patterns, records cross only where the data holder's rules permit pooling. Which pattern applies depends on each data holder's governance.
-->

---
layout: default
class: evidence
heading: What travels out, and what comes back
eyebrow: Appendix
pattern: federated-query
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" :query="'pattern=' + ($frontmatter.pattern ?? 'federated-query')" height="390px" />

<!--
Only if asked what the analysis returns. Left, what goes to each data holder; right, what comes back, computed live on synthetic data. Open in hub for the full view, including the synthetic OMOP data each analysis runs on and the evidence questions it answers.
-->
