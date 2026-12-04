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
class: payoff
heading: How a research question reaches sites
eyebrow: The answer first
caption: An example question about adults with type 2 diabetes.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="payoff" :query="$frontmatter.chart_query" height="345px" />

<p class="caption">Sites and countries are synthetic, not the partner network. {{ $frontmatter.caption }}</p>

<!--
**Say:** This is what happens when a researcher asks a feasibility question across sites.

**Show:**
- Point at the label: illustrative, synthetic data. These are not real hospitals.
- Explain that each circle is a site that received the same question.
- Point at a hollow circle: small counts are hidden to reduce the risk of re-identification.

**Ask:** Would your clinicians want to see questions like this?

**If asked:**
- *Are these real hospitals?* No. Sites and countries here are synthetic.
- *Would researchers see our patient records?* No. Partners keep ownership; data is accessed, never physically shared.

**Next:** That leads to your DPO's first question: where does the data go?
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
**Say:** This is the core of the model, and the DPO's slide.

**Show:**
- Follow the arrows: the query travels to the hospital, results return.
- Read the statement at the bottom. It is our approved wording.

**Ask:** What would your DPO need in writing about this model?

**If asked:**
- *Who approves which queries run on our data?* We will confirm the approval model for partners in writing.
- *Which legal basis applies?* We will confirm who holds the legal basis in writing. It is also on the limits slide.

**Next:** Next, how the DPO can see what ran on the hospital's data.
-->

---
layout: default
class: proof
heading: Audit logging and lineage in BC Mosaic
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
**Say:** Here is what audit logging and lineage look like in BC Mosaic.

**Show:**
- Read one row across: who, what action, on which data, the outcome.
- Point at the label: an illustrative mock-up with synthetic entries.

**Ask:** Who at the hospital would review this trail?

**If asked:**
- *Can the hospital see this audit trail?* We will confirm what partners can see, and how, in writing.

**Next:** Now the research office's question: what would the hospital gain?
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
    <div class="feature-card" v-for="v in $frontmatter.values" :key="v.title"><strong>{{ v.title }}</strong><ClaimText :text="v.text" /></div>
  </div>
  <HubChart chart="map" :query="$frontmatter.chart_query" height="330px" title="How one feasibility question reaches sites (synthetic example)" />
</div>

<!--
**Say:** These are the three areas the research office asked about. Our written terms will cover each one.

**Show:**
- Point at the pending tags: say plainly that these terms come in writing.
- Use the map to show how one question reaches sites (synthetic example).

**Ask:** Which of these three matters most to the research office?

**If asked:**
- *How many studies would use our data?* We cannot promise a number. We cover that on the limits slide.
- *Would the hospital be paid?* The partner model is part of the written terms. We will not quote it before it is approved.

**Next:** Your IT team's question is next: what does joining involve?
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
    <span><ClaimText :text="s.text" /></span>
  </div>
</div>

<div class="chips-row">
  <span class="cap-chip">Harmonization to OMOP and other standards</span>
  <span class="cap-chip">Federated access to partner data</span>
</div>

<!--
**Say:** Joining has four steps. Two of them we will confirm in writing.

**Show:**
- Walk assess, harmonize, connect and operate.
- Point at the pending tags on harmonize and operate.

**Ask:** Which source systems would we start with?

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
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong><ClaimText :text="l.text" /></div>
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
  <div class="step" v-for="s in $frontmatter.steps" :key="s.title"><span class="step-n">{{ s.title }}</span><ClaimText :text="s.text" /></div>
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
class: patterns
heading: How data moves, and where it stays
eyebrow: Appendix
pattern: federated-tre
clicks: 6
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
pattern: federated-tre
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" :query="'pattern=' + ($frontmatter.pattern ?? 'federated-query')" height="390px" />

<!--
Only if asked what the analysis returns. Left, what goes to each data holder; right, what comes back, computed live on synthetic data. Open in hub for the full view, including the synthetic OMOP data each analysis runs on and the evidence questions it answers.
-->
