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
  description: Data partnership assessment with Example University Hospital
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
**Say:** We heard three conditions, and the DPO's comes first.

**Show:**
- Read the situation, then the three priorities in order.
- Name the research office's question out loud: what would the hospital gain?

**Ask:** Did we get the order right?

**If asked:**
- *Is this a sales pitch?* It is an invitation to assess a partnership. The hospital decides whether to join, and the terms come in writing.

**Next:** First, what a researcher's question looks like when it reaches partner sites.
-->

---
layout: default
class: patterns
heading: Only a count leaves your hospital
eyebrow: The answer first
pattern: federated-query
you: true
clicks: 4
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patterns" :query="'pattern=' + $frontmatter.pattern + ($frontmatter.you ? '&you=1' : '')" :step="$clicks" height="390px" />

<!--
**Say:** Let us start with the end result: what a research question looks like when it reaches your hospital.

**Show:**
- Click: the question goes out to every data holder, yours included.
- Click: your hospital counts its own patients, inside its own boundary.
- Click: only the count comes back. Counts from 1 to 9 leave as <10.
- Click: the portal adds up the counts. Point at the counter: no patient record has left a data holder.

**Ask:** Is this the kind of question your clinicians would want to answer?

**If asked:**
- *Are these real hospitals?* No. Every site and number here is synthetic.
- *Who sees our count?* We will confirm in writing who sees each count and how it is approved.

**Next:** Your DPO's next question: what else could cross that boundary?
-->

---
layout: default
class: evidence
heading: What crosses your hospital's boundary
eyebrow: Trust
pattern: federated-analysis
you: true
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" :query="'pattern=' + ($frontmatter.pattern ?? 'federated-query') + ($frontmatter.you ? '&you=1' : '') + ($frontmatter.chart_query ? '&' + $frontmatter.chart_query : '')" height="390px" />

<!--
**Say:** For an analysis, the code comes to your data. Only aggregate tables leave.

**Show:**
- Left: the cohort definition and the analysis code the hospital receives.
- Right: the tables your hospital would send back: patients by treatment, survival and data completeness.
- Point at the withheld cells: groups with fewer than ten patients are not released.

**Ask:** Which of these tables would your DPO want to review before release?

**If asked:**
- *Who decides what is released?* The hospital. We will confirm the approval steps in writing.
- *Could the code ask for patient rows?* In this pattern the code returns aggregate tables only. We will confirm the technical controls in writing.

**Next:** Some studies pool data. Your rules decide whether your hospital takes part that way.
-->

---
layout: default
class: patterns
heading: Your rules decide what leaves your hospital
eyebrow: For your DPO
pattern: federated-tre
you: true
clicks: 7
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patterns" :query="'pattern=' + $frontmatter.pattern + ($frontmatter.you ? '&you=1' : '')" :step="$clicks" height="390px" />

<!--
**Say:** In a federated TRE, each data holder sets its own rule: pool data, or keep data in place and run code.

**Show:**
- Step through the seven steps with your hospital set to pool data.
- Click the rule under Your hospital to switch it to code only, then press Next in the chart to replay.
- Point at the counter and the boundary: your hospital's records no longer leave; only aggregates do.

**Ask:** Which rule would your DPO choose by default?

**If asked:**
- *Can we change our rule later?* We will confirm in writing how a partner changes its rule.
- *Who can see pooled records?* Approved analysts, inside the TRE. We will confirm the approval model in writing.

**Next:** Now the research office's question: what research would the hospital take part in?
-->

---
layout: default
class: proof
heading: The research your data can take part in
eyebrow: For research leadership
chart_query: indication=t2d
values:
  - title: Feasibility and site selection
    text: Sponsors ask how many patients match a study, and where. Your hospital answers with a count.
  - title: Treatment patterns and outcomes
    text: Studies combine the aggregate tables each site returns to describe routine care and survival.
  - title: Prediction models
    text: Models train at each site, and only the model weights leave.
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
**Say:** These are the kinds of studies partner data supports. Each one uses a pattern you have just seen.

**Show:**
- Read the three study types; link each to the count, the aggregate tables or the model weights.
- Use the map: one feasibility question reaching synthetic sites in six countries.

**Ask:** Which of these fits your clinicians' research interests?

**If asked:**
- *How many studies would use our data?* We cannot promise a number. We cover that on the limits slide.
- *Would the hospital be paid?* The partner model is part of the written terms. We will confirm it in writing.

**Next:** Your IT team's question is next: what does this mean for your systems?
-->

---
layout: default
class: evidence
heading: Your data stays on your systems
eyebrow: For hospital IT
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" query="view=inside&pattern=federated-analysis" height="410px" />

<!--
**Say:** This is what your data looks like once harmonized to OMOP, and what runs on it.

**Show:**
- Left: the OMOP tables at a synthetic site, and one patient's record across them.
- Right: the analysis code that comes to the data. Only the released tables leave.

**Ask:** Which of your source systems hold these data today?

**If asked:**
- *How much IT time does this take?* We do not estimate effort before the assessment. It is the first thing the assessment answers.
- *Do you install anything in our network?* We will confirm the technical setup in writing as part of the assessment.

**Next:** Before the next step, here is what joining does not change.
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
**Say:** Here is what joining does not change, in plain words.

**Show:**
- Read each card in one sentence.
- Stop on study volume. Being clear here builds trust.

**Ask:** Which of these needs a written answer before you decide?

**If asked:**
- *Then why join?* That is what the assessment answers for this hospital, with the terms in writing.

**Next:** That is why we propose an assessment first.
-->

---
layout: default
class: next-step
heading: "Proposed next step: a data partnership assessment"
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
**Say:** We propose a data partnership assessment. The hospital decides at the end.

**Show:**
- Walk assess, pilot and decide.
- Agree owners on both sides, including the DPO.

**Ask:** Who should lead the assessment at the hospital?

**If asked:**
- *Can we stop after the assessment?* We will confirm each exit point in the written terms.
-->

---
layout: default
class: proof
heading: Audit logging and lineage in BC Mosaic
eyebrow: Appendix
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
Only if the DPO asks how use of the data is recorded. The entries are a synthetic mock-up.
-->

---
layout: default
class: proof
heading: From your source systems to federated access
eyebrow: Appendix
steps:
  - title: Assess
    text: Map your source systems and the data they hold.
  - title: Harmonize
    text: Your data is mapped to OMOP.
  - title: Connect
    text: Federated access only. Partners keep ownership; data is accessed, never physically shared.
  - title: Operate
    text: The support model and the ongoing effort for hospital IT.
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
Only if IT asks for the steps to join. No effort or timeline estimates until they are confirmed.
-->

---
layout: default
class: evidence
heading: What travels out, and what comes back
eyebrow: Appendix
pattern: federated-tre
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" :query="'pattern=' + ($frontmatter.pattern ?? 'federated-query') + ($frontmatter.you ? '&you=1' : '') + ($frontmatter.chart_query ? '&' + $frontmatter.chart_query : '')" height="390px" />

<!--
Only if asked what the analysis returns. Left, what goes to each data holder; right, what comes back, computed live on synthetic data. Open in hub for the full view, including the synthetic OMOP data each analysis runs on and the evidence questions it answers.
-->
