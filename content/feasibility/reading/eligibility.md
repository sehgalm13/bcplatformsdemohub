<!-- version: 1 -->
Your task: the eligibility criteria. Return items of kind `inclusion` and `exclusion` only, and fill `condition`.

What to return:
- Every criterion that decides who enters the study population: the inclusion and exclusion criteria wherever the protocol states them (the eligibility section, the population definition, the design summary, the synopsis, a table). A criterion stated in both the synopsis and the body is one item: quote the fuller statement.
- One item per criterion. When one bullet joins independent requirements with "and" (for example "aged 18 years or older and with at least 12 months of data before the index date"), return one item per requirement, each with the same quote. Alternatives joined by "or" stay one item.
- Requirements on the data count as criteria: a minimum time in the database before the index date (look-back or continuous enrolment), a minimum follow-up, a required linkage or record. Domain `other`, with the time in `values` and `window`.
- A criterion about earlier disease or treatment ("no prior systemic therapy", "no other cancer within 5 years before diagnosis") gets its time span in `window` as the protocol states it ("at any time before the index date" when the protocol says "prior" or "previous" without a limit and defines the index date; leave `window` empty when the protocol gives no reference point, and raise a decision only if the time span changes who is counted).
- The disease that defines the population is an `inclusion` item with domain `condition`: the diagnosis in `wording` (with its stage, histology or subtype when the protocol states them in the same criterion) and its codes as the rules say. If the protocol defines the disease by a code list, copy every code of that list.
- Age limits: domain `demographic`, with `minAge` and `maxAge` from the quote and the reference point in `wording` ("at diagnosis", "at the index date") when the protocol states it.
- A biomarker or test result that selects patients: domain `measurement`, the biomarker and the result in `wording` (for example "EGFR mutation positive"); LOINC codes only when the protocol gives them.
- Criteria that decide which arm or cohort a patient belongs to are the exposure reader's, not yours. A criterion that applies to one cohort only is yours: put the cohort's name in `arm`.
- Do not return a criterion twice as inclusion and as exclusion; use the protocol's own heading.

`condition`: the condition of the study population in plain English, as a public catalogue would name it (for example "lung cancer", "type 2 diabetes"), without stage or subtype; empty if the protocol does not name one.
