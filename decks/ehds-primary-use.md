---
theme: default
title: Meeting the primary-use dates with the systems you already have
generated_from: content/storylines/ehds-primary-use.yaml
prospect: Example City Hospital (fictional)
situation: Example City Hospital runs an electronic health record, laboratory, imaging, pharmacy and departmental systems. The Article 105 dates start in 2029 with patient summaries and prescriptions. IT does not know where each category stands, clinicians distrust summaries built from free text, and the data protection officer asks what patients will see.
priorities:
  - Know what it takes to meet the 2029 and 2031 dates across our systems
  - A patient summary that clinicians can trust
  - Patients see their data, and we know exactly what is shared
  - Keep our electronic health record; no replacement
nextStep:
  description: A primary-use integration roadmap with your team
  owners:
    - BC Platforms integration lead (name TBD)
    - Example City Hospital IT lead (name TBD)
  date: TBD - agree in the meeting
hubQuery: ""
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
**Say:** We heard three questions: where does each category stand across your systems, can clinicians trust a patient summary, and what will patients see. And you want to keep your EHR.

**Show:**
- Read the situation in two sentences.
- Read the priorities in order; say the slides follow that order.
- Say plainly: primary use is a planned offering. Today we show how we would approach it.

**Ask:** Is that still the order that matters to you?

**If asked:**
- *Is this available today?* No. Primary use is on our roadmap. What we show today is the approach, on a fictional hospital and synthetic data. The EHDS Readiness Assessment is available today.

**Next:** Here is the end result first: one patient summary, built from a hospital's own systems.
-->

---
layout: default
class: ehds
heading: One patient summary from the hospital's own systems
eyebrow: The answer first
stage: deliver
indication: nsclc
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patient-summary" :query="'stage=' + ($frontmatter.stage ?? 'deliver') + ($frontmatter.indication ? '&indication=' + $frontmatter.indication : '')" height="410px" />

<!--
**Say:** This is the end result: one synthetic patient's summary, in the sections Annex I lists, built from seven systems the hospital already has.

**Show:**
- Point at the sections: personal details to plan of care, in Annex I order.
- Point at the hand-over steps: they are simulated.
- Say: synthetic data, illustrative, not the official exchange format.

**Ask:** Which of these sections would be hardest to fill at your hospital today?

**If asked:**
- *Is this the European EHR exchange format?* No. Its technical specifications are set by implementing acts (Article 15(1)). This shows the sections only, on synthetic data.
- *Is this a BC Platforms product screen?* No. It is an illustrative walkthrough. Primary use is on our roadmap.

**Next:** For IT, the question is where each category stands across your systems.
-->

---
layout: default
class: ehds
heading: Where each priority category stands, system by system
eyebrow: For hospital IT
view: coverage
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="primary-use" :query="'view=' + ($frontmatter.view ?? 'coverage')" height="410px" />

<!--
**Say:** We start every roadmap with an inventory: each system, each priority category, and where it stands.

**Show:**
- Rows: the six categories and their dates from Article 105.
- Columns: the hospital's systems. Darker is closer to connected for exchange.
- Point at imaging: the scanned archive holds it back, so the category is at 0.
- Point at the '?' on patient summaries: the oncology system is not assessed yet, on purpose. The roadmap turns that into the first work package instead of guessing.
- Open in hub: the roadmap behind it, by date and owner.

**Ask:** Which of your systems would hold you back in the same way?

**If asked:**
- *How long would it take to close these gaps?* We do not estimate before the roadmap is built with your team. We will confirm in writing.
- *Which suppliers do you integrate with?* We will confirm in writing.
- *Do you certify EHR systems?* No. BC Platforms does not certify EHR systems; the rules for EHR systems are in Chapter III of the Regulation. The roadmap helps you hold suppliers to the dates.

**Next:** For clinicians, the question is whether the summary can be trusted.
-->

---
layout: default
class: ehds
heading: Every item in its section, duplicates kept once
eyebrow: For clinical informatics
stage: assemble
indication: nsclc
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patient-summary" :query="'stage=' + ($frontmatter.stage ?? 'deliver') + ($frontmatter.indication ? '&indication=' + $frontmatter.indication : '')" height="410px" />

<!--
**Say:** Every piece of the record lands in one section. Nothing is guessed: a section the hospital does not hold is flagged, not filled.

**Show:**
- Medicines: the same medicine in the EHR and the pharmacy system, kept once.
- Problems: current, with the date of diagnosis.
- Patient-provided data: not held at this hospital, so it is flagged.

**Ask:** Which sections would your clinicians check first?

**If asked:**
- *Who decides what is current?* In this walkthrough simple rules mark items current or past. In a project the rules are agreed with your clinicians.
- *Does this add documentation work for clinicians?* The aim is to use what is already recorded. What a project would involve is agreed in the roadmap; we will confirm in writing.

**Next:** Your data protection officer asked what the hospital's systems will need to support for patients.
-->

---
layout: default
class: ehds
heading: Restrictions, access logs and rectification, capability by capability
eyebrow: For your DPO
view: capabilities
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="primary-use" :query="'view=' + ($frontmatter.view ?? 'coverage')" height="410px" />

<!--
**Say:** Beyond the data itself, the hospital's systems take part in patients' rights: restrictions, information on access, rectification. Here is where the example hospital stands on each.

**Show:**
- Point at the Patients group: restrictions and information on access are open.
- Open in hub: each capability opens the cited text, for example Article 8 and Article 9(2).
- Say: every No or Partly is a work package on the roadmap, with an owner.

**Ask:** Which of these has your data protection officer already looked at?

**If asked:**
- *Does BC Platforms run the patients' access service?* Not in this offering. Access services are national, regional or local services (Article 4(1)); the roadmap covers what the hospital's systems would feed into them.
- *Is a restriction visible to our clinicians?* Open the citation for Article 8 and Article 11(5): the hub quotes the text, it does not interpret it. How your systems would handle it is part of the roadmap.
- *Who decides the rules for restrictions in our country?* We will confirm in writing for your country.

**Next:** Before anything is shared, it is checked and confirmed.
-->

---
layout: default
class: ehds
heading: Checked, and confirmed by a clinician before it is shared
eyebrow: Trust
stage: check
indication: nsclc
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patient-summary" :query="'stage=' + ($frontmatter.stage ?? 'deliver') + ($frontmatter.indication ? '&indication=' + $frontmatter.indication : '')" height="410px" />

<!--
**Say:** Every summary is checked, and anything taken from free text waits for a clinician before it is shared.

**Show:**
- The 18 sections: filled, nothing recorded, not held, not applicable.
- The checks: codes, ICD-10 on every problem, dates, duplicates.
- The review list: items from the clinical note wait for confirmation.
- Open in hub: the trail from any item back to its source.

**Ask:** Who in your hospital would confirm these items?

**If asked:**
- *Can you show where a value came from?* Yes, in the walkthrough every item keeps a trail back to its source record. For a project we will confirm the details in writing.

**Next:** Before the next step, what this does not show.
-->

---
layout: default
class: limits
heading: What this does not show
eyebrow: Honest limits
limits:
  - title: A planned offering
    text: Primary use is on the BC Platforms roadmap. Nothing shown here is available today.
  - title: Not the official format
    text: The European EHR exchange format is set by implementing acts (Article 15(1)). This shows the Annex I sections on synthetic data.
  - title: Not your systems
    text: The hospital is fictional and the patient is synthetic. Your systems and suppliers are assessed in the roadmap.
  - title: No estimates yet
    text: Effort, timelines and costs are agreed per client after the roadmap. We do not certify EHR systems.
ask: Which of these needs a written answer before you decide?
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid">
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong>{{ l.text }}</div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
**Say:** Four things this does not show, in plain words.

**Show:**
- Read each card in one sentence.
- Stop on the first card: this is a planned offering.

**Ask:** Which of these needs a written answer before you decide?

**If asked:**
- *When will Primary use be available?* We will confirm in writing.

**Next:** That is why we propose to start with your roadmap.
-->

---
layout: default
class: next-step
heading: "Proposed next step: a primary-use integration roadmap with your team"
eyebrow: Proposed next step
steps:
  - title: Inventory
    text: List your systems and where each priority category stands, with your IT and clinical leads.
  - title: Roadmap
    text: "Work packages to the 2029 and 2031 dates, with owners: your team, your suppliers, BC Platforms as integrator."
  - title: Decide
    text: Agree the first package together, starting with the 2029 categories.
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
**Say:** We propose to build your integration roadmap with your team, starting with the 2029 categories.

**Show:**
- Walk inventory, roadmap and decide.
- Agree owners on both sides: IT lead, clinical lead, data protection officer.

**Ask:** Who should lead the inventory on your side?

**If asked:**
- *What does it cost?* We will confirm the terms in writing.
- *Should we do the readiness assessment first?* If you have not assessed your wider EHDS readiness, the five-week EHDS Readiness Assessment is available today and covers primary use as one of its domains.
-->

---
layout: default
class: ehds
heading: The work to the Article 105 dates, by owner
eyebrow: Appendix
view: roadmap
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="primary-use" :query="'view=' + ($frontmatter.view ?? 'coverage')" height="410px" />

<!--
Only if asked what the roadmap looks like. Packages by due date, led by the client, the supplier or BC Platforms as integrator. No effort or cost estimates.
-->

---
layout: default
class: ehds
heading: What the patient sees, and nothing more
eyebrow: Appendix
stage: patient
indication: nsclc
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patient-summary" :query="'stage=' + ($frontmatter.stage ?? 'deliver') + ($frontmatter.indication ? '&indication=' + $frontmatter.indication : '')" height="410px" />

<!--
The patient view: plain headings, confirmed items only, no codes or system names. Illustrative, not a national service. Article 3(1) is cited, not paraphrased.
-->

---
layout: default
class: ehds
heading: How the hospital's systems would reach the national services
eyebrow: Appendix
view: map
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="primary-use" :query="'view=' + ($frontmatter.view ?? 'coverage')" height="410px" />

<!--
Only if asked about architecture. Illustrative, not a product architecture; dashed links are the work on the roadmap. National services differ by country.
-->

---
layout: default
class: ehds
heading: The dates that shape the plan
eyebrow: Appendix
view: timeline
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="primary-use" :query="'view=' + ($frontmatter.view ?? 'coverage')" height="410px" />

<!--
Only if asked about timing. Each date cites the Regulation; open the hub for the text.
-->

---
layout: default
class: ehds
heading: A discharge report, from the hospital's systems
eyebrow: Appendix
category: discharge-reports
indication: nsclc
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="category" :query="'category=' + ($frontmatter.category ?? 'discharge-reports') + ($frontmatter.indication ? '&indication=' + $frontmatter.indication : '')" height="410px" />

<!--
Only if asked about the 2031 categories. Synthetic patient; illustrative, not the exchange format. Open the hub for checks and the trail of each item.
-->

---
layout: default
class: ehds
heading: Imaging reports travel; the images stay in the imaging system
eyebrow: Appendix
category: imaging
indication: nsclc
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="category" :query="'category=' + ($frontmatter.category ?? 'discharge-reports') + ($frontmatter.indication ? '&indication=' + $frontmatter.indication : '')" height="410px" />

<!--
Only if asked about imaging. The report and a reference to the images; the images stay in the imaging system. Synthetic and illustrative.
-->

---
layout: default
class: ehds
heading: The six priority categories and their dates
eyebrow: Appendix
view: categories
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="primary-use" :query="'view=' + ($frontmatter.view ?? 'coverage')" height="410px" />

<!--
Only if asked which categories apply when. Each cites Annex I; the dates are those in Article 105.
-->

---
layout: default
class: ehds
heading: Where the record sits today
eyebrow: Appendix
stage: sources
indication: nsclc
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patient-summary" :query="'stage=' + ($frontmatter.stage ?? 'deliver') + ($frontmatter.indication ? '&indication=' + $frontmatter.indication : '')" height="410px" />

<!--
Only if asked what the raw records look like. Each system has its own identifier, codes and date format; the clinical note is free text.
-->

---
layout: default
class: patterns
heading: The same data, reused for research
eyebrow: Appendix
pattern: federated-tre
you: true
clicks: 7
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patterns" :query="'pattern=' + $frontmatter.pattern + ($frontmatter.you ? '&you=1' : '')" :step="$clicks" height="390px" />

<!--
Only if asked about secondary use of the same data. Synthetic data; "Your hospital" is a stand-in. Secondary use is a separate, roadmap offering.
-->

---
layout: default
class: evidence
heading: What travels out, and what comes back
eyebrow: Appendix
pattern: federated-analysis
you: true
chart_query: indication=nsclc&countries=FI,EE,ES,DE,FR,IT,SE,DK,NL
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" :query="'pattern=' + ($frontmatter.pattern ?? 'federated-query') + ($frontmatter.you ? '&you=1' : '') + ($frontmatter.chart_query ? '&' + $frontmatter.chart_query : '')" height="390px" />

<!--
Only if asked what an analysis returns. Computed live on synthetic data; only aggregate tables leave.
-->
