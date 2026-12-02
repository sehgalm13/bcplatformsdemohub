---
layout: two-cols
class: proof
---

# Harmonized to OMOP, open to your methods

<p class="persona">For data science</p>

**Source record (synthetic)**

```text
pt_ref: SYN-00042
dx_text: "NSCLC adenocarcinoma"
egfr: "positive (exon 19 del)"
```

::right::

**Harmonized (OMOP CDM, synthetic)**

```text
person_id: 42
condition_concept_id: <NSCLC concept>
measurement_concept_id: <EGFR mutation concept>
value_as_concept_id: <Detected>
```

<p class="caption">[[cap:unify-omop-harmonization]]</p>
