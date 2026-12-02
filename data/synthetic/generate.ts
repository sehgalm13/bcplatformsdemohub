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

// ---- Vocabulary ----
csv.concept.row([MALE, "MALE", "Gender", "Gender"]);
csv.concept.row([FEMALE, "FEMALE", "Gender", "Gender"]);
csv.concept.row([cfg.value_concepts.detected, "Detected", "Meas Value", "DemoHubSynthetic"]);
csv.concept.row([cfg.value_concepts.not_detected, "Not detected", "Meas Value", "DemoHubSynthetic"]);
for (const ind of cfg.indications) {
  csv.concept.row([ind.concept_id, ind.name, "Condition", "DemoHubSynthetic"]);
  for (const b of ind.biomarkers) csv.concept.row([b.concept_id, b.name, "Measurement", "DemoHubSynthetic"]);
  for (const t of ind.treatments)
    csv.concept.row([t.concept_id, t.name, t.id.includes("surgery") ? "Procedure" : "Drug", "DemoHubSynthetic"]);
}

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
  csv.observation_period.row([personId, cfg.study_period.start, cfg.study_period.end]);

  let deathMs: number | null = null;
  for (const ind of cfg.indications) {
    const p = ind.prevalence * (ind.country_multiplier[country.code] ?? 1);
    if (rand() >= p) continue;
    if (ind.sex && ind.sex !== (female ? "F" : "M")) continue;
    const dxMs = periodStart + rand() * (periodEnd - periodStart);
    const dxDate = isoDate(dxMs);
    const dxYear = Number(dxDate.slice(0, 4));
    const age = dxYear - yob;
    if (age < ind.min_age) continue;

    const stage = ind.stages ? pickFrom(ind.stages) : null;
    const subtype = ind.subtypes ? pickFrom(ind.subtypes.values) : null;

    const tested = new Set<string>();
    const positive = new Set<string>();
    for (const b of ind.biomarkers) {
      if (rand() >= countryRate(b.tested, country.code)) continue;
      tested.add(b.id);
      const pr = countryRate(b.positive, country.code) * (subtype ? b.subtype_factor[subtype] ?? 1 : 1);
      const pos = rand() < pr;
      if (pos) positive.add(b.id);
      csv.measurement.row([++measurementId, personId, b.concept_id, dxDate, pos ? cfg.value_concepts.detected : cfg.value_concepts.not_detected]);
    }
    const treatment = assignTreatment(ind, stage, positive, country.code);
    if (treatment.id.includes("surgery")) csv.procedure_occurrence.row([++procedureId, personId, treatment.concept_id, dxDate]);
    else csv.drug_exposure.row([++drugId, personId, treatment.concept_id, dxDate]);

    const has: Record<string, boolean> = {};
    for (const d of cfg.data_types) has[d.id] = rand() < site.coverage[d.id];

    // Follow-up and survival: exponential survival scaled by stage and treatment, with
    // administrative censoring at the end of the study period and some loss to follow-up.
    const adminCensor = (periodEnd - dxMs) / MONTH_MS;
    const censor = rand() < 0.12 ? rand() * adminCensor : adminCensor;
    let followup = censor;
    let died: boolean | null = null;
    if (ind.survival && has.outcomes !== false) {
      const m = ind.survival.median_months;
      const median = typeof m === "number" ? m : m[stage ?? ""] ?? Object.values(m)[0];
      const hr = ind.survival.hazard_ratio[treatment.id] ?? 1;
      const t = (-Math.log(1 - rand()) * median) / Math.LN2 / hr;
      died = t <= censor;
      followup = Math.min(t, censor);
      if (died) {
        const dMs = dxMs + t * MONTH_MS;
        if (deathMs === null || dMs < deathMs) deathMs = dMs;
      }
    }

    csv.condition_occurrence.row([++conditionId, personId, ind.concept_id, dxDate]);
    csv.feasibility_cohort.row([
      personId, ind.id, country.code, site.id, female ? "F" : "M", age, dxDate, dxYear,
      stage, subtype, treatment.id, followup.toFixed(1), died,
      ...biomarkerIds.flatMap((b) => {
        const applies = ind.biomarkers.some((x) => x.id === b);
        return applies ? [tested.has(b), positive.has(b)] : [null, null];
      }),
      ...dataTypeIds.map((d) => has[d]),
    ]);
    cohortRows++;
  }
  if (deathMs !== null) {
    csv.death.row([personId, isoDate(deathMs)]);
    deaths++;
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
await conn.run("CHECKPOINT");
conn.closeSync();
instance.closeSync();
rmSync(tmp, { recursive: true, force: true });

console.log(
  `data: ${cfg.persons.toLocaleString("en-GB")} synthetic persons, ${cohortRows.toLocaleString("en-GB")} diagnoses, ` +
    `${measurementId.toLocaleString("en-GB")} biomarker results, ${deaths.toLocaleString("en-GB")} deaths, ${siteId} sites -> ${path.relative(root, out)}`,
);
