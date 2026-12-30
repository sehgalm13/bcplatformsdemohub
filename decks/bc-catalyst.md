---
theme: default
title: From harmonized data to the next research decision
generated_from: content/storylines/bc-catalyst.yaml
prospect: Example Oncology Biotech (fictional)
situation: Example Oncology Biotech is choosing which biomarker-defined group of advanced lung cancer patients to pursue next. Their translational team needs to know how often each biomarker is tested and found, their data scientists want to see how each criterion changes the patient population, and their evidence team must decide where a feasibility study should start.
priorities:
  - Which biomarker-defined group to pursue next
  - How each clinical, demographic and molecular criterion shapes the population
  - Where patient coverage supports a first feasibility study
nextStep:
  description: Scoped feasibility study with Example Oncology Biotech
  owners:
    - BC Platforms solutions lead (name TBD)
    - Example Oncology Biotech translational lead (name TBD)
  date: TBD - agree in the meeting
hubQuery: indication=nsclc&countries=ES%2CJP%2CDE%2CGB&stages=III%2CIV&biomarkers=egfr%3Atested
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
**Say:** We heard one decision: which biomarker-defined group to pursue next, and where to start.

**Show:**
- Read the situation, then the three priorities in order.

**Ask:** Is that still the decision in front of you?

**If asked:**
- *Is this a live demo of BC Catalyst?* No. It is an illustrative walkthrough on synthetic data that follows the capabilities BC Catalyst offers. A live product demonstration can be arranged separately.

**Next:** Here is the answer first: your question, asked in plain words.
-->

---
layout: default
class: catalyst
heading: Your question, answered in one step
eyebrow: The answer first
tool: catalyst-360
prompt: Stage III or IV non-small cell lung cancer with EGFR mutation detected in Japan, Germany, Spain and United Kingdom
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="catalyst" :query="'tool=' + ($frontmatter.tool ?? 'catalyst-360') + ($frontmatter.prompt ? '&prompt=' + encodeURIComponent($frontmatter.prompt) : '') + ($frontmatter.segment ? '&segment=' + $frontmatter.segment : '')" height="410px" />

<!--
**Say:** One question in plain words, read into criteria, answered from harmonized synthetic data.

**Show:**
- Point at each underlined phrase and what it was read as.
- The count, then the split by country.
- Say: every number is synthetic; the reading here is keyword matching, not AI.

**Ask:** Is this the question you would ask first?

**If asked:**
- *Does BC Catalyst use AI for this?* BC Platforms describes Catalyst 360 as exploring disease areas using conversational prompts. This walkthrough uses keyword matching. We will confirm how the product works in writing.
- *Are these real patient numbers?* No. They are synthetic, computed live for this demo.

**Next:** Your first priority: which biomarker-defined group to pursue.
-->

---
layout: default
class: catalyst
heading: Testing and results, biomarker by biomarker
eyebrow: For translational science
tool: biomarker
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="catalyst" :query="'tool=' + ($frontmatter.tool ?? 'catalyst-360') + ($frontmatter.prompt ? '&prompt=' + encodeURIComponent($frontmatter.prompt) : '') + ($frontmatter.segment ? '&segment=' + $frontmatter.segment : '')" height="410px" />

<!--
**Say:** For each biomarker: who is tested, and what is found among those tested, country by country.

**Show:**
- Read the testing rate first: a group you cannot find is hard to study.
- Then the result among those tested, and where it differs by country.
- In the hub, show first-line treatment by result.

**Ask:** Which of these would you shortlist?

**If asked:**
- *Can it show pathways and therapeutic opportunities?* BC Platforms describes Biomarker Intelligence as identifying relevant biomarkers, pathways, and therapeutic opportunities. This walkthrough shows the patient data only. We will confirm the rest in writing.

**Next:** Once the group is chosen, every criterion changes how many patients remain.
-->

---
layout: default
class: catalyst
heading: How each criterion shapes the population
eyebrow: For data science
tool: composer
segment: country
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="catalyst" :query="'tool=' + ($frontmatter.tool ?? 'catalyst-360') + ($frontmatter.prompt ? '&prompt=' + encodeURIComponent($frontmatter.prompt) : '') + ($frontmatter.segment ? '&segment=' + $frontmatter.segment : '')" height="410px" />

<!--
**Say:** Each criterion is one step. You see what each one costs in patients.

**Show:**
- Walk the funnel from indication to the last criterion.
- Then the split by country.
- In the hub: change the stage or the biomarker result and watch it re-run.

**Ask:** Which criterion would you relax first?

**If asked:**
- *Can we save and share a cohort?* In this walkthrough the cohort lives in the link and the summary can be copied. We will confirm product features in writing.

**Next:** The last question: where does coverage support a first feasibility study?
-->

---
layout: default
class: catalyst
heading: Where the patients are, by ICD-10 and country
eyebrow: For HEOR / RWE
tool: icd10
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="catalyst" :query="'tool=' + ($frontmatter.tool ?? 'catalyst-360') + ($frontmatter.prompt ? '&prompt=' + encodeURIComponent($frontmatter.prompt) : '') + ($frontmatter.segment ? '&segment=' + $frontmatter.segment : '')" height="410px" />

<!--
**Say:** Disease distribution by ICD-10 category and country, and how many synthetic sites hold ten or more patients.

**Show:**
- Read the C34 row across the four countries.
- In the hub: open the row to see the largest synthetic sites.

**Ask:** Which country would you start in?

**If asked:**
- *Is this the partner network?* No. Sites and counts are synthetic. Partner coverage for a real study comes from a scoped feasibility assessment.

**Next:** All of this rests on harmonized data. Here is how you can trust it.
-->

---
layout: default
class: unify
heading: Every count rests on harmonized, traceable data
eyebrow: Trust
stage: review
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
**Say:** The counts you just saw come from data that was harmonized first, with a trail for every value.

**Show:**
- Read one row's trail: from the source, mapped, reviewed.
- Say: BC Platforms describes BC Unify as preparing the data BC Catalyst explores.

**Ask:** Would your team need to see this trail before trusting a count?

**If asked:**
- *Do we need BC Unify to use BC Catalyst?* BC Platforms describes BC Unify as harmonizing and preparing the data BC Catalyst explores. We will confirm the set-up in writing.

**Next:** Before the next step, what this walkthrough does not show.
-->

---
layout: default
class: limits
heading: What this walkthrough cannot answer
eyebrow: Honest limits
limits:
  - title: Trial and competitor activity
    text: Trial Intelligence needs live trial registry data. It is not simulated here.
  - title: Pathways and scientific knowledge
    text: Only patient data is shown. Knowledge sources are not part of this demo.
  - title: Real patient numbers
    text: Every count is synthetic. Real coverage comes from a scoped feasibility study.
  - title: How the product reads prompts
    text: Keyword matching here, not the BC Catalyst interface. Ask us for a live product demonstration.
ask: Which of these do you need answered before you decide?
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid">
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong>{{ l.text }}</div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
**Say:** Four things this walkthrough does not answer.

**Show:**
- Read each card in one sentence.
- Offer a live product demonstration for trial intelligence and prompts.

**Ask:** Which of these needs a written answer?

**If asked:**
- *When can we see Trial Intelligence?* In a live product demonstration. We will arrange it.

**Next:** That is why we propose a scoped feasibility study next.
-->

---
layout: default
class: next-step
heading: "Proposed next step: a scoped feasibility study"
eyebrow: Proposed next step
steps:
  - title: Agree the cohort
    text: Fix the criteria and the biomarker-defined group from today.
  - title: Check coverage
    text: Run the question across partner data in the agreed countries.
  - title: Decide
    text: Review the counts together and decide where to start.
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
**Say:** We propose a scoped feasibility study on the cohort we composed today.

**Show:**
- Walk the three steps.
- Agree owners and a date.

**Ask:** Who owns the cohort definition on your side?

**If asked:**
- *What does it cost?* We will confirm the terms in writing.
-->

---
layout: default
class: capabilities
heading: BC Catalyst, as BC Platforms describes it
eyebrow: Appendix
source: bcplatforms.com/bc-catalyst
values:
  - title: Catalyst 360
    text: Explore disease areas using conversational prompts to surface scientific, clinical, and BC Platforms patient intelligence.
    status: "In this deck: illustrative (keyword matching)"
  - title: Biomarker Intelligence
    text: Identify relevant biomarkers, pathways, and therapeutic opportunities.
    status: "In this deck: patient data only"
  - title: Cohort Composer
    text: Define and segment patient populations using clinical, demographic, and molecular characteristics.
    status: "In this deck: live on synthetic data"
  - title: Trial Intelligence
    text: Examine global trial activity and benchmark sponsors, biomarkers, and competitive trends.
    status: "In this deck: not shown"
  - title: ICD-10 Explorer
    text: Query real-world disease distribution to identify clinical opportunities and inform site selection.
    status: "In this deck: live on synthetic data"
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid card-grid-3 capability-grid">
  <div v-for="v in $frontmatter.values" :key="v.title" class="feature-card">
    <strong>{{ v.title }}</strong>
    <p>“{{ v.text }}”</p>
    <span v-if="v.status" class="capability-status">{{ v.status }}</span>
  </div>
</div>

<p class="caption">Quoted from {{ $frontmatter.source }}. The status says what this deck shows on synthetic data.</p>

<!--
Only quote these as written. Anything beyond them gets "we will confirm in writing".
-->

---
layout: default
class: catalyst
heading: The same cohort, by first-line treatment
eyebrow: Appendix
tool: composer
segment: treatment
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="catalyst" :query="'tool=' + ($frontmatter.tool ?? 'catalyst-360') + ($frontmatter.prompt ? '&prompt=' + encodeURIComponent($frontmatter.prompt) : '') + ($frontmatter.segment ? '&segment=' + $frontmatter.segment : '')" height="410px" />

<!--
Only if asked how the cohort is treated today.
-->

---
layout: default
class: patterns
heading: From exploration to deeper evidence
eyebrow: Appendix
pattern: federated-analysis
clicks: 4
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patterns" :query="'pattern=' + $frontmatter.pattern + ($frontmatter.you ? '&you=1' : '')" :step="$clicks" height="390px" />

<!--
Only if asked how a feasibility study would run on partner data. The OMOP tag on each data holder is the harmonization step.
-->

---
layout: default
class: evidence
heading: What travels out, and what comes back
eyebrow: Appendix
pattern: federated-analysis
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" :query="'pattern=' + ($frontmatter.pattern ?? 'federated-query') + ($frontmatter.you ? '&you=1' : '') + ($frontmatter.chart_query ? '&' + $frontmatter.chart_query : '')" height="390px" />

<!--
Only if asked what an analysis returns. Computed live on synthetic data.
-->
