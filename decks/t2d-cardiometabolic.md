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
**Say:** We heard one concern above all: lab values that are missing when you need them.

**Show:**
- Read the situation, then the three priorities in order.
- Pause on lab completeness. It is the thread through this meeting.

**Ask:** Is lab completeness still the deciding factor for you?

**If asked:**
- *Which labs do you cover?* The demo shows HbA1c and a general lab results flag. Which lab values each site holds is part of the assessment.

**Next:** Here is the answer first, with the lab requirement already applied.
-->

---
layout: default
class: payoff
heading: Lab-ready patients, by site
eyebrow: The answer first
caption: Prompt-based cohort building
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="payoff" :query="$frontmatter.chart_query" height="345px" />

<p class="caption">Sites and countries are synthetic, not the partner network. {{ $frontmatter.caption }}</p>

<!--
**Say:** This number already includes your lab requirement. It is what is left after it.

**Show:**
- Point at the label: illustrative, synthetic data.
- Read the headline number, then the three country totals.
- Point at a hollow circle: a site whose small count is hidden to protect privacy.

**Ask:** Is this the kind of size you need, after the lab criterion?

**If asked:**
- *Are these real numbers?* No. They come from a synthetic extract. The assessment gives real counts.
- *Are these real partner sites?* No. Sites and countries here are synthetic.

**Next:** Your first priority was whether the labs are really there. Let us look.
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
  - "measurement: HbA1c, value Above target"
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
**Say:** This is one synthetic record before and after harmonization, and then the question you came with.

**Show:**
- Read the source lines, then the OMOP lines.
- Move to the completeness view and point at the Labs column first.
- Compare it with the Meds column: completeness differs by data type, not only by site.

**Ask:** Which of these columns would you need at close to complete?

**If asked:**
- *Can we see completeness by site instead of country?* Yes. Click Open in simulator; the completeness chart there is by site.
- *How good is the mapping?* Mapping quality is part of the assessment read-out. We do not quote accuracy figures without a source.
- *Can our analysts use their own tools?* We will confirm the analysis options for your team in writing.

**Next:** Lab completeness has a cost in cohort size. Here is how much.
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
**Say:** Here is the same question in plain language, and each step that narrows it.

**Show:**
- Read the prompt aloud.
- Walk the funnel: age, HbA1c testing, HbA1c above target, lab results.
- Stop on the last step. That is the cost of the lab requirement.

**Ask:** Is that cost acceptable, or should we relax a criterion?

**If asked:**
- *What if we widen the age range?* Click Open in simulator and change the age range live.
- *How is above target defined?* In the demo data it is a single flag. A real study agrees the threshold with you during scoping.

**Next:** Now medical affairs' question: how newer agents are used.
-->

---
layout: default
class: proof
heading: How newer agents are used, country by country
eyebrow: For medical affairs
caption: Same cohort. Shares are configured in the synthetic data, not observed.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="treatments" :query="$frontmatter.chart_query" height="330px" title="First-line treatment, share of patients by country" />

<p class="caption">{{ $frontmatter.caption }} Standard-of-care insights</p>

<!--
**Say:** This is first-line treatment for the same cohort, by country.

**Show:**
- Point at the caption: the shares are configured, not observed.
- Compare SGLT2 inhibitors and GLP-1 receptor agonists across the countries.
- Hover over a segment to read the exact share.

**Ask:** What would you expect a real study to show for these agents?

**If asked:**
- *Can we see switching or add-on therapy?* Not in this demo data, which has one first-line record per patient. Whether partner data supports treatment sequences is checked during scoping, and we confirm it in writing.

**Next:** Before the next step, a word on where the data sits.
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
**Say:** Everything you have seen runs on one principle.

**Show:**
- Follow the arrows: the query travels, results return.
- Read the statement at the bottom. It is our approved wording.

**Ask:** Who on your side needs to review this model?

**If asked:**
- *Does patient-level data leave the partner?* Partners keep ownership; data is accessed, never physically shared.

**Next:** Here is what this data cannot answer.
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
**Say:** Here is where this data stops.

**Show:**
- Start with labs outside the source systems. It is their main concern.
- Then adherence, which matters for any agent comparison.

**Ask:** Which gaps would change your study design?

**If asked:**
- *Can you link to primary care labs?* Which sources each partner holds is part of the assessment. We do not promise linkage in advance.

**Next:** That is why we propose an assessment first.
-->

---
layout: default
class: next-step
heading: "Proposed next step: a lab-completeness assessment"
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
**Say:** We propose a lab-completeness assessment before any study commitment.

**Show:**
- Walk scope, assess and decide.
- Agree owners and a date in the room.

**Ask:** Who owns the lab variable list on your side?

**If asked:**
- *What does it cost?* We will send a proposal after this meeting. Pricing is not part of this deck.
-->

---
layout: default
class: patterns
heading: How data moves, and where it stays
eyebrow: Appendix
pattern: federated-tre
clicks: 7
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patterns" :query="'pattern=' + $frontmatter.pattern + ($frontmatter.you ? '&you=1' : '')" :step="$clicks" height="390px" />

<!--
Only if asked where the data goes. Each click is one step; the tabs switch between the patterns. Watch the boundary around each data holder: in federated queries, analysis and learning, no patient record crosses it. In the TRE patterns, records cross only where the data holder's rules permit pooling. Which pattern applies depends on each data holder's governance.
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
