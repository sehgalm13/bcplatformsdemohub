/**
 * Usage: pnpm data:generate
 *
 * Builds data/build/omop.duckdb: a small, seeded, fully synthetic OMOP-shaped
 * extract for the feasibility simulator. No real data is read or produced.
 * Same config + seed => identical output.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { duckdbPath, findRepoRoot, loadSyntheticConfig } from "@demo-hub/content";

const MALE = 8507;
const FEMALE = 8532;

const root = findRepoRoot();
const cfg = loadSyntheticConfig(root);
const out = duckdbPath(root);
const tmp = path.join(path.dirname(out), "tmp");

// Deterministic PRNG (mulberry32).
let state = cfg.seed >>> 0;
function rand() {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
function pickWeighted<T extends { weight: number }>(items: T[]): T {
  const total = items.reduce((n, i) => n + i.weight, 0);
  let r = rand() * total;
  for (const i of items) if ((r -= i.weight) <= 0) return i;
  return items[items.length - 1];
}

const periodStart = Date.parse(cfg.study_period.start);
const periodEnd = Date.parse(cfg.study_period.end);
const randomDate = () => new Date(periodStart + rand() * (periodEnd - periodStart)).toISOString().slice(0, 10);

const rows = {
  concept: ["concept_id,concept_name,domain_id,vocabulary_id"],
  location: ["location_id,country_code,country_name"],
  care_site: ["care_site_id,care_site_name,location_id"],
  person: ["person_id,gender_concept_id,year_of_birth,location_id,care_site_id"],
  condition_occurrence: ["condition_occurrence_id,person_id,condition_concept_id,condition_start_date"],
  measurement: ["measurement_id,person_id,measurement_concept_id,measurement_date,value_as_concept_id"],
};
const csv = (v: string) => `"${v.replace(/"/g, '""')}"`;

rows.concept.push(`${MALE},MALE,Gender,Gender`, `${FEMALE},FEMALE,Gender,Gender`);
rows.concept.push(`${cfg.value_concepts.detected},Detected,Meas Value,DemoHubSynthetic`);
rows.concept.push(`${cfg.value_concepts.not_detected},Not detected,Meas Value,DemoHubSynthetic`);
for (const ind of cfg.indications) {
  rows.concept.push(`${ind.concept_id},${csv(ind.name)},Condition,DemoHubSynthetic`);
  for (const bm of ind.biomarkers) rows.concept.push(`${bm.concept_id},${csv(bm.name)},Measurement,DemoHubSynthetic`);
}

const sitesByCountry = new Map<string, number[]>();
let siteId = 0;
cfg.countries.forEach((c, i) => {
  const locationId = i + 1;
  rows.location.push(`${locationId},${c.code},${csv(c.name)}`);
  const ids: number[] = [];
  for (let s = 1; s <= c.sites; s++) {
    siteId++;
    ids.push(siteId);
    rows.care_site.push(`${siteId},${csv(`Synthetic site ${c.code}-${s}`)},${locationId}`);
  }
  sitesByCountry.set(c.code, ids);
});

let conditionId = 0;
let measurementId = 0;
for (let personId = 1; personId <= cfg.persons; personId++) {
  const country = pickWeighted(cfg.countries);
  const locationId = cfg.countries.indexOf(country) + 1;
  const sites = sitesByCountry.get(country.code)!;
  const yob = randInt(cfg.birth_years.min, cfg.birth_years.max);
  rows.person.push(
    `${personId},${rand() < 0.5 ? MALE : FEMALE},${yob},${locationId},${sites[randInt(0, sites.length - 1)]}`,
  );

  for (const ind of cfg.indications) {
    const p = ind.prevalence * (ind.country_multiplier[country.code] ?? 1);
    if (rand() >= p) continue;
    const date = randomDate();
    if (Number(date.slice(0, 4)) - yob < ind.min_age) continue;
    rows.condition_occurrence.push(`${++conditionId},${personId},${ind.concept_id},${date}`);
    for (const bm of ind.biomarkers) {
      const pos = bm.positive_rate[country.code] ?? bm.positive_rate.default;
      const value = rand() < pos ? cfg.value_concepts.detected : cfg.value_concepts.not_detected;
      rows.measurement.push(`${++measurementId},${personId},${bm.concept_id},${date},${value}`);
    }
  }
}

rmSync(out, { force: true });
rmSync(`${out}.wal`, { force: true });
mkdirSync(tmp, { recursive: true });

const instance = await DuckDBInstance.create(out);
const conn = await instance.connect();
for (const [table, lines] of Object.entries(rows)) {
  const file = path.join(tmp, `${table}.csv`);
  writeFileSync(file, lines.join("\n") + "\n");
  await conn.run(`CREATE TABLE ${table} AS SELECT * FROM read_csv('${file}', header = true, auto_detect = true)`);
}

const configHash = createHash("sha256")
  .update(readFileSync(path.join(root, "data/synthetic/config.yaml")))
  .digest("hex")
  .slice(0, 12);
await conn.run(
  `CREATE TABLE _metadata AS SELECT 'Illustrative (synthetic data)' AS label, ${cfg.seed} AS seed, '${configHash}' AS config_hash`,
);
conn.closeSync();
instance.closeSync();
rmSync(tmp, { recursive: true, force: true });

console.log(
  `data: ${cfg.persons} synthetic persons, ${conditionId} conditions, ${measurementId} measurements -> ${path.relative(root, out)}`,
);
