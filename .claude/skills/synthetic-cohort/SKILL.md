---
name: synthetic-cohort
description: Tune the synthetic OMOP cohort (indication, biomarkers, countries) used by the feasibility simulator, then regenerate the DuckDB extract.
---

# Synthetic cohort

1. Read `data/synthetic/config.yaml` and `CLAUDE.md` (synthetic data rules).
2. Edit only `data/synthetic/config.yaml`:
   - Add or change `countries` (ISO code, name, weight, number of synthetic sites).
   - Add or change `indications` with a local concept id (>= 2000000000), `prevalence`, `min_age`, optional `country_multiplier` and `biomarkers` with `positive_rate`.
   - Values are invented for demos. Never copy rates from real patient, partner or customer data, and never present them as estimates.
3. Run `pnpm data:generate` (writes `data/build/omop.duckdb`, which is gitignored). Never commit generated files.
4. If a storyline uses the indication, set `audience.indication` to the new id and check the simulator preset link on the storyline page.
5. Report the persons/conditions/measurements counts printed by the generator. Every count shown anywhere carries "Illustrative (synthetic data)".
