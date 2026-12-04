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
**Say:** Before we start, let us check what we heard about your launch.

**Show:**
- Read the situation, then the four priorities in order.
- Confirm the launch countries by name.

**Ask:** Is treatment patterns still the first question, ahead of patient numbers?

**If asked:**
- *Can you include another country?* If it is in the demo data, yes, live in the simulator. Otherwise we include it in scoping.

**Next:** Here is the patient picture for your launch countries first.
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

<HubChart chart="payoff" :query="$frontmatter.chart_query" height="345px" />

<p class="caption">Sites and countries are synthetic, not the partner network. {{ $frontmatter.caption }}</p>

<!--
**Say:** This is the shape of the answer for your launch countries, on synthetic data.

**Show:**
- Point at the label: illustrative, synthetic data.
- Read the headline number, then the country totals.
- Point at a hollow circle: a site whose small count is hidden to protect privacy.

**Ask:** Does this country spread match where you expect most of your patients?

**If asked:**
- *Are these real numbers?* No. They come from a synthetic extract. A landscape study gives real counts from partner sites that hold relevant data.
- *Are these your partner sites?* No. Sites and countries here are synthetic.

**Next:** Now your first priority: how these patients are treated first line.
-->

---
layout: default
class: proof
heading: First-line treatment, country by country
eyebrow: For medical affairs
caption: HER2-positive metastatic patients. Shares are configured in the synthetic data, not observed.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="treatments" :query="$frontmatter.chart_query" height="330px" title="First-line treatment, share of patients by country" />

<p class="caption">{{ $frontmatter.caption }} Standard-of-care insights</p>

<!--
**Say:** This is the first-line view medical affairs asked for, side by side by country.

**Show:**
- Point at the label and the caption: these shares are configured, not observed.
- Compare the anti-HER2 share across the four countries.
- Hover over a segment to read its exact share.

**Ask:** What would you expect a real study to show for your launch countries?

**If asked:**
- *Can we see second-line treatment?* Not in this demo data. Whether partner data supports lines of therapy is checked during scoping, and we confirm it in writing.
- *Why does one country differ?* In this demo, because the synthetic data was set up that way. A real study would show whether that holds.
- *Can we split by hormone receptor status?* Yes. Click Open in simulator and set the hormone receptor filter.

**Next:** Patterns need a defensible denominator. Here is how the count is built.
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
**Say:** Here is the question in plain language, and each step that narrows it.

**Show:**
- Read the prompt aloud.
- Walk the funnel: stage, HER2 testing, HER2 result.
- Stop on the testing step. Untested patients cannot be classified as HER2-positive.

**Ask:** Is metastatic at diagnosis the right definition, or do you need recurrent disease too?

**If asked:**
- *Can we include recurrent metastatic disease?* Not in this demo data. It is a definition we would agree during scoping.
- *How is HER2 status recorded?* In this demo data, as a measurement with a detected or not detected value. A real study confirms how each site records it.

**Next:** With the cohort defined, the next question is outcomes by HER2 status.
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
**Say:** Same metastatic cohort, tested for HER2, split by the result.

**Show:**
- Point at the label: illustrative, synthetic data.
- Compare the two curves and the medians in the legend.
- Hover over a curve to read survival at a given month.

**Ask:** Which subgroup would you want to examine next?

**If asked:**
- *Is the difference a treatment effect?* No. It compares groups. A treatment effect needs a pre-specified study design.
- *Can we compare by first-line treatment instead?* Yes. Click Open in simulator and choose first-line treatment under Compare by.

**Next:** Before procurement, a word on where the data sits.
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
**Say:** One principle sits under everything you have seen.

**Show:**
- Follow the arrows: the query travels, results return.
- Read the statement at the bottom. It is our approved wording.

**Ask:** Will your legal team want to review this model?

**If asked:**
- *Does patient-level data leave the partner?* Partners keep ownership; data is accessed, never physically shared.

**Next:** Finally, how you would buy it and run it.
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
  <div class="step" v-for="s in $frontmatter.steps" :key="s.title"><span class="step-n">{{ s.title }}</span><ClaimText :text="s.text" /></div>
</div>

<!--
**Say:** Three facts for procurement and IT.

**Show:**
- Read the top row: buy, work, trace.
- Then the bottom row: procure, review, use.

**Ask:** Do you buy through AWS, and who runs your security review?

**If asked:**
- *Can we buy through another cloud marketplace?* Our approved claim covers AWS Marketplace. We will confirm other routes in writing.
- *Do you have security certifications?* We will answer that in writing as part of your security review. It is not part of today's approved material.

**Next:** Before the next step, here is what this data cannot answer.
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
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong><ClaimText :text="l.text" /></div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
**Say:** Here is where this data stops, for launch questions like yours.

**Show:**
- Read each card in one sentence.
- Spend the most time on HER2 testing. It decides whether the data is fit for purpose.

**Ask:** Which of these would change how you use the results?

**If asked:**
- *Can you fill testing gaps?* No. Untested patients stay unclassified. The study reports how many there are, site by site.

**Next:** That shapes the next step we propose.
-->

---
layout: default
class: next-step
heading: "Proposed next step: a standard-of-care landscape study"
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
  <div class="step" v-for="s in $frontmatter.steps" :key="s.title"><span class="step-n">{{ s.title }}</span><ClaimText :text="s.text" /></div>
</div>

<div class="owners">
  <div><span class="muted">Owners</span><span class="owner-list"><span v-for="o in $slidev.configs.nextStep.owners" :key="o" class="owner">{{ o }}</span></span></div>
  <div><span class="muted">Target date</span><span class="owner">{{ $slidev.configs.nextStep.date }}</span></div>
</div>

<!--
**Say:** We propose a standard-of-care landscape study for your launch countries.

**Show:**
- Walk scope, run and read out.
- Agree owners and a date in the room, and note them on the account page afterwards.

**Ask:** Who leads this on your side, and when should we meet next?

**If asked:**
- *What does it cost?* We will send a proposal after this meeting. Pricing is not part of this deck.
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
pattern: federated-analysis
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
pattern: federated-analysis
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" :query="'pattern=' + ($frontmatter.pattern ?? 'federated-query')" height="390px" />

<!--
Only if asked what the analysis returns. Left, what goes to each data holder; right, what comes back, computed live on synthetic data. Open in hub for the full view, including the synthetic OMOP data each analysis runs on and the evidence questions it answers.
-->
