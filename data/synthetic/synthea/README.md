# Detailed synthetic patients (Synthea)

The hub's "Detailed patients" (`/data/patients`, and the second group of the picker in BC Unify, the patient summary and
the other EHDS categories) come from one file that an admin uploads. The patients never go into this repository.

1. Generate patients with [Synthea](https://github.com/synthetichealth/synthea) on your computer.
2. Convert them to OMOP with [ETL-Synthea](https://github.com/OHDSI/ETL-Synthea) into a PostgreSQL database. Load the
   vocabularies SNOMED, LOINC, RxNorm, UCUM and CVX from Athena first (without CVX the conversion drops every vaccination;
   the query then takes them from Synthea's own tables, if they are in the same database).
3. In pgAdmin, open the Query Tool on that database, open `export-patients.sql`, press F5, then F8 to save the result.
4. In the hub, open Admin uploads and upload the file under "Synthetic patients (Synthea, OMOP)".

5. For BC Unify on the real raw files: under "Raw files of the same patients", choose the folder `csv` that Synthea wrote in
   the same run (its `exporter.csv.export` setting must be on), or a zip of it. The browser reads the folder and sends only
   what is needed; names, addresses, identifiers and social answers never leave your computer. Upload step 4 first, and choose
   the raw folder again whenever step 4 is repeated.

Only patients made with Synthea may be uploaded, never real ones. The query leaves out names, addresses, identifiers,
exact birthdays, race, insurance, costs and social findings, and the hub refuses a file with text that looks like them.

Which diseases can be picked, their names and ICD-10 categories: `content/synthea/diseases.yaml`.

The simulator, BC Catalyst and the data access patterns do not use these patients: they run on the large synthetic
extract of `data/synthetic/generate.ts`.
