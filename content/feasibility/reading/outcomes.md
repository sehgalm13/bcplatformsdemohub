<!-- version: 1 -->
Your task: the outcomes. Return items of kind `outcome` only.

What to return:
- One item per outcome or endpoint the protocol measures: primary, secondary, exploratory and safety outcomes, and, for a descriptive study, the outcomes it describes (for example overall survival, time to next treatment, hospitalisation). Put its role in `wording` when the protocol states it (for example "Overall survival (primary)").
- An outcome named in the objectives and defined in the outcomes section is one item: quote the definition. When the protocol defines it in a table, quote its row.
- `domain`: `death` for death and survival; `condition` for a diagnosed event (with its codes as the rules say; copy the protocol's code list when it gives one); `measurement` for a test result or score; `procedure` for a procedure; `drug` for treatment outcomes such as time to next treatment or treatment discontinuation; `other` for composite outcomes and anything else.
- A composite outcome is one item, its components named in `wording`, and the protocol's codes for every component in `codes`.
- `window`: when and over what time the outcome is assessed, as the protocol states it (for example "from the index date until death, loss to follow-up or 31 December 2024", "at 12 months after the index date"), with its numbers in `values` (`days`, `months`, `years`, or `to` for an end date) when they are in the quote. When the protocol states one follow-up for all outcomes in another passage, use `window_quote` for that passage.
- `arm`: empty when the outcome is measured in every arm.

Do not return:
- Analysis methods and measures (Kaplan-Meier, hazard ratios, incidence rates), unless the protocol states them as the outcome itself; say what is measured, not how it is analysed.
- Covariates, subgroups, the exposure or the eligibility criteria: the other readers return them.
