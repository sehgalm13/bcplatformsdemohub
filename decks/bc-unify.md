---
theme: default
title: From scattered hospital records to research-ready OMOP
generated_from: content/storylines/bc-unify.yaml
prospect: Example Biopharma (fictional)
situation: Example Biopharma's real-world data team receives lung cancer data from partner hospitals as EHR extracts, laboratory files and clinical notes, each in its own format. Stage and histology are often written only in the notes. Their data scientists prepare every dataset by hand before analysis can start, and their governance lead must show how each analysed value was derived.
priorities:
  - Stage and biomarker data that today sits only in clinical notes
  - Every source brought into one standard, OMOP
  - Data quality the team can see before analysis starts
  - A trail from every analysed value back to its source
nextStep:
  description: Scoped harmonization pilot with Example Biopharma
  owners:
    - BC Platforms solutions lead (name TBD)
    - Example Biopharma real-world data lead (name TBD)
  date: TBD - agree in the meeting
hubQuery: indication=nsclc&countries=FI%2CES%2CJP%2CDE&stages=III%2CIV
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
**Say:** We heard that the data you need most, stage and histology, is often only in the notes.

**Show:**
- Read the situation, then the four priorities in order.
- Pause on the last one: a trail for every analysed value.

**Ask:** Is the notes problem still the biggest cost for your team?

**If asked:**
- *Is this a live demo of BC Unify?* No. It is an illustrative walkthrough on synthetic data that follows the stages BC Unify covers. A live product demonstration can be arranged separately.

**Next:** Here is the end result first: one patient, five source systems, one OMOP record.
-->

---
layout: default
class: unify
heading: Five source systems in, one OMOP record out
eyebrow: The answer first
stage: ready
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
**Say:** This is the end result: one synthetic patient, harmonized to OMOP, from five source systems.

**Show:**
- Left: every OMOP row for this patient, with its concept id.
- Right: the same harmonization across the whole synthetic site.
- Say: every number here is synthetic and computed live.

**Ask:** If your partner data arrived like this, what would your team start on first?

**If asked:**
- *Are these real concept ids?* No. They come from the demo's synthetic vocabulary, not the standard OMOP vocabularies.
- *How long does it take to get here for one hospital?* That depends on the sources. We do not estimate before an assessment, and we will confirm in writing.

**Next:** Your first priority: the facts that exist only in clinical notes.
-->

---
layout: default
class: unify
heading: Stage and histology, recovered from the note
eyebrow: For data science
stage: extract
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
**Say:** Stage and histology are written only in this note. Extraction turns them into fields that point back to the words.

**Show:**
- Read the note; point at the two yellow highlights.
- Point at the blue highlight: the same EGFR result is in the lab system, so it is loaded once.
- Status column: what comes only from the note waits for a reviewer.

**Ask:** Which variables does your team extract by hand today?

**If asked:**
- *How does BC Unify extract information from text?* BC Platforms describes BC Unify as using proprietary AI models for extraction, with review workflows. The extraction on this slide is scripted for the demo. We will confirm the method in writing.
- *What accuracy does extraction reach?* We do not quote accuracy figures here. We will confirm in writing.

**Next:** Once the facts are structured, every local code has to mean the same thing everywhere.
-->

---
layout: default
class: unify
heading: Every local code and format, mapped to OMOP
eyebrow: For IT / procurement
stage: map
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
**Say:** Local codes, result texts, dates and sex codes all become one standard.

**Show:**
- Codes: ICD-10 and local lab and treatment codes to standard concepts.
- Values: result text and extracted values to standard concepts.
- Formats: three date formats and two sex codes to one form.

**Ask:** Which standards do your downstream studies need: OMOP, FHIR or SDTM?

**If asked:**
- *Which standards does BC Unify support?* BC Platforms names OMOP, FHIR and SDTM for BC Unify. This walkthrough shows OMOP only.
- *Where does it run, and what do we install?* We will confirm deployment and set-up in writing.

**Next:** Mapped data is only useful if you can see its quality before you analyse it.
-->

---
layout: default
class: unify
heading: Data quality you can see before analysis
eyebrow: For HEOR / RWE
stage: validate
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
**Say:** Quality checks run across every record at the site and flag what a person should look at.

**Show:**
- Left: the issues in this patient's records and what was done.
- Right: completeness by data type, then conformance, plausibility and duplicates.
- Point at the flagged gap. It is flagged, not hidden or filled in.

**Ask:** Which completeness level would your study protocol need for its key variables?

**If asked:**
- *Are these your real quality results?* No. They are computed live on synthetic data for this demo.

**Next:** Your governance lead's question is next: where did each value come from, and who approved it?
-->

---
layout: default
class: unify
heading: Every value traced to its source
eyebrow: Trust
stage: review
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
**Say:** Every OMOP row keeps its trail: source system, raw value, each change, and the approval.

**Show:**
- Read the trail for tumour stage: from the note, mapped, approved by the data steward.
- Read the trail for the EGFR result: from the lab system, linked, date standardised, mapped.
- Optional: open the hub page and approve a waiting row live.

**Ask:** Would this trail answer your auditor's questions?

**If asked:**
- *Is the data steward a person at BC Platforms?* In this walkthrough it is a role, not a named person. Who reviews in a project is agreed in the assessment.
- *Can we export the trail?* We will confirm in writing.

**Next:** Before the next step, what harmonization cannot do.
-->

---
layout: default
class: limits
heading: What harmonization cannot do
eyebrow: Honest limits
limits:
  - title: Data never recorded
    text: Harmonization maps what exists. A gap in the source stays a gap; it is flagged, not filled.
  - title: Review takes people
    text: Suggestions from free text and new local codes wait for a reviewer.
  - title: Effort depends on sources
    text: We do not estimate effort or timelines before an assessment.
  - title: This is a walkthrough
    text: Synthetic data and scripted steps, not the BC Unify interface. Ask us for a live product demonstration.
ask: Which of these matters most for your partner hospitals?
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid">
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong>{{ l.text }}</div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
**Say:** Four things harmonization does not change, in plain words.

**Show:**
- Read each card in one sentence.
- Stop on the last card: offer a live product demonstration.

**Ask:** Which of these needs a written answer before you decide?

**If asked:**
- *Can synthetic data fill the gaps?* BC Platforms describes a digital twin and synthetic data capability for BC Unify. Whether it fits your study is a question we will confirm in writing.

**Next:** That is why we propose a scoped pilot.
-->

---
layout: default
class: next-step
heading: "Proposed next step: a scoped harmonization pilot"
eyebrow: Proposed next step
steps:
  - title: Scope
    text: Agree one partner hospital, its source systems and the target standard.
  - title: Pilot
    text: Harmonize the agreed scope, with review and quality checks you can see.
  - title: Decide
    text: Review the result together and decide on the next sources.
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
**Say:** We propose a scoped pilot on one partner hospital's data.

**Show:**
- Walk scope, pilot and decide.
- Agree owners on both sides, including the governance lead.

**Ask:** Which partner hospital should go first?

**If asked:**
- *What does the pilot cost?* We will confirm the terms in writing.
-->

---
layout: default
class: unify
heading: Five source systems, as they arrive
eyebrow: Appendix
stage: ingest
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
Only if asked what the raw data looks like. Each system has its own ID, date format and codes.
-->

---
layout: default
class: unify
heading: Linking records to one person
eyebrow: Appendix
stage: link
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
Only if asked how records from different systems are joined. Identifiers are synthetic.
-->

---
layout: default
class: unify
heading: The full walkthrough, stage by stage
eyebrow: Appendix
stage: ingest
clicks: 6
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ingest')" :step="$clicks" height="410px" />

<!--
One click per stage, from ingest to research-ready. Use it for a technical audience.
-->

---
layout: default
class: unify
heading: Real raw files, line by line
eyebrow: Appendix
stage: ingest
patient: type-2-diabetes
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
Only for a technical audience. These are the files the generator Synthea wrote for a synthetic patient. The patients were first converted with an open-source tool, not with BC Unify.
-->

---
layout: default
class: unify
heading: What each raw record became
eyebrow: Appendix
stage: map
patient: type-2-diabetes
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
Press play on the slide. Green keeps its code, blue gets the current one, orange found no match and waits for a person. Say again that this is an illustration on synthetic data.
-->

---
layout: default
class: unify
heading: Every record accounted for
eyebrow: Appendix
stage: validate
patient: type-2-diabetes
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
The question to ask of any conversion is what did not make it. Point at the zero first, then at what was kept aside.
-->

---
layout: default
class: unify
heading: The data itself is checked too
eyebrow: Appendix
stage: validate
part: quality
patient: type-2-diabetes
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
No hospital's data is perfect. The checks flag values that can hardly be true, facts that disagree and lines written twice. A flag is a question for a person, not a verdict. These patients are synthetic, and the checks run in this hub, not in BC Unify.
-->

---
layout: default
class: unify
heading: The same questions, before and after review
eyebrow: Appendix
stage: ready
patient: type-2-diabetes
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="unify" :query="'stage=' + ($frontmatter.stage ?? 'ready') + ($frontmatter.patient ? '&patient=' + $frontmatter.patient : '') + ($frontmatter.part ? '&part=' + $frontmatter.part : '')" height="410px" />

<!--
A wrong zero looks just like a real one. The first answer was right from the start; the others needed a person to decide.
-->

---
layout: default
class: capabilities
heading: BC Unify, as BC Platforms describes it
eyebrow: Appendix
source: bcplatforms.com/bc-unify
values:
  - title: Manages the full data lifecycle
    text: Automates the ingestion, harmonization, and transformation of structured and unstructured data from clinical and non-clinical sources to reduce silos and manual effort – efficient integration at scale.
  - title: Harmonizes diverse data
    text: Applies recognized standards such as OMOP, FHIR and SDTM to align datasets across systems, ensuring consistency, interoperability, and compliance for collaborative research and advanced analytics.
  - title: Validates data dynamically
    text: Automates quality checks to detect gaps, correct inconsistencies, and flag issues for review throughout the data lifecycle.
  - title: Structures, links, and harmonizes complex data
    text: Extracts and organizes unstructured text, links diverse data sources, and creates standardized knowledge models that support comparison, discovery, analytics, and reuse.
  - title: Enriched for deeper insight
    text: Combines curated datasets with trusted public knowledge sources via AI-generated models that add clinical context, improve interpretability, and enhance research analytics.
  - title: Streamlines workflows
    text: Built-in traceability makes it clear how data was prepared, standardized, and approved.
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid card-grid-3 capability-grid">
  <div v-for="v in $frontmatter.values" :key="v.title" class="feature-card">
    <strong>{{ v.title }}</strong>
    <p>“{{ v.text }}”</p>
  </div>
</div>

<p class="caption">Quoted from {{ $frontmatter.source }}. Shown as the product is described; this deck does not demonstrate each capability.</p>

<!--
Only quote these as written. Anything beyond them gets "we will confirm in writing".
-->

---
layout: default
class: patterns
heading: Where harmonized data is used
eyebrow: Appendix
pattern: federated-query
clicks: 4
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patterns" :query="'pattern=' + $frontmatter.pattern + ($frontmatter.you ? '&you=1' : '')" :step="$clicks" height="390px" />

<!--
Only if asked how harmonized data is used across sites. The OMOP tag on each data holder is the harmonization step.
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
Only if asked what an analysis on harmonized data returns. Computed live on synthetic data.
-->
