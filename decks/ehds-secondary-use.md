---
theme: default
title: From the catalogue to a published result, with the hospital in control
generated_from: content/storylines/ehds-secondary-use.yaml
prospect: Example University Hospital (fictional)
situation: Example University Hospital holds a cancer registry and outpatient records that researchers ask for. From 26 March 2029 the hospital must make data available to the health data access body under permits. Its datasets are not described yet, data preparation is done by hand for each study, and the data protection officer asks what leaves the hospital and who sees it.
priorities:
  - Know what the hospital must do, and by when, when a permit arrives
  - Describe our datasets so that researchers can find them
  - Only what the permit covers leaves, prepared safely
  - Research that credits the hospital's data
nextStep:
  description: A secondary-use enablement assessment
  owners:
    - BC Platforms engagement lead (name TBD)
    - Example University Hospital research director (name TBD)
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
**Say:** We heard four things: what the hospital must do when a permit arrives, how researchers find your data, what leaves and who sees it, and research that credits your data.

**Show:**
- Read the situation in two sentences.
- Read the priorities in order; say the slides follow that order.
- Say plainly: secondary use is a planned offering. Today we show how we would approach it, on a fictional hospital and synthetic data.

**Ask:** Is that still the order that matters to you?

**If asked:**
- *Is this available today?* No. Secondary use is on our roadmap. The EHDS Readiness Assessment, which covers secondary-use readiness, is available today.

**Next:** Here is the end result first: one study, from the application to the published result.
-->

---
layout: default
class: ehds
heading: From application to published result, within the limits the Regulation sets
eyebrow: The answer first
view: payoff
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '') + ($frontmatter.rate ? '&rate=' + $frontmatter.rate : '') + ($frontmatter.pattern ? '&pattern=' + $frontmatter.pattern : '')" height="410px" />

<!--
**Say:** This is one synthetic study, from the researcher's application to the published result. Each date is the latest the Regulation allows if every step took its full time.

**Show:**
- Point at the dates: decision within three months, data at the access body's disposal within three more, publication within 18 months of the end of processing.
- Point at the steps where the hospital acts: be ready to be found, then prepare and deliver.
- Say: these are legal maxima from an example date, not a forecast.
- Open in hub: the walkthrough, step by step.

**Ask:** Which of these steps does the hospital do by hand today?

**If asked:**
- *Who decides on the application?* The health data access body each Member State designates. BC Platforms does not act as one.
- *What fees apply?* Health data access bodies may charge fees (Article 62(1)). We do not show amounts; we will confirm in writing for your country.

**Next:** Everything starts with being found. For IT, that means the catalogue entry and its label.
-->

---
layout: default
class: ehds
heading: Your datasets in the catalogue, with what the label shows
eyebrow: For hospital IT
view: catalogue
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '') + ($frontmatter.rate ? '&rate=' + $frontmatter.rate : '') + ($frontmatter.pattern ? '&pattern=' + $frontmatter.pattern : '')" height="410px" />

<!--
**Say:** A dataset that is not described cannot be found. Here are the example hospital's entries, and its label computed from the data itself.

**Show:**
- Point at the three dashed cards: held, but not described, so not in the catalogue.
- Point at the label: six elements from Article 78(3). Dark is computed from the data; outlined is a gap; light is declared by the hospital.
- Read the gaps: laboratory results, imaging and genomics are incomplete in the registry.
- Open in hub: the full label, and the researcher's search.

**Ask:** Which of your datasets would you describe first?

**If asked:**
- *Is this the official label?* No. Its visual design is set by implementing acts (Article 78(6)). This shows the elements the Regulation lists, computed on synthetic data.
- *How do you compute accuracy?* We do not. Accuracy needs checks against the source records, so the label marks it not assessed.
- *Which of our systems would need to change?* That comes out of the assessment with your team. We will confirm in writing.

**Next:** When a permit arrives, the data protection officer's question is what leaves, and how.
-->

---
layout: default
class: ehds
heading: What the hospital prepares when a permit arrives
eyebrow: For your DPO
view: step
step: deliver
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '') + ($frontmatter.rate ? '&rate=' + $frontmatter.rate : '') + ($frontmatter.pattern ? '&pattern=' + $frontmatter.pattern : '')" height="410px" />

<!--
**Say:** Only what the permit covers leaves. People who opted out are left out, and what is made available is pseudonymised.

**Show:**
- Point at the funnel: patients in the dataset, those left out under an illustrative opt-out scenario, those prepared.
- Read requested and left out: no names, hospital numbers or free text.
- Point at the rows: hospital number becomes a pseudonym, year of birth an age band, the date a month.
- Say: the pseudonyms are illustrative, not a method.

**Ask:** Who would approve this preparation at your hospital?

**If asked:**
- *So patient-level data leave the hospital?* Under a data permit, pseudonymised data are made available to the health data access body, which gives access only inside a secure processing environment (Article 73(1)). Where anonymised data are enough, they are provided anonymised (Article 66(2)).
- *How many people will opt out?* That is not known yet. The 2% here is a scenario for the demo, not a figure. The appendix shows what other scenarios would change.
- *Who is the controller?* The hospital is deemed controller for making the data available (Article 74(1)). For anything beyond the cited text, we will confirm in writing.

**Next:** Now the same steps from the researcher's side.
-->

---
layout: default
class: ehds
heading: What a researcher asks for, point by point
eyebrow: For research leadership
view: step
step: ask
lens: researcher
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '') + ($frontmatter.rate ? '&rate=' + $frontmatter.rate : '') + ($frontmatter.pattern ? '&pattern=' + $frontmatter.pattern : '')" height="410px" />

<!--
**Say:** This is what a researcher sends: who they are, the purpose, the data, why pseudonymised, and the safeguards. The access body checks it before anything reaches the hospital.

**Show:**
- Point at (b): the purpose is one the Regulation lists.
- Point at (e): pseudonymised, with the reason.
- Open in hub: the next step, the eight criteria and the permit.

**Ask:** Which studies would you want your clinicians to be part of?

**If asked:**
- *Can the hospital refuse a study?* The health data access body decides on applications. What the hospital can agree with it beyond the cited text, we will confirm in writing.
- *Will our clinicians be named on publications?* The Regulation asks users to acknowledge the sources of the data (Article 61(4)). Authorship is agreed by the researchers; we will confirm in writing.

**Next:** Before anything leaves the secure processing environment, it is checked.
-->

---
layout: default
class: ehds
heading: Aggregated results leave; a patient list does not
eyebrow: Trust
view: step
step: check
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '') + ($frontmatter.rate ? '&rate=' + $frontmatter.rate : '') + ($frontmatter.pattern ? '&pattern=' + $frontmatter.pattern : '')" height="410px" />

<!--
**Say:** Only non-personal results leave. Survival by treatment and the counts are released; the patient list is refused.

**Show:**
- Point at the three decisions: two released, one refused.
- Point at the survival table: computed inside the environment on synthetic data.
- Open in hub, the step before: who had access, and the log of every action.

**Ask:** What would your data protection officer want to see in the log?

**If asked:**
- *Who runs the secure processing environment?* The health data access body provides access through one (Article 73(1)). Whether BC Mosaic can serve as one, we do not claim; we will confirm in writing.

**Next:** Before the next step, what this does not show.
-->

---
layout: default
class: limits
heading: What this does not show
eyebrow: Honest limits
limits:
  - title: A planned offering
    text: Secondary use is on the BC Platforms roadmap. Nothing shown here is available today.
  - title: Not the official forms
    text: Applications, permits and the label's design are set by implementing acts. The forms here are illustrative.
  - title: Not your data
    text: The hospital is fictional and every record is synthetic. The opt-out share is a scenario, not a figure.
  - title: No access body role
    text: BC Platforms does not act as a health data access body. Fees and national rules are not shown.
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
- Read each card in order.
- Say that open questions get a written answer.

**Ask:** Which of these needs a written answer before you decide?

**If asked:**
- *When will Secondary use be available?* We will confirm in writing.

**Next:** That is why we propose to start by assessing where your datasets stand.
-->

---
layout: default
class: next-step
heading: "Proposed next step: a secondary-use enablement assessment"
eyebrow: Proposed next step
steps:
  - title: Assess
    text: Review your datasets and data requests with your research, IT and data protection leads.
  - title: Prioritise
    text: Agree which datasets to describe first, and their owners.
  - title: Decide
    text: Agree the first datasets to describe and the preparation to test, on synthetic data first.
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
**Say:** We propose to start with an assessment of your datasets and how requests are handled today.

**Show:**
- Read the three steps.
- Agree owners and a date before the meeting ends.

**Ask:** Who should own the dataset list on your side?

**If asked:**
- *What does it cost?* We will confirm the terms in writing.
- *Should we do the readiness assessment first?* If you have not assessed your wider EHDS readiness, the five-week EHDS Readiness Assessment is available today and covers secondary use.
-->

---
layout: default
class: ehds
heading: What opt-outs would change for this study
eyebrow: Appendix
view: optout
rate: 10
pattern: younger
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '') + ($frontmatter.rate ? '&rate=' + $frontmatter.rate : '') + ($frontmatter.pattern ? '&pattern=' + $frontmatter.pattern : '')" height="410px" />

<!--
Only if asked how many people will opt out, or whether it biases results. The rate and pattern are a scenario, not a figure: 10% across the hospital, more often among younger people. Open in hub to try other rates, an even pattern and the hospital view. With fewer patients, estimates also move by chance.
-->

---
layout: default
class: ehds
heading: "A statistics-only request: the researcher never sees the data"
eyebrow: Appendix
view: step
step: check
route: statistics
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '') + ($frontmatter.rate ? '&rate=' + $frontmatter.rate : '') + ($frontmatter.pattern ? '&pattern=' + $frontmatter.pattern : '')" height="410px" />

<!--
Only if asked about requests for statistics. The answer comes in anonymised statistical format only (Article 69(1)); in this demo, counts from 1 to 9 show as "<10".
-->

---
layout: default
class: ehds
heading: Who had access, and what they did
eyebrow: Appendix
view: step
step: access
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '') + ($frontmatter.rate ? '&rate=' + $frontmatter.rate : '') + ($frontmatter.pattern ? '&pattern=' + $frontmatter.pattern : '')" height="410px" />

<!--
Only if asked about access. The three people the permit names, each with their own account, and the log by day. Fictional accounts.
-->

---
layout: default
class: ehds
heading: The eight criteria, and the permit
eyebrow: Appendix
view: step
step: decide
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '') + ($frontmatter.rate ? '&rate=' + $frontmatter.rate : '') + ($frontmatter.pattern ? '&pattern=' + $frontmatter.pattern : '')" height="410px" />

<!--
Only if asked how applications are assessed. Each criterion of Article 68(1) with why it is met in this example; illustrative.
-->

---
layout: default
class: ehds
heading: When the secondary-use rules apply
eyebrow: Appendix
view: timeline
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="secondary-use" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.step ? '&step=' + $frontmatter.step : '') + ($frontmatter.route ? '&route=' + $frontmatter.route : '') + ($frontmatter.lens ? '&lens=' + $frontmatter.lens : '') + ($frontmatter.rate ? '&rate=' + $frontmatter.rate : '') + ($frontmatter.pattern ? '&pattern=' + $frontmatter.pattern : '')" height="410px" />

<!--
Only if asked about dates. Each date cites Article 105.
-->

---
layout: default
class: patterns
heading: Other ways research can run on hospital data
eyebrow: Appendix
pattern: federated-tre
you: true
clicks: 7
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patterns" :query="'pattern=' + $frontmatter.pattern + ($frontmatter.you ? '&you=1' : '')" :step="$clicks" height="390px" />

<!--
Only if asked about research outside the EHDS route. Synthetic data; "Your hospital" is a stand-in. This shows data access patterns, not an EHDS secure processing environment, and makes no claim about the Regulation.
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
