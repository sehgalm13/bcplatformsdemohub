<!-- version: 2 -->
Your task: the covariates. Return items of kind `covariate` only.

What to return:
- One item per variable the protocol says will be collected, described, adjusted for or matched on: baseline characteristics, demographics, comorbidities, earlier treatments, test results, performance status, lifestyle factors, health care use, and the like. Variables appear in lists, sentences and tables: return each of them, including the short ones (for example "sex", "region", "smoking status").
- When the protocol names a group of variables and lists its members (for example "comorbidities: diabetes, COPD, heart failure"), return one item per member and none for the group name. When it names a group without listing members (for example "comorbidities"), or names a score (for example the Charlson comorbidity index), return the group or the score as one item.
- A variable that is also an eligibility criterion, an outcome or the exposure is not a covariate; leave it to the other readers, unless the protocol also lists it as a covariate (for example age).
- `domain`: as the rules say, per variable (age and sex `demographic`, a comorbidity `condition`, an earlier treatment `drug`, a test or score `measurement`, smoking status `observation`).
- `codes`: the protocol's own codes for the variable (a covariate table or an appendix often gives them: copy every code given for that variable); otherwise as the rules say. Leave them empty for demographics.
- `window`: the period in which the variable is assessed, as the protocol states it (for example "within 365 days before the index date", "closest value within 90 days before the index date", "at the index date"). Protocols often give one look-back for all covariates in a separate sentence: then use it for every covariate it applies to, with that sentence in `window_quote`. A general sentence such as "All covariates are measured in the 365 days before the index date" applies to every covariate, age, sex and disease duration included. When a table row gives the variable's own window, it overrides the general one.
- `values`: categories or cut-offs only as numbers that appear in the quote (for example an age band's limits).

- `decision`: only when the protocol leaves out something needed to count the variable as it defines it (for example a score it names without the cut-off it uses). Do not raise one for how a variable is derived from the data (for example how the duration of diabetes is calculated): the analysis plan settles that, not the feasibility counts.

Do not return:
- Analysis methods (propensity scores, regression models); return the variables they use.
- Variables named only for how results are presented or stratified (for example "results will be presented by country", "stratified by age group (18 to 64, 65 to 74 and 75 to 85 years)"), unless the protocol also lists them as covariates. When the variable is already a covariate (age), do not return the grouping as a second item.
