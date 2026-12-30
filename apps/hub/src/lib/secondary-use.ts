import "server-only";
import { loadSecondaryUse, loadUnify, type SecondaryUseContent } from "@demo-hub/content";
import { getContent } from "./content";
import { excerptMap, getEhds } from "./ehds";
import { categoryNamesFrom, type DatasetFacts } from "./secondary-use-model";
import { querySynthetic, quote, SimulatorError } from "./simulator";
import { requestWalkthrough, type RequestWalkthrough, type StudyMeta, type StudyRow } from "./su-request-model";
import type { OptOutPerson } from "./su-optout-model";
import { readOnce } from "./shared";

/** EHDS Secondary use (roadmap offering): content from content/ehds/secondary-use.yaml. */
export function getSecondaryUse(): SecondaryUseContent {
  return readOnce("secondary-use", () => loadSecondaryUse(getContent().root));
}

/** BC Unify's own definition, quoted verbatim from content/unify/unify.yaml. */
export function unifyDefinition(): string {
  return loadUnify(getContent().root).product.definition;
}

/** Terms explained where they appear: quotes verbatim with the article, or our plain text. */
export function suGlossary(c: SecondaryUseContent, refs: Record<string, { ref: string }>): { term: string; match: string[]; tip: string }[] {
  return c.glossary.map((g) => ({
    term: g.term,
    match: g.match,
    tip: g.quote ? `“${g.quote}” (${refs[g.ref!]?.ref ?? g.ref})` : `${g.text}${g.ref && refs[g.ref] ? ` See ${refs[g.ref].ref}.` : ""}`,
  }));
}

export const ROLE_NAME: Record<string, string> = { hospital: "Hospital", hdab: "Health data access body", researcher: "Researcher" };

// ---------- the dataset catalogue (synthetic) ----------


export interface CatalogueView {
  site: { id: number; name: string; country: string; countryName: string };
  facts: Record<string, DatasetFacts>;
  categoryNames: Record<string, string>;
  maturity: { level: number; name: string; source: string } | null;
}

let cached: CatalogueView | null = null;
const num = (v: unknown) => Number(v ?? 0);

/** Facts for each described dataset at the example hospital: the largest synthetic site in an EU member state. */
export async function catalogueFor(): Promise<CatalogueView> {
  if (cached) return cached;
  const c = getSecondaryUse();
  const cfg = getContent().synthetic;
  const ehds = getEhds();
  const inds = c.catalogue.datasets.flatMap((d) => d.indications);
  const [site] = await querySynthetic(`
    SELECT f.care_site_id AS id, cs.care_site_name AS name, f.country_code AS cc, l.country_name AS country, count(DISTINCT f.person_id) AS n
      FROM feasibility_cohort f JOIN care_site cs USING (care_site_id) JOIN location l ON l.location_id = cs.location_id
     WHERE f.country_code IN (${c.catalogue.countries.map(quote).join(", ")}) AND f.indication IN (${inds.map(quote).join(", ")})
     GROUP BY ALL ORDER BY n DESC, id LIMIT 1`);
  if (!site) throw new SimulatorError("No synthetic site for the catalogue", 404);
  const siteId = Number(site.id);
  const [{ extract_end }] = await querySynthetic(`SELECT max(dx_date)::VARCHAR AS extract_end FROM feasibility_cohort`);

  const facts: Record<string, DatasetFacts> = {};
  for (const ds of c.catalogue.datasets) {
    const inList = ds.indications.map(quote).join(", ");
    const cohort = `SELECT * FROM feasibility_cohort WHERE care_site_id = ${siteId} AND indication IN (${inList})`;
    const [a] = await querySynthetic(`
      WITH c AS (${cohort}), p AS (SELECT person_id, any_value(sex) AS sex, min(age_at_dx) AS age, min(dx_date) AS dx, max(followup_months) AS fu,
             bool_or(has_diagnoses) AS dg, bool_or(has_medications) AS md, bool_or(has_labs) AS lb, bool_or(has_outcomes) AS oc,
             bool_or(has_genomics) AS gn, bool_or(has_imaging) AS im, bool_or(stage IS NOT NULL) AS st FROM c GROUP BY person_id)
      SELECT count(*) AS n, count(*) FILTER (WHERE sex = 'F') AS f, count(*) FILTER (WHERE sex = 'M') AS m,
             count(*) FILTER (WHERE age < 50) AS a1, count(*) FILTER (WHERE age BETWEEN 50 AND 64) AS a2,
             count(*) FILTER (WHERE age BETWEEN 65 AND 79) AS a3, count(*) FILTER (WHERE age >= 80) AS a4,
             avg(fu) AS fu, avg(dg::INT) AS dg, avg(md::INT) AS md, avg(lb::INT) AS lb, avg(oc::INT) AS oc, avg(gn::INT) AS gn, avg(im::INT) AS im, avg(st::INT) AS st,
             count(*) FILTER (WHERE age < 18 OR age > 105) AS bad_age,
             (SELECT min(dx_date)::VARCHAR FROM c) AS d0, (SELECT max(dx_date)::VARCHAR FROM c) AS d1,
             (SELECT count(*) - count(DISTINCT (person_id, indication)) FROM c) AS dup
        FROM p`);
    const [b] = await querySynthetic(`
      WITH c AS (${cohort})
      SELECT (SELECT count(*) FROM c JOIN observation_period o USING (person_id) WHERE c.dx_date < o.observation_period_start_date OR c.dx_date > o.observation_period_end_date) AS outside,
             (SELECT count(*) FROM c JOIN death d USING (person_id) WHERE d.death_date < c.dx_date) AS after_death`);
    const tables = await querySynthetic(`
      WITH ids AS (SELECT DISTINCT person_id FROM feasibility_cohort WHERE care_site_id = ${siteId} AND indication IN (${inList}))
      SELECT 'condition_occurrence' AS t, count(*) AS n FROM condition_occurrence WHERE person_id IN (SELECT person_id FROM ids)
      UNION ALL SELECT 'measurement', count(*) FROM measurement WHERE person_id IN (SELECT person_id FROM ids)
      UNION ALL SELECT 'drug_exposure', count(*) FROM drug_exposure WHERE person_id IN (SELECT person_id FROM ids)
      UNION ALL SELECT 'procedure_occurrence', count(*) FROM procedure_occurrence WHERE person_id IN (SELECT person_id FROM ids)
      UNION ALL SELECT 'death', count(*) FROM death WHERE person_id IN (SELECT person_id FROM ids)
      UNION ALL SELECT 'observation_period', count(*) FROM observation_period WHERE person_id IN (SELECT person_id FROM ids)`);
    const [cc] = await querySynthetic(`
      WITH ids AS (SELECT DISTINCT person_id FROM feasibility_cohort WHERE care_site_id = ${siteId} AND indication IN (${inList}))
      SELECT count(DISTINCT cid) AS n FROM (
        SELECT condition_concept_id AS cid FROM condition_occurrence WHERE person_id IN (SELECT person_id FROM ids)
        UNION ALL SELECT measurement_concept_id FROM measurement WHERE person_id IN (SELECT person_id FROM ids)
        UNION ALL SELECT drug_concept_id FROM drug_exposure WHERE person_id IN (SELECT person_id FROM ids)
        UNION ALL SELECT procedure_concept_id FROM procedure_occurrence WHERE person_id IN (SELECT person_id FROM ids))`);
    const byInd = await querySynthetic(`SELECT indication AS id, count(DISTINCT person_id) AS n FROM (${cohort}) GROUP BY indication ORDER BY n DESC`);
    const shares: Record<string, { label: string; share: number }> = {
      diagnoses: { label: "Diagnoses", share: num(a.dg) },
      stage: { label: "Stage", share: num(a.st) },
      medications: { label: "Medicines", share: num(a.md) },
      labs: { label: "Laboratory results", share: num(a.lb) },
      genomics: { label: "Genomics", share: num(a.gn) },
      imaging: { label: "Imaging", share: num(a.im) },
    };
    // Completeness only for the kinds of data the dataset holds (content/ehds/secondary-use.yaml).
    const completeness = ds.data_types.map((t) => ({ id: t, ...shares[t] }));
    facts[ds.id] = {
      datasetId: ds.id,
      patients: num(a.n),
      female: num(a.f),
      male: num(a.m),
      ageBands: [
        { band: "under 50", n: num(a.a1) },
        { band: "50 to 64", n: num(a.a2) },
        { band: "65 to 79", n: num(a.a3) },
        { band: "80 and over", n: num(a.a4) },
      ],
      period: { from: String(a.d0).slice(0, 10), to: String(a.d1).slice(0, 10) },
      extractEnd: String(extract_end).slice(0, 10),
      meanFollowUpMonths: num(a.fu),
      completeness,
      duplicates: num(a.dup),
      invalidAges: num(a.bad_age),
      outsideObservation: num(b.outside),
      afterDeath: num(b.after_death),
      mortalityLinked: ds.mortality_link ? num(a.oc) : null,
      tables: tables.map((t) => ({ table: String(t.t), rows: num(t.n) })),
      concepts: num(cc.n),
      byIndication: byInd.map((r) => ({ id: String(r.id), name: cfg.indications.find((i) => i.id === r.id)?.name ?? String(r.id), n: num(r.n) })),
    };
  }

  // Quality management maturity (Article 78(3), point (c)): from the EHDS Readiness Assessment sample.
  const q = ehds.demo.answers["int-quality"];
  const level = q?.maturity ?? null;
  const maturity = level
    ? { level, name: ehds.model.maturity.find((s) => s.level === level)?.name ?? "", source: "EHDS Readiness Assessment of this fictional hospital (data quality question)" }
    : null;
  const refs = excerptMap(ehds);
  cached = {
    site: { id: siteId, name: String(site.name), country: String(site.cc), countryName: String(site.country) },
    facts,
    categoryNames: categoryNamesFrom(refs["ehds-a51-1-list"]?.text ?? ""),
    maturity,
  };
  return cached;
}

// ---------- the request-to-result walkthrough (synthetic) ----------

export interface RequestView {
  site: CatalogueView["site"];
  /** The study cohort at the hospital (synthetic), one row per patient. */
  rows: StudyRow[];
  indication: { id: string; name: string };
  meta: StudyMeta;
  model: RequestWalkthrough;
}

let cachedRequest: RequestView | null = null;

/** The study cohort at the example hospital (the catalogue's site), and the walkthrough built on it. */
export async function requestFor(): Promise<RequestView> {
  if (cachedRequest) return cachedRequest;
  const c = getSecondaryUse();
  const cat = await catalogueFor();
  const ind = getContent().synthetic.indications.find((i) => i.id === c.request.indication);
  if (!ind) throw new SimulatorError(`Unknown indication ${c.request.indication}`, 404);
  const bms = ind.biomarkers;
  const allInds = c.catalogue.datasets.flatMap((d) => d.indications).map(quote).join(", ");
  const rows = await querySynthetic(`
    SELECT f.person_id AS pid, f.sex, p.year_of_birth AS yob, f.age_at_dx AS age, f.dx_date::VARCHAR AS dx, f.stage, f.subtype, f.treatment,
           f.followup_months AS fu, f.died, f.has_labs AS lb, f.has_genomics AS gn, f.has_imaging AS im,
           (SELECT min(g.age_at_dx) FROM feasibility_cohort g WHERE g.person_id = f.person_id AND g.care_site_id = f.care_site_id AND g.indication IN (${allInds})) AS opt_age${bms.map((b) => `, CASE WHEN f.bm_${b.id.replace(/-/g, "_")}_tested THEN f.bm_${b.id.replace(/-/g, "_")}_pos END AS bm_${b.id.replace(/-/g, "_")}`).join("")}
      FROM feasibility_cohort f JOIN person p USING (person_id)
     WHERE f.care_site_id = ${cat.site.id} AND f.indication = ${quote(ind.id)}
     ORDER BY f.person_id`);
  const study: StudyRow[] = rows.map((r) => ({
    personId: Number(r.pid),
    sex: String(r.sex),
    yearOfBirth: Number(r.yob),
    age: Number(r.age),
    dxDate: String(r.dx).slice(0, 10),
    stage: r.stage == null ? null : String(r.stage),
    subtype: r.subtype == null ? null : String(r.subtype),
    treatment: String(r.treatment),
    followup: Number(r.fu),
    died: r.died == null ? null : Boolean(r.died),
    optAge: Number(r.opt_age),
    data: { labs: Boolean(r.lb), genomics: Boolean(r.gn), imaging: Boolean(r.im) },
    biomarkers: Object.fromEntries(bms.map((b) => { const v = r[`bm_${b.id.replace(/-/g, "_")}`]; return [b.id, v == null ? null : Boolean(v)]; })),
  }));
  const meta: StudyMeta = {
    treatments: ind.treatments.map((t) => ({ id: t.id, name: t.name })),
    stages: Object.keys(ind.stages ?? {}),
    biomarkers: bms.map((b) => ({ id: b.id, name: b.name, labels: b.labels })),
  };
  cachedRequest = { site: cat.site, rows: study, indication: { id: ind.id, name: ind.name }, meta, model: requestWalkthrough(c, study, meta) };
  return cachedRequest;
}

// ---------- opt-out impact (synthetic; every rate and pattern is a scenario) ----------

export interface OptOutPopulation {
  /** Every patient at the hospital in a described dataset, with age at first diagnosis there. */
  population: OptOutPerson[];
  datasets: { id: string; name: string; persons: OptOutPerson[] }[];
}

let cachedPopulation: OptOutPopulation | null = null;

export async function optOutPopulation(): Promise<OptOutPopulation> {
  if (cachedPopulation) return cachedPopulation;
  const c = getSecondaryUse();
  const cat = await catalogueFor();
  const all = c.catalogue.datasets.flatMap((d) => d.indications);
  const rows = await querySynthetic(`
    WITH p AS (SELECT person_id, min(age_at_dx) AS age FROM feasibility_cohort WHERE care_site_id = ${cat.site.id} AND indication IN (${all.map(quote).join(", ")}) GROUP BY person_id)
    SELECT DISTINCT f.person_id AS pid, p.age, f.indication AS ind FROM feasibility_cohort f JOIN p USING (person_id)
     WHERE f.care_site_id = ${cat.site.id} AND f.indication IN (${all.map(quote).join(", ")})`);
  const age = new Map<number, number>();
  for (const r of rows) age.set(Number(r.pid), Number(r.age));
  const datasets = c.catalogue.datasets.map((d) => {
    const ids = new Set(rows.filter((r) => d.indications.includes(String(r.ind))).map((r) => Number(r.pid)));
    return { id: d.id, name: d.name, persons: [...ids].sort((a, b) => a - b).map((id) => ({ personId: id, age: age.get(id)! })) };
  });
  cachedPopulation = { population: [...age].sort((a, b) => a[0] - b[0]).map(([personId, a]) => ({ personId, age: a })), datasets };
  return cachedPopulation;
}
