<!-- version: 2 -->
Your task: the study period and the index date, and the study design. Return items of kind `period` and `index` only, and fill `study_types` and `countries`.

What to return:
- `period`: each calendar period the protocol states, as one item each, with which period it is in `wording`: the study period (the data used) and the identification or enrolment period (when patients can enter or the index date can fall). `values.from` and `values.to` are the first and last dates as the quote states them (a date written in words, such as "1 January 2015", counts: write 2015-01-01). Leave out a date the quote does not state; if only one end is stated, return the item with that end and raise no decision unless the protocol says the period is still to be agreed. Domain `other`. Fill only `from` and `to` on a period: leave days, months and years empty (a minimum such as "at least 18 months of potential follow-up" is not the period's length).
- The end of data collection or of follow-up is not a period of its own: when it is the study period's last date, the study period already holds it; otherwise it belongs in the index item's follow-up window.
- `index`: the index date, the date that starts follow-up, as the protocol defines it (for example "Date of the first prescription of osimertinib on or after the diagnosis date"). When the index date differs by arm or cohort, return one item per arm with the arm's name in `arm`. `domain`: the domain of the event that sets the date (`drug` for a first prescription, `condition` for a diagnosis, `procedure` for surgery). In `window`, how follow-up runs from the index date when the protocol states it (for example "from the index date until death, loss to follow-up or 31 December 2024"), with that passage in `window_quote` when it is stated elsewhere.
- If the protocol defines no index date, return no index item, and say so in `note`.

Do not return:
- Look-back or washout periods that decide who is eligible (for example "no use of the drug in the 12 months before the index date"): the eligibility reader returns them.
- Outcome windows: the outcomes reader returns them.

`study_types`: one or more of these, as the protocol describes the study:
- `descriptive`: patient characteristics, treatments and outcomes in one cohort.
- `comparative`: two or more cohorts compared on an outcome, for example a trial arm against real-world patients.
- `burden`: how many people have the condition, how often it starts, and outcomes by subgroup and country.
- `biomarker`: testing rates, biomarker-positive cohorts and outcomes by result.

`countries`: the countries the protocol names for the study (where the data come from), as English country names; empty if it names none.
