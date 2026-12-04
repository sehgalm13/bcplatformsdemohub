---
name: synthetic-cohort
description: Tune the synthetic OMOP cohort (indication, biomarkers, countries) used by the feasibility simulator, then regenerate the DuckDB extract.
---

# Synthetic cohort

1. Read `data/synthetic/config.yaml` and `CLAUDE.md` (synthetic data rules).
2. Edit only `data/synthetic/config.yaml`:
   - First check whether the indication and countries already exist (ten indications, twelve countries). Prefer adding depth to an existing indication over adding a new one.
   - Add or change `countries` (ISO code, name, weight, sites as `[lat, lon]` or `[lat, lon, size]`; keep three small clinics per country so maps show "<10" sites).
   - Add or change `indications` with a local concept id (>= 2000000000), `area` (therapy area, groups the hub's data catalog), `prevalence`, `min_age`, optional `sex` (M or F), optional `country_multiplier`, `stages`, `subtypes`, `biomarkers` with `tested` and `positive` rates, `treatments` (`requires`, `stages`, `share` as one rate or per country) and `survival`.
   - Values are invented for demos. Never copy rates from real patient, partner or customer data, and never present them as estimates.
3. Run `pnpm data:generate` (writes `data/build/omop.duckdb`, which is gitignored). Never commit generated files.
4. Check the new indication on the hub's Data catalog page (`/data`).
5. If a storyline uses the indication, set `audience.indication` to the new id and check the simulator preset link on the storyline page.
6. Report the persons/conditions/measurements counts printed by the generator. Every count shown anywhere carries "Illustrative (synthetic data)".
