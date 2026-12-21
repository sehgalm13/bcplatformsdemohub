<!-- version: 1 -->
Your task: the covariates. Return items of kind `covariate` only.

What to return:
- One item per variable the protocol says will be collected, described, adjusted for, matched on or used for stratification: baseline characteristics, demographics, comorbidities, earlier treatments, test results, performance status, lifestyle factors, health care use, and the like. Variables appear in lists, sentences and tables: return each of them, including the short ones (for example "sex", "region", "smoking status").
- When the protocol names a group of variables and lists its members (for example "comorbidities: diabetes, COPD, heart failure"), return one item per member and none for the group name. When it names a group without listing members (for example "comorbidities"), or names a score (for example the Charlson comorbidity index), return the group or the score as one item.
- A variable that is also an eligibility criterion, an outcome or the exposure is not a covariate; leave it to the other readers, unless the protocol also lists it as a covariate (for example age).
- `domain`: as the rules say, per variable (age and sex `demographic`, a comorbidity `condition`, an earlier treatment `drug`, a test or score `measurement`, smoking status `observation`).
- `codes`: the protocol's own codes for the variable (a covariate table or an appendix often gives them: copy every code given for that variable); otherwise as the rules say. Leave them empty for demographics.
- `window`: the period in which the variable is assessed, as the protocol states it (for example "within 365 days before the index date", "closest value within 90 days before the index date", "at the index date"). Protocols often give one look-back for all covariates in a separate sentence: then use it for every covariate it applies to, with that sentence in `window_quote`. When a table row gives the variable's own window, it overrides the general one.
- `values`: categories or cut-offs only as numbers that appear in the quote (for example an age band's limits).

Do not return analysis methods (propensity scores, regression models) as covariates; return the variables they use.
