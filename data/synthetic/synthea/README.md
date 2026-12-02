# Optional: Synthea source

The default generator (`data/synthetic/generate.ts`) is enough for the feasibility
simulator and needs no Java or downloads.

For richer longitudinal records, Synthea can be used as an alternative source:

1. Run Synthea locally with a module set for the target indication (output stays outside the repo).
2. Convert its CSV output to OMOP with an ETL such as ETL-Synthea.
3. Load the OMOP tables into `data/build/omop.duckdb` with the same table names.

Adding this path needs approval first (new external dependency, per CLAUDE.md).
Never commit Synthea output.
