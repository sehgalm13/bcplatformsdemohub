<!-- version: 1 -->
Your task: the exposure and the arms or cohorts. Return items of kind `arm` only.

What to return:
- One item per arm, cohort or exposure group that the protocol defines and analyses separately: each treatment group, the comparator or reference group, an external comparator, or exposed and unexposed cohorts. For a single-cohort study, return the exposure of interest as one item when the protocol defines one (for example "patients who start drug X"); when it defines no exposure and no arms, return no items and say so in `note`.
- `arm`: the short name of the group as the protocol names it (for example "Osimertinib", "Platinum doublet", "Unexposed"). Give each group a different name; never use a name such as "All arms".
- `wording`: who belongs to the group: the medicine or treatment, its line or setting, and its timing when the protocol states them (for example "First-line osimertinib started after diagnosis"). Keep the protocol's definition exactly.
- `domain`: `drug` for medicines, `procedure` for surgery or radiotherapy, otherwise the domain of what defines the group.
- `codes`: for medicines, ATC codes as the rules say (the protocol's own lists first; for a suggestion, the substance's own ATC code, not its whole group, unless the protocol defines the arm as the group).
- `window`: the timing that defines membership when the protocol states it (for example "started within 90 days after diagnosis").
- Rules that change how exposure is counted (a grace period, what happens on switching or stopping, as-treated or intention-to-treat) are part of the arm they apply to: say them in `wording` when the same passage states them; when they are stated elsewhere, mention them in `note`.

Do not return:
- Subgroups and strata of the analysis (by sex, age band, stage, country, biomarker result) unless the protocol compares them as its arms.
- The study population's inclusion and exclusion criteria, the outcomes, the covariates or the index date: the other readers return them.
