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
**Say:** We heard that nothing moves without legal's approval of the environment.

**Show:**
- Read the situation, then the four priorities in order.
- Pause on the governed environment and the audit trail.

**Ask:** Did legal give you their requirements in writing?

**If asked:**
- *Can legal join a follow-up session?* Yes. We can arrange a session focused on governance.

**Next:** Here is the answer first, then how it was produced and governed.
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

<HubChart chart="payoff" :query="$frontmatter.chart_query" height="345px" />

<p class="caption">Sites and countries are synthetic, not the partner network. {{ $frontmatter.caption }}</p>

<!--
**Say:** This is the shape of the answer for your four countries, on synthetic data.

**Show:**
- Point at the label: illustrative, synthetic data.
- Read the headline number, then the country totals.
- Point at a hollow circle: a site whose small count is hidden to protect privacy.

**Ask:** Does this spread match where you expect your patients?

**If asked:**
- *Are these real numbers?* No. They come from a synthetic extract. A scoped study gives real counts.
- *Are these real partner sites?* No. Sites and countries here are synthetic.

**Next:** Legal will ask who produced this number, and how. Here is the trail.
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
**Say:** Here is the trail behind the number you just saw.

**Show:**
- Read one row across: who, what action, on which data, the outcome.
- Point at the label: an illustrative mock-up with synthetic entries.
- Point at the three capability tags under the table.

**Ask:** What would legal need to see before approving an analysis?

**If asked:**
- *Who can see the audit trail?* We will confirm the roles and access for your team in writing.
- *Can we export the audit log?* We will confirm export options in writing. It is not part of today's approved material.
- *Is this the real product screen?* No. It is an illustrative mock-up. We can arrange a walkthrough of the environment.

**Next:** With governance covered, here is the treatment landscape medical affairs asked for.
-->

---
layout: default
class: proof
heading: Biologics and JAK inhibitors, country by country
eyebrow: For medical affairs
caption: Seropositive patients. Shares are configured in the synthetic data, not observed.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="treatments" :query="$frontmatter.chart_query" height="330px" title="First-line treatment, share of patients by country" />

<p class="caption">{{ $frontmatter.caption }} Standard-of-care insights</p>

<!--
**Say:** This is first-line treatment for seropositive patients, by country.

**Show:**
- Point at the caption: the shares are configured, not observed.
- Compare the biologic share between Finland and Estonia.
- Hover over a segment to read the exact share.

**Ask:** What would you expect a real study to show for biologics and JAK inhibitors?

**If asked:**
- *Can we see switching between agents?* Not in this demo data, which has one first-line record per patient. Whether partner data supports treatment sequences is checked during scoping, and we confirm it in writing.
- *Can we see seronegative patients too?* Yes. Click Open in simulator and set anti-CCP antibodies to negative.

**Next:** The HEOR team needs to know how far this cohort narrows. Here is the funnel.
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
**Say:** Here is the question in plain language, and each step that narrows it.

**Show:**
- Read the prompt aloud.
- Walk the funnel: testing first, then the result.
- Stop on the testing step. Untested patients drop out of a seropositive cohort.

**Ask:** Is anti-CCP the right marker, or do you also need rheumatoid factor?

**If asked:**
- *Can we add rheumatoid factor?* Not in this demo data. Whether partner data holds other markers is checked during scoping, and we confirm it in writing.
- *What about disease activity scores?* They are often not recorded in routine data. We cover that on the limits slide.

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
**Say:** The governed environment sits on one principle about data.

**Show:**
- Follow the arrows: the query travels, results return.
- Read the statement at the bottom. It is our approved wording.

**Ask:** Does this answer legal's first question?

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
- *Do you have security certifications?* We will answer that in writing as part of your security review.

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
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong><ClaimText :text="l.text" /></div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
**Say:** Here is where this data stops.

**Show:**
- Start with disease activity. It is the usual surprise.
- Then switching reasons, which matter for any biologic comparison.

**Ask:** Which of these would block your study?

**If asked:**
- *Could a partner site record activity scores?* Some may. Which sites do is part of the scoped study.

**Next:** That shapes the next step we propose.
-->

---
layout: default
class: next-step
heading: "Proposed next step: a scoped treatment-landscape study"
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
  <div class="step" v-for="s in $frontmatter.steps" :key="s.title"><span class="step-n">{{ s.title }}</span><ClaimText :text="s.text" /></div>
</div>

<div class="owners">
  <div><span class="muted">Owners</span><span class="owner-list"><span v-for="o in $slidev.configs.nextStep.owners" :key="o" class="owner">{{ o }}</span></span></div>
  <div><span class="muted">Target date</span><span class="owner">{{ $slidev.configs.nextStep.date }}</span></div>
</div>

<!--
**Say:** We propose the treatment-landscape study and the governance setup together.

**Show:**
- Walk scope, run and read out.
- Agree owners on both sides, including someone from legal.

**Ask:** Who from legal should join the scoping session?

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
pattern: central-tre
clicks: 3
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
pattern: central-tre
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" :query="'pattern=' + ($frontmatter.pattern ?? 'federated-query')" height="390px" />

<!--
Only if asked what the analysis returns. Left, what goes to each data holder; right, what comes back, computed live on synthetic data. Open in hub for the full view, including the synthetic OMOP data each analysis runs on and the evidence questions it answers.
-->
