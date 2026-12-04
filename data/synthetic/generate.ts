/**
 * Usage: pnpm data:generate
 *
 * Builds data/build/omop.duckdb: a seeded, fully synthetic, OMOP-shaped extract plus a
 * denormalised `feasibility_cohort` table that the simulator queries. No real data is read
 * or produced. Same config + seed => identical output.
 */
import { createHash } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import {
  SITE_NAME,
  valueConceptName,
  col,
  duckdbPath,
  findRepoRoot,
  loadSyntheticConfig,
  type SyntheticIndication,
} from "@demo-hub/content";

const MALE = 8507;
const FEMALE = 8532;
const MONTH_MS = 30.4375 * 24 * 60 * 60 * 1000;

const root = findRepoRoot();
const cfg = loadSyntheticConfig(root);
const out = duckdbPath(root);
const tmp = path.join(path.dirname(out), "tmp");

// ---- Deterministic PRNG (mulberry32) ----
let state = cfg.seed >>> 0;
function rand() {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
function pickWeighted<T>(items: T[], weight: (t: T) => number): T {
  const total = items.reduce((n, i) => n + weight(i), 0);
  let r = rand() * total;
  for (const i of items) if ((r -= weight(i)) <= 0) return i;
  return items[items.length - 1];
}
function pickFrom(dist: Record<string, number>): string {
  return pickWeighted(Object.entries(dist), ([, w]) => w)[0];
}
const countryRate = (r: { default: number } & Record<string, number>, code: string) => r[code] ?? r.default;

// ---- Buffered CSV writers (keeps memory flat at a million rows) ----
class Csv {
  private buf: string[] = [];
  private fd: number;
  constructor(readonly file: string, header: string[]) {
    this.fd = openSync(file, "w");
    this.buf.push(header.join(","));
  }
  row(values: (string | number | boolean | null | undefined)[]) {
    this.buf.push(values.map((v) => (v === null || v === undefined ? "" : typeof v === "string" ? `"${v.replace(/"/g, '""')}"` : String(v))).join(","));
    if (this.buf.length >= 20000) this.flush();
  }
  flush() {
    if (this.buf.length) writeSync(this.fd, this.buf.join("\n") + "\n");
    this.buf = [];
  }
  close() {
    this.flush();
    closeSync(this.fd);
  }
}

rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
const file = (name: string) => path.join(tmp, `${name}.csv`);

const biomarkerIds = [...new Set(cfg.indications.flatMap((i) => i.biomarkers.map((b) => b.id)))];
const dataTypeIds = cfg.data_types.map((d) => d.id);

const csv = {
  concept: new Csv(file("concept"), ["concept_id", "concept_name", "domain_id", "vocabulary_id"]),
  location: new Csv(file("location"), ["location_id", "country_code", "country_name"]),
  care_site: new Csv(file("care_site"), ["care_site_id", "care_site_name", "location_id", "country_code", "latitude", "longitude"]),
  site_data_coverage: new Csv(file("site_data_coverage"), ["care_site_id", "data_type", "rate"]),
  person: new Csv(file("person"), ["person_id", "gender_concept_id", "year_of_birth", "location_id", "care_site_id"]),
  observation_period: new Csv(file("observation_period"), ["person_id", "observation_period_start_date", "observation_period_end_date"]),
  condition_occurrence: new Csv(file("condition_occurrence"), ["condition_occurrence_id", "person_id", "condition_concept_id", "condition_start_date"]),
  measurement: new Csv(file("measurement"), ["measurement_id", "person_id", "measurement_concept_id", "measurement_date", "value_as_concept_id"]),
  drug_exposure: new Csv(file("drug_exposure"), ["drug_exposure_id", "person_id", "drug_concept_id", "drug_exposure_start_date"]),
  procedure_occurrence: new Csv(file("procedure_occurrence"), ["procedure_occurrence_id", "person_id", "procedure_concept_id", "procedure_date"]),
  death: new Csv(file("death"), ["person_id", "death_date"]),
  feasibility_cohort: new Csv(file("feasibility_cohort"), [
    "person_id", "indication", "country_code", "care_site_id", "sex", "age_at_dx", "dx_date", "dx_year",
    "stage", "subtype", "treatment", "followup_months", "died",
    ...biomarkerIds.flatMap((b) => [`bm_${col(b)}_tested`, `bm_${col(b)}_pos`]),
    ...dataTypeIds.map((d) => `has_${col(d)}`),
  ]),
};

// ---- Vocabulary (each concept once) ----
const concepts = new Map<number, [string, string]>();
const addConcept = (id: number, name: string, domain: string) => {
  const prev = concepts.get(id);
  if (prev && (prev[0] !== name || prev[1] !== domain)) throw new Error(`Concept ${id} defined twice: ${prev[0]} / ${name}`);
  concepts.set(id, [name, domain]);
};
addConcept(MALE, "MALE", "Gender");
addConcept(FEMALE, "FEMALE", "Gender");
// Result values: one concept per label ("Detected", "High", "Above target"...), numbered in config order.
const valueConcept = new Map<string, number>([
  ["Detected", cfg.value_concepts.detected],
  ["Not detected", cfg.value_concepts.not_detected],
]);
let nextValueConcept = 2000000903;
const valueId = (label: string) => {
  const name = valueConceptName(label);
  if (!valueConcept.has(name)) valueConcept.set(name, nextValueConcept++);
  return valueConcept.get(name)!;
};
// Cancer modifiers recorded as measurements: tumour stage and the indication's subtype (e.g. histology).
const STAGE_CONCEPT = 2000000600;
addConcept(STAGE_CONCEPT, "Tumour stage", "Measurement");
const subtypeConcept = new Map<string, number>();
let nextSubtypeConcept = 2000000601;
for (const ind of cfg.indications) {
  addConcept(ind.concept_id, ind.name, "Condition");
  for (const b of ind.biomarkers) {
    addConcept(b.concept_id, b.name, "Measurement");
    valueId(b.labels.positive);
    valueId(b.labels.negative);
  }
  for (const t of ind.treatments)
    addConcept(t.concept_id, t.name, t.id.includes("surgery") || t.id === "local" ? "Procedure" : "Drug");
  if (ind.stages) for (const st of Object.keys(ind.stages)) valueId(`Stage ${st}`);
  if (ind.subtypes) {
    if (!subtypeConcept.has(ind.subtypes.name)) {
      subtypeConcept.set(ind.subtypes.name, nextSubtypeConcept);
      addConcept(nextSubtypeConcept++, ind.subtypes.name, "Measurement");
    }
    for (const v of Object.keys(ind.subtypes.values)) valueId(v);
  }
}
for (const [name, id] of valueConcept) addConcept(id, name, "Meas Value");
for (const [id, [name, domain]] of concepts) csv.concept.row([id, name, domain, "DemoHubSynthetic"]);

// ---- Locations, sites and per-site data coverage ----
interface Site { id: number; country: string; weight: number; coverage: Record<string, number> }
const sitesByCountry = new Map<string, Site[]>();
let siteId = 0;
cfg.countries.forEach((c, i) => {
  const locationId = i + 1;
  csv.location.row([locationId, c.code, c.name]);
  const sites: Site[] = c.sites.map(([lat, lon, size], n) => {
    siteId++;
    csv.care_site.row([siteId, SITE_NAME(c.code, n + 1), locationId, c.code, lat, lon]);
    const coverage: Record<string, number> = {};
    for (const d of cfg.data_types) {
      // Each site varies around the base rate, so coverage differs visibly between sites.
      coverage[d.id] = d.base >= 1 ? 1 : Math.min(1, Math.max(0.02, d.base * (0.45 + 1.1 * rand())));
      csv.site_data_coverage.row([siteId, d.id, coverage[d.id].toFixed(3)]);
    }
    const typical = 0.4 + rand() * 1.2;
    return { id: siteId, country: c.code, weight: size ?? typical, coverage };
  });
  sitesByCountry.set(c.code, sites);
});

// ---- People and their diagnoses ----
const periodStart = Date.parse(cfg.study_period.start);
const periodEnd = Date.parse(cfg.study_period.end);
const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function assignTreatment(ind: SyntheticIndication, stage: string | null, positive: Set<string>, country: string) {
  for (const t of ind.treatments) {
    if (t.stages && (!stage || !t.stages.includes(stage))) continue;
    if (t.requires && !positive.has(t.requires)) continue;
    const share = typeof t.share === "number" ? t.share : countryRate(t.share, country);
    if (rand() < share) return t;
  }
  return ind.treatments[ind.treatments.length - 1];
}

let conditionId = 0, measurementId = 0, drugId = 0, procedureId = 0, cohortRows = 0, deaths = 0;
for (let personId = 1; personId <= cfg.persons; personId++) {
  const country = pickWeighted(cfg.countries, (c) => c.weight);
  const locationId = cfg.countries.indexOf(country) + 1;
  const site = pickWeighted(sitesByCountry.get(country.code)!, (s) => s.weight);
  const female = rand() < 0.5;
  const yob = randInt(cfg.birth_years.min, cfg.birth_years.max);
  csv.person.row([personId, female ? FEMALE : MALE, yob, locationId, site.id]);

  // What this person's site holds for them (one draw per person, so all their diagnoses agree).
  const has: Record<string, boolean> = {};
  for (const d of cfg.data_types) has[d.id] = rand() < site.coverage[d.id];
  // Some people leave follow-up (move away, change provider) before the end of the study period.
  const lostMs = rand() < 0.12 ? periodStart + rand() * (periodEnd - periodStart) : periodEnd;

  // Diagnoses, in date order.
  const diagnoses: { ind: SyntheticIndication; dxMs: number }[] = [];
  for (const ind of cfg.indications) {
    const p = ind.prevalence * (ind.country_multiplier[country.code] ?? 1);
    if (rand() >= p) continue;
    if (ind.sex && ind.sex !== (female ? "F" : "M")) continue;
    const dxMs = periodStart + rand() * (periodEnd - periodStart);
    if (Number(isoDate(dxMs).slice(0, 4)) - yob < ind.min_age) continue;
    diagnoses.push({ ind, dxMs });
  }
  diagnoses.sort((a, b) => a.dxMs - b.dxMs);

  // One death date per person: the earliest death implied by any of their diagnoses. Nobody is
  // diagnosed after they died or after they left follow-up.
  let deathMs = Infinity;
  const rows: { ind: SyntheticIndication; dxMs: number; stage: string | null; subtype: string | null; tested: Set<string>; positive: Set<string>; treatment: SyntheticIndication["treatments"][number] }[] = [];
  for (const { ind, dxMs } of diagnoses) {
    if (dxMs >= deathMs || dxMs >= lostMs) break;
    const age = Number(isoDate(dxMs).slice(0, 4)) - yob;
    const stage = ind.stages ? pickFrom(ind.stages) : null;
    const subtype = ind.subtypes ? pickFrom(ind.subtypes.values) : null;
    const tested = new Set<string>();
    const positive = new Set<string>();
    for (const b of ind.biomarkers) {
      if (rand() >= countryRate(b.tested, country.code)) continue;
      tested.add(b.id);
      const pr = countryRate(b.positive, country.code) * (subtype ? b.subtype_factor[subtype] ?? 1 : 1);
      if (rand() < pr) positive.add(b.id);
    }
    const treatment = assignTreatment(ind, stage, positive, country.code);
    if (ind.survival) {
      // Exponential survival from diagnosis, scaled by stage, first-line treatment and age.
      const m = ind.survival.median_months;
      const median = typeof m === "number" ? m : m[stage ?? ""] ?? Object.values(m)[0];
      const hr = (ind.survival.hazard_ratio[treatment.id] ?? 1) * ind.survival.age_hr_per_year ** (age - 60);
      const t = (-Math.log(1 - rand()) * median) / Math.LN2 / hr;
      deathMs = Math.min(deathMs, dxMs + t * MONTH_MS);
    }
    rows.push({ ind, dxMs, stage, subtype, tested, positive, treatment });
  }

  const endMs = Math.min(deathMs, lostMs); // end of follow-up: death, loss to follow-up or study end
  const died = deathMs <= lostMs; // within follow-up (lostMs is the study end for most people)
  csv.observation_period.row([personId, cfg.study_period.start, isoDate(endMs)]);
  if (died && has.outcomes) {
    csv.death.row([personId, isoDate(deathMs)]);
    deaths++;
  }

  for (const r of rows) {
    const dxDate = isoDate(r.dxMs);
    const age = Number(dxDate.slice(0, 4)) - yob;
    csv.condition_occurrence.row([++conditionId, personId, r.ind.concept_id, dxDate]);
    if (r.stage) csv.measurement.row([++measurementId, personId, STAGE_CONCEPT, dxDate, valueId(`Stage ${r.stage}`)]);
    if (r.subtype) csv.measurement.row([++measurementId, personId, subtypeConcept.get(r.ind.subtypes!.name)!, dxDate, valueId(r.subtype)]);
    for (const b of r.ind.biomarkers) {
      if (!r.tested.has(b.id)) continue;
      const label = r.positive.has(b.id) ? b.labels.positive : b.labels.negative;
      csv.measurement.row([++measurementId, personId, b.concept_id, dxDate, valueId(label)]);
    }
    if (concepts.get(r.treatment.concept_id)?.[1] === "Procedure") csv.procedure_occurrence.row([++procedureId, personId, r.treatment.concept_id, dxDate]);
    else csv.drug_exposure.row([++drugId, personId, r.treatment.concept_id, dxDate]);

    // Without linked mortality data, vital status is unknown (died is null).
    const followup = (endMs - r.dxMs) / MONTH_MS;
    csv.feasibility_cohort.row([
      personId, r.ind.id, country.code, site.id, female ? "F" : "M", age, dxDate, Number(dxDate.slice(0, 4)),
      r.stage, r.subtype, r.treatment.id, followup.toFixed(1), has.outcomes ? died : null,
      ...biomarkerIds.flatMap((b) => {
        const applies = r.ind.biomarkers.some((x) => x.id === b);
        return applies ? [r.tested.has(b), r.positive.has(b)] : [null, null];
      }),
      ...dataTypeIds.map((d) => has[d]),
    ]);
    cohortRows++;
  }
}
for (const c of Object.values(csv)) c.close();

// ---- Load into DuckDB ----
rmSync(out, { force: true });
rmSync(`${out}.wal`, { force: true });
const instance = await DuckDBInstance.create(out);
const conn = await instance.connect();
for (const table of Object.keys(csv)) {
  await conn.run(`CREATE TABLE ${table} AS SELECT * FROM read_csv('${file(table)}', header = true, auto_detect = true, sample_size = -1)`);
}
await conn.run("CREATE INDEX cohort_indication ON feasibility_cohort (indication)");
const configHash = createHash("sha256").update(readFileSync(path.join(root, "data/synthetic/config.yaml"))).digest("hex").slice(0, 12);
await conn.run(
  `CREATE TABLE _metadata AS SELECT 'Illustrative (synthetic data)' AS label, ${cfg.seed} AS seed, '${configHash}' AS config_hash, ${cfg.persons} AS persons`,
);
// ---- Coherence checks: the extract must be internally consistent, or generation fails ----
const scalar = async (sql: string) => Number(Object.values((await conn.runAndReadAll(sql)).getRowObjectsJS()[0])[0]);
const modifierNames = ["Tumour stage", ...subtypeConcept.keys()].map((n) => `'${n.replace(/'/g, "''")}'`).join(", ");
const checks: Record<string, string> = {
  "duplicate concept ids": "SELECT count(*) FROM (SELECT concept_id FROM concept GROUP BY 1 HAVING count(*) > 1)",
  "follow-up does not end at the death date": `SELECT count(*) FROM feasibility_cohort f JOIN death d USING (person_id)
    WHERE f.died AND abs(date_diff('day', f.dx_date, d.death_date) / 30.4375 - f.followup_months) > 0.1`,
  "died without a death record": "SELECT count(*) FROM feasibility_cohort WHERE died AND person_id NOT IN (SELECT person_id FROM death)",
  "death record but alive or unknown": "SELECT count(*) FROM feasibility_cohort WHERE coalesce(died, false) = false AND person_id IN (SELECT person_id FROM death)",
  "diagnosis after death": "SELECT count(*) FROM feasibility_cohort f JOIN death d USING (person_id) WHERE f.dx_date > d.death_date",
  "observation period does not match follow-up": `SELECT count(*) FROM feasibility_cohort f JOIN observation_period o USING (person_id)
    WHERE abs(date_diff('day', f.dx_date, o.observation_period_end_date) / 30.4375 - f.followup_months) > 0.1`,
  "vital status without mortality data, or the reverse": "SELECT count(*) FROM feasibility_cohort WHERE (has_outcomes AND died IS NULL) OR (NOT has_outcomes AND died IS NOT NULL)",
  "stage rows do not match staged diagnoses": `SELECT abs((SELECT count(*) FROM measurement WHERE measurement_concept_id = ${STAGE_CONCEPT})
    - (SELECT count(*) FROM feasibility_cohort WHERE stage IS NOT NULL))`,
  "biomarker rows do not match tested flags": `SELECT abs((SELECT count(*) FROM measurement m JOIN concept c ON c.concept_id = m.measurement_concept_id
    WHERE c.concept_name NOT IN (${modifierNames})) - (${biomarkerIds.map((b) => `(SELECT count(*) FROM feasibility_cohort WHERE bm_${col(b)}_tested)`).join(" + ")}))`,
  "treatment rows do not match diagnoses": "SELECT abs((SELECT count(*) FROM drug_exposure) + (SELECT count(*) FROM procedure_occurrence) - (SELECT count(*) FROM feasibility_cohort))",
};
for (const [name, sql] of Object.entries(checks)) {
  const n = await scalar(sql);
  if (n) throw new Error(`Synthetic data check failed: ${name} (${n})`);
}

await conn.run("CHECKPOINT");
conn.closeSync();
instance.closeSync();
rmSync(tmp, { recursive: true, force: true });

console.log(
  `data: ${cfg.persons.toLocaleString("en-GB")} synthetic persons, ${cohortRows.toLocaleString("en-GB")} diagnoses, ` +
    `${measurementId.toLocaleString("en-GB")} biomarker results, ${deaths.toLocaleString("en-GB")} deaths, ${siteId} sites -> ${path.relative(root, out)}`,
);
