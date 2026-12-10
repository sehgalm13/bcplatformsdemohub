---
theme: default
title: Where you stand on EHDS, and what to do first
generated_from: content/storylines/ehds-readiness.yaml
prospect: Example University Hospital (fictional)
situation: Example University Hospital holds electronic health data that researchers ask for more every year, so it expects to be a health data holder under the EHDS Regulation. Requests are handled case by case. The data protection officer does not yet know how opt-out will work, IT runs a research environment that has never been audited against the regulation, and the board wants a clear view of where the hospital stands and what to do first, without slowing research or new work on AI.
priorities:
  - A clear view of where we stand against the EHDS Regulation, and what to do first
  - Opt-out and data protection for secondary use
  - A secure processing environment that IT can run and audit
  - Value for research and AI, not only compliance
nextStep:
  description: The five-week EHDS Readiness Assessment
  owners:
    - BC Platforms engagement lead (name TBD)
    - Example University Hospital EHDS sponsor (name TBD)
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
**Say:** We heard three questions: where do we stand, what about opt-out, and can IT run and audit a secure environment. And you want value for research and AI, not only compliance.

**Show:**
- Read the situation in two sentences.
- Read the four priorities in order; say the slides follow that order.

**Ask:** Is that still the order that matters to you?

**If asked:**
- *Are you here to sell us software?* Today we are showing the EHDS Readiness Assessment, a five-week service. Our planned EHDS solutions are on the roadmap, and we will say so whenever they come up.

**Next:** Here is what you would have at the end of the five weeks, on a sample hospital.
-->

---
layout: default
class: ehds
heading: Five weeks later, where a hospital stands
eyebrow: The answer first
view: payoff
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="readiness" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.domain ? '&domain=' + $frontmatter.domain : '') + ($frontmatter.question ? '&question=' + $frontmatter.question : '')" height="410px" />

<!--
**Say:** This is what the readout looks like, on a fictional sample hospital: a score for each EHDS domain against a target the hospital agreed, and what to start now.

**Show:**
- Point at the hospital's name: a fictional hospital, not a client's results.
- Profile: dots are expert scores, diamonds are the agreed targets; read the two largest gaps.
- Right: the average, the recommendations and the next milestone from the regulation.
- Read the first recommendation to start now.

**Ask:** Which of these domains would you expect to be your largest gap?

**If asked:**
- *Is this a real hospital's result?* No. It is a fictional sample engagement that shows what the outputs look like.
- *Can we compare ourselves with other hospitals?* We do not show other organisations' results. We will confirm in writing whether anonymous comparisons can be offered.
- *Does a score of 4 mean we are compliant?* No. The scores show readiness on a maturity scale. This is not a certification and not legal advice.

**Next:** Your first priority after the overview was opt-out and data protection, so let us open that domain.
-->

---
layout: default
class: ehds
heading: Opt-out and data protection, scored on evidence
eyebrow: For your DPO
view: domain
domain: privacy
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="readiness" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.domain ? '&domain=' + $frontmatter.domain : '') + ($frontmatter.question ? '&question=' + $frontmatter.question : '')" height="410px" />

<!--
**Say:** Each domain is a small set of questions. For each one, our experts look for evidence, score it, and cite the articles it rests on.

**Show:**
- Read the summary at the top: what the client sees.
- Opt-out row: the evidence seen, the score of 1 and the cited Article 71 paragraphs.
- Data protection records row: a 3, because records of processing already cover research.
- Open in hub: show the full article text behind a citation.

**Ask:** How would opt-out status reach the people who prepare data in your hospital today?

**If asked:**
- *How should we implement opt-out?* That is what the assessment works out with you. The recommendation in the model is to design how opt-out status reaches data preparation and to test exclusion on a sample extraction.
- *Which national opt-out rules apply to us?* We do not give legal conclusions. We will confirm in writing, together with your legal team.
- *Do you see patient data during the assessment?* The assessment works from documents, interviews and workshops. We will confirm in writing any data access, and we would agree it with you first.

**Next:** For IT, the same approach on the secure processing domain.
-->

---
layout: default
class: ehds
heading: Secure processing, against the text of Article 73
eyebrow: For hospital IT
view: domain
domain: secure-processing
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="readiness" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.domain ? '&domain=' + $frontmatter.domain : '') + ($frontmatter.question ? '&question=' + $frontmatter.question : '')" height="410px" />

<!--
**Say:** For your research environment, we look at four things the regulation names: access, logging, output checks and audits.

**Show:**
- Read the four rows: two scored 3, two scored 2.
- Point at output checks: informal today, so a recommendation follows.
- Point at the citations: Article 73(1) and 73(2).

**Ask:** Who checks what leaves your research environment today?

**If asked:**
- *Does BC Mosaic meet the Article 73 requirements?* We do not make that claim here. We will confirm in writing.
- *Is your EHDS-compliant SPE available?* No. It is on our roadmap and nothing about it is available today. We will confirm scope and timing in writing.
- *What do we need to install for the assessment?* Nothing is installed. The assessment works from documents, interviews and workshops; we will confirm any access needs in writing.

**Next:** Your research office asked about value beyond compliance. That is the AI readiness assessment.
-->

---
layout: default
class: ehds
heading: AI readiness, assessed alongside
eyebrow: For research leadership
view: ai
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="readiness" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.domain ? '&domain=' + $frontmatter.domain : '') + ($frontmatter.question ? '&question=' + $frontmatter.question : '')" height="410px" />

<!--
**Say:** In the same five weeks, we assess readiness for AI: use cases, data, governance and skills. It is reported separately and is complimentary.

**Show:**
- Profile: four AI domains against the target.
- Findings under the chart: AI ideas without owners, no AI policy, no AI literacy training.
- Right: the first recommendations, with the AI Act articles they cite.

**Ask:** Which AI use case would your research office put first?

**If asked:**
- *Will you tell us whether our AI tools are high-risk under the AI Act?* No. The assessment covers AI readiness overall. Classifying specific systems is a legal question, and we will confirm in writing what we can offer.
- *Is the AI assessment really included?* Yes. It is complimentary within the five-week EHDS Readiness Assessment.

**Next:** You will want to know how a score is earned. Here is one question from start to finish.
-->

---
layout: default
class: ehds
heading: How a score is earned
eyebrow: Trust
view: evidence
question: prv-optout
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="readiness" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.domain ? '&domain=' + $frontmatter.domain : '') + ($frontmatter.question ? '&question=' + $frontmatter.question : '')" height="410px" />

<!--
**Say:** Every score has three parts you can check: what your staff told us, what our experts saw, and what the regulation says.

**Show:**
- Left: six roles answered the pre-assessment; answers range from not started to planned.
- Middle: the evidence looked for, what was found, and the validated expert score.
- Right: Article 71(1), quoted word for word from the Official Journal.
- Bottom: the recommendation that follows.

**Ask:** Would this trail satisfy your board and your auditors?

**If asked:**
- *Who are the experts?* We will confirm the team and their backgrounds in writing.
- *Is the model based on official EHDS indicators?* The Commission is to establish indicators for self-assessment (Article 82). This is BC Platforms' own model, and it will be aligned with those indicators once they are published.
- *Do you collect staff names in the pre-assessment?* No. Staff choose their role only, through a private link that expires.

**Next:** Before the next step, what this assessment does not do.
-->

---
layout: default
class: limits
heading: What this assessment does not do
eyebrow: Honest limits
limits:
  - title: Not legal advice
    text: This is a readiness assessment, not legal advice and not a certification. Legal conclusions stay with your counsel.
  - title: The rules are still being written
    text: Implementing acts, delegated acts and national law will continue to shape the requirements; the model is updated as they are adopted.
  - title: Only what we can see
    text: Scores count only when an expert has validated them against evidence from the five weeks. What we cannot see stays unscored.
  - title: Assessment today, solutions later
    text: The assessment is available today. Our Primary use, Secondary use and EHDS-compliant SPE solutions are on the roadmap.
ask: Which of these needs a written answer before you decide?
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="card-grid">
  <div class="limit-card" v-for="l in $frontmatter.limits" :key="l.title"><strong>{{ l.title }}</strong>{{ l.text }}</div>
</div>

<p class="ask">{{ $frontmatter.ask ?? "Which of these matter most for your study?" }}</p>

<!--
**Say:** Four things this assessment does not do, in plain words.

**Show:**
- Read each card in one sentence.
- Stop on the last card: the solutions are roadmap, not available today.

**Ask:** Which of these needs a written answer before you decide?

**If asked:**
- *When will your EHDS solutions be available?* We will confirm in writing.

**Next:** That is why we propose the five-week assessment.
-->

---
layout: default
class: next-step
heading: "Proposed next step: the five-week EHDS Readiness Assessment"
eyebrow: Proposed next step
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $slidev.configs.nextStep.description }}

<HubChart chart="readiness" query="view=weeks" height="280px" />

<div class="owners">
  <div><span class="muted">Owners</span><span class="owner-list"><span v-for="o in $slidev.configs.nextStep.owners" :key="o" class="owner">{{ o }}</span></span></div>
  <div><span class="muted">Target date</span><span class="owner">{{ $slidev.configs.nextStep.date }}</span></div>
</div>

<!--
**Say:** We propose the five-week assessment, with our experts working alongside your team.

**Show:**
- Week 1: scope, people and evidence; the pre-assessment link goes to your staff.
- Weeks 2 and 3: workshops by domain, with the AI reviews alongside.
- Week 4: scores, gaps and a draft roadmap, validated with you. Week 5: the readout.
- Agree the sponsor and owners on both sides.

**Ask:** Who should sponsor the assessment, and when could week 1 start?

**If asked:**
- *What does the assessment cost?* We will confirm the terms in writing.
- *How much of our staff's time does it take?* The five-week plan lists who joins each activity. We will confirm the time per role in writing.
-->

---
layout: default
class: ehds
heading: The EHDS dates, from the regulation
eyebrow: Appendix
view: timeline
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="readiness" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.domain ? '&domain=' + $frontmatter.domain : '') + ($frontmatter.question ? '&question=' + $frontmatter.question : '')" height="410px" />

<!--
Only if asked why now. Each date cites its article; the AI Act date is marked separately.
-->

---
layout: default
class: ehds
heading: The phased roadmap, sample hospital
eyebrow: Appendix
view: roadmap
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="readiness" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.domain ? '&domain=' + $frontmatter.domain : '') + ($frontmatter.question ? '&question=' + $frontmatter.question : '')" height="410px" />

<!--
Only if asked what the roadmap looks like in full. Now, Next and Later follow from the size of each gap and the weight of its domain.
-->

---
layout: default
class: ehds
heading: Interoperability, standards and data quality
eyebrow: Appendix
view: domain
domain: interoperability
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="readiness" :query="'view=' + ($frontmatter.view ?? 'payoff') + ($frontmatter.domain ? '&domain=' + $frontmatter.domain : '') + ($frontmatter.question ? '&question=' + $frontmatter.question : '')" height="410px" />

<!--
Only if asked about standards, data quality labels or linkage. The sample registry is mapped to OMOP; the EHR is not.
-->

---
layout: default
class: patterns
heading: How research can run without data leaving
eyebrow: Appendix
pattern: federated-tre
you: true
clicks: 7
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="patterns" :query="'pattern=' + $frontmatter.pattern + ($frontmatter.you ? '&you=1' : '')" :step="$clicks" height="390px" />

<!--
Only if asked how researchers could analyse data without it leaving the hospital. Synthetic data; "Your hospital" is a stand-in. This shows data access patterns, not an EHDS secure processing environment, and makes no claim about the regulation.
-->

---
layout: default
class: evidence
heading: What travels out, and what comes back
eyebrow: Appendix
pattern: federated-analysis
you: true
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<HubChart chart="evidence" :query="'pattern=' + ($frontmatter.pattern ?? 'federated-query') + ($frontmatter.you ? '&you=1' : '')" height="390px" />

<!--
Only if asked what an analysis returns. Computed live on synthetic data; only aggregate tables leave.
-->
