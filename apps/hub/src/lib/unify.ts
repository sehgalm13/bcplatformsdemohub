import "server-only";
import { loadUnify, type UnifyFile } from "@demo-hub/content";
import { getContent } from "./content";
import { siteInventory } from "./evidence";
import { SimulatorError, querySynthetic, quote } from "./simulator";
import { detailedChecks, detailedUnify } from "./detailed-demos-model";
import { detailedGroups, samePicker, type DetailedChoices, type DetailedPatient } from "./detailed-patients";
import { diseaseOf, inSentence, patientKey, whoIs } from "./detailed-patients-model";
import { euSite } from "./eu-site";
import { rawAccount, rawQuality, rawStory, rawStoryText } from "./raw-patients";
import { qualityView } from "./raw-quality-model";
import type { RawStory } from "./raw-story-model";
import { readOnce } from "./shared";
import { buildUnifyModel, type DateFormat, type OmopEvent, type UnifyModel } from "./unify-model";

/**
 * The BC Unify walkthrough for one indication: one synthetic hospital (the largest synthetic site
 * for the indication) and one synthetic patient there, plus quality checks computed live over
 * every patient with the indication at that site. All synthetic; shown with the synthetic label.
 */

export interface UnifyCheck {
  group: "Completeness" | "Conformance" | "Plausibility" | "Uniqueness";
  check: string;
  /** Records checked and records that fail; or, for completeness, the share with the data type. */
  checked: number;
  failing: number;
  /** For completeness checks: share of patients with this data. */
  rate?: number;
  status: "pass" | "flag";
  note: string;
}

export interface UnifyView {
  /** The walkthrough on the real raw files, once they are uploaded. */
  story?: RawStory;
  content: Pick<UnifyFile, "product" | "framing" | "stages">;
  indication: { id: string; name: string };
  indications: { id: string; name: string }[];
  site: { name: string; country: string; countryName: string; patients: number };
  model: UnifyModel;
  /** The person's harmonized OMOP rows (the output). */
  omop: OmopEvent[];
  checks: UnifyCheck[];
  inventory: { table: string; label: string; rows: string }[];
  /** Raw source rows in, OMOP rows out, for this person. */
  summary: { systems: number; idSchemes: number; dateFormats: number; rawRecords: number; omopRows: number };
  /** An uploaded patient (Synthea) instead of one of the extract. */
  detailed?: DetailedView;
}

export interface DetailedView {
  /** `?patient=` of this patient. */
  key: string;
  disease: string;
  /** As written in the middle of a sentence. */
  diseaseName: string;
  who: string;
  /** Everybody in the upload with the disease. */
  people: { id: string; name: string }[];
}
export const detailedView = (d: DetailedPatient): DetailedView => ({ key: d.key, disease: d.group.disease.id, diseaseName: inSentence(d.group.disease.name), who: whoIs(d.entry), people: samePicker(d) });
export type { DetailedChoices };

const cache = new Map<string, Promise<UnifyView>>();
const COMPLETENESS_FLAG = 0.5;

export async function unifyFor(indicationId: string | null): Promise<UnifyView> {
  const c = getContent();
  const cfg = c.synthetic;
  const ind = cfg.indications.find((i) => i.id === indicationId) ?? cfg.indications.find((i) => i.id === "t2d") ?? cfg.indications[0];
  let hit = cache.get(ind.id);
  if (!hit) {
    // One reading for everybody who asks at the same time; a failed one is not kept.
    hit = readIndication(c, ind);
    cache.set(ind.id, hit);
    hit.catch(() => cache.delete(ind.id));
  }
  return hit;
}

/** The same stages for one uploaded patient, shown at the largest synthetic hospital in the EU. */
/** The walkthrough on the raw files of this patient, when an admin uploaded them. */
async function storyFor(d: DetailedPatient): Promise<RawStory | undefined> {
  const account = await rawAccount();
  const words = rawStoryText();
  const story = account && (await rawStory(account, d.patient.no, words, whoIs(d.entry)));
  if (!story) return undefined;
  // Every patient by the address that opens them: under this disease when they have it, else under the first they have.
  const { index, groups } = await detailedGroups();
  const keys = new Map<number, string>();
  for (const g of [d.group, ...groups]) g.patients.forEach((p, i) => void (keys.has(p.no) || keys.set(p.no, patientKey(g.disease.id, i + 1))));
  const people = new Map(index?.patients.map((p) => [p.no, whoIs(p)]));
  return { ...story, flags: undefined, quality: qualityView(await rawQuality(account), account, words, story.flags ?? {}, d.patient.no, (no) => ({ key: keys.get(no) ?? null, who: people.get(no) ?? "" })) };
}
export { rawStoryText };
/** The patient the page opens on when the address names nobody: only with raw files to show. */
export const opensOn = async (): Promise<string | null> => ((await rawAccount()) ? rawStoryText().opens_on : null);

export async function unifyForDetailed(d: DetailedPatient): Promise<UnifyView> {
  const story = await storyFor(d);
  const c = getContent();
  const content = readOnce("unify", () => loadUnify(c.root));
  const site = await euSite();
  const demo = detailedUnify({ patient: d.patient, disease: d.group.disease, file: d.file, icd: d.index.icd, site });
  return {
    content: { product: content.product, framing: content.framing.replace("the synthetic extract", "the uploaded synthetic patients").replace("synthetic\n  extract", "uploaded synthetic patients"), stages: content.stages },
    indication: { id: d.group.disease.id, name: d.group.disease.name },
    indications: c.synthetic.indications.map((i) => ({ id: i.id, name: i.name })),
    site: { name: site.name, country: site.country, countryName: site.countryName, patients: d.group.patients.length },
    model: demo.model,
    omop: demo.omop,
    checks: detailedChecks(d.group, diseaseOf(d.file, d.index.icd)),
    inventory: demo.inventory,
    summary: demo.summary,
    detailed: detailedView(d),
    ...(story ? { story } : {}),
  };
}

async function readIndication(c: ReturnType<typeof getContent>, ind: ReturnType<typeof getContent>["synthetic"]["indications"][number]): Promise<UnifyView> {
  const cfg = c.synthetic;
  const content = readOnce("unify", () => loadUnify(c.root));
  const indLit = quote(ind.id);

  // The hospital: the largest synthetic site for this indication.
  const [site] = await querySynthetic(`
    SELECT f.care_site_id AS id, cs.care_site_name AS name, f.country_code AS cc, l.country_name AS country, count(*) AS n
      FROM feasibility_cohort f JOIN care_site cs USING (care_site_id) JOIN location l ON l.location_id = cs.location_id
     WHERE f.indication = ${indLit} GROUP BY ALL ORDER BY n DESC, id LIMIT 1`);
  if (!site) throw new SimulatorError(`No synthetic patients for ${ind.id}`, 404);
  const siteId = Number(site.id);
  const cc = String(site.cc);

  // The patient: prefer someone with labs, treatment records, a tested first biomarker and a linked death.
  const first = ind.biomarkers[0];
  const prefs = [
    `has_labs AND has_medications AND died${first ? ` AND bm_${first.id.replace(/-/g, "_")}_tested` : ""}`,
    "has_labs AND has_medications AND died IS NOT NULL",
    "TRUE",
  ];
  let p: Record<string, unknown> | undefined;
  for (const pref of prefs) {
    [p] = await querySynthetic(
      `SELECT * FROM feasibility_cohort WHERE indication = ${indLit} AND care_site_id = ${siteId} AND ${pref} ORDER BY abs(age_at_dx - 64), person_id LIMIT 1`,
    );
    if (p) break;
  }
  if (!p) throw new SimulatorError(`No synthetic patient at ${String(site.name)}`, 404);
  const pid = Number(p.person_id);

  const [person] = await querySynthetic(
    `SELECT p.year_of_birth AS yob, c.concept_id AS gid, c.concept_name AS gname FROM person p JOIN concept c ON c.concept_id = p.gender_concept_id WHERE person_id = ${pid}`,
  );
  const rows = await querySynthetic(`
    SELECT 'condition_occurrence' AS tbl, condition_start_date::VARCHAR AS d, c.concept_id AS cid, c.concept_name AS what, NULL::BIGINT AS vid, '' AS v
      FROM condition_occurrence x JOIN concept c ON c.concept_id = x.condition_concept_id WHERE person_id = ${pid}
    UNION ALL
    SELECT 'measurement', measurement_date::VARCHAR, c.concept_id, c.concept_name, v.concept_id, coalesce(v.concept_name, '')
      FROM measurement x JOIN concept c ON c.concept_id = x.measurement_concept_id
      LEFT JOIN concept v ON v.concept_id = x.value_as_concept_id WHERE person_id = ${pid}
    UNION ALL
    SELECT 'drug_exposure', drug_exposure_start_date::VARCHAR, c.concept_id, c.concept_name, NULL, ''
      FROM drug_exposure x JOIN concept c ON c.concept_id = x.drug_concept_id WHERE person_id = ${pid}
    UNION ALL
    SELECT 'procedure_occurrence', procedure_date::VARCHAR, c.concept_id, c.concept_name, NULL, ''
      FROM procedure_occurrence x JOIN concept c ON c.concept_id = x.procedure_concept_id WHERE person_id = ${pid}
    UNION ALL
    SELECT 'death', death_date::VARCHAR, NULL, 'Death', NULL, '' FROM death WHERE person_id = ${pid}
    ORDER BY 2, 1, 4`);
  // Only this indication's rows: a person can hold more than one diagnosis.
  const own = new Set([ind.concept_id, ...ind.biomarkers.map((b) => b.concept_id), ...ind.treatments.map((t) => t.concept_id)]);
  const stageName = ind.stages ? await conceptName("Tumour stage") : null;
  const events: OmopEvent[] = rows
    .map((r) => ({
      table: String(r.tbl) as OmopEvent["table"],
      date: String(r.d).slice(0, 10),
      conceptId: r.cid === null ? null : Number(r.cid),
      concept: String(r.what),
      valueId: r.vid === null ? null : Number(r.vid),
      value: String(r.v),
    }))
    .filter(
      (e) =>
        e.table === "death" ||
        (e.conceptId !== null && own.has(e.conceptId)) ||
        (e.table === "measurement" && (e.concept === stageName || e.concept === ind.subtypes?.name)),
    )
    // Stage and subtype rows of other diagnoses share concepts: keep the ones dated at this diagnosis.
    .filter((e, i, all) => !(e.table === "measurement" && all.findIndex((q) => q.table === e.table && q.concept === e.concept) !== i));

  const dxDate = p.dx_date instanceof Date ? p.dx_date.toISOString().slice(0, 10) : String(p.dx_date).slice(0, 10);
  const subtype = p.subtype ? String(p.subtype) : null;
  const dxText = (subtype && content.diagnoses[ind.id]?.by_subtype?.[subtype]) || content.diagnoses[ind.id] || { code: "R69", text: ind.name };
  const dateFormat = (content.date_formats[cc] ?? content.date_formats.default ?? "YYYY-MM-DD") as DateFormat;

  const model = buildUnifyModel({
    indication: {
      id: ind.id,
      name: ind.name,
      conceptId: ind.concept_id,
      biomarkers: ind.biomarkers.map((b) => ({ id: b.id, name: b.name, conceptId: b.concept_id, labels: b.labels })),
      treatments: ind.treatments.map((t) => ({ id: t.id, name: t.name, conceptId: t.concept_id })),
      subtypeName: ind.subtypes?.name ?? null,
      hasStages: Boolean(ind.stages),
    },
    diagnosis: { code: dxText.code, text: dxText.text },
    site: { name: String(site.name), country: cc, countryName: String(site.country), dateFormat },
    person: {
      id: pid,
      sex: String(p.sex) === "F" ? "F" : "M",
      yearOfBirth: Number(person.yob),
      ageAtDx: Number(p.age_at_dx),
      dxDate,
      treatment: String(p.treatment),
      died: p.died === null ? null : Boolean(p.died),
    },
    events,
    gender: { id: Number(person.gid), name: String(person.gname) },
    stageConcept: stageName,
  });

  const checks = await qualityChecks(siteId, ind, indLit);
  const inv = await siteInventory();
  const inventory = inv.map((t) => ({
    table: t.table,
    label: t.label,
    rows: Number(t.rows.find((r) => Number(r.id) === siteId)?.n ?? 0).toLocaleString("en-GB"),
  }));

  const used = model.sources.filter((s) => s.rows.length || s.text);
  return {
    content: { product: content.product, framing: content.framing, stages: content.stages },
    indication: { id: ind.id, name: ind.name },
    indications: cfg.indications.map((i) => ({ id: i.id, name: i.name })),
    site: { name: String(site.name), country: cc, countryName: String(site.country), patients: Number(site.n) },
    model,
    omop: events,
    checks,
    inventory,
    summary: {
      systems: used.length,
      idSchemes: new Set(used.map((s) => s.idLabel)).size,
      dateFormats: new Set(used.map((s) => s.dateFormat)).size,
      rawRecords: used.reduce((n, s) => n + (s.text ? 1 : s.rows.length), 0),
      omopRows: events.length + 1,
    },
  };
}

async function conceptName(name: string) {
  const [r] = await querySynthetic(`SELECT concept_name AS n FROM concept WHERE concept_name = ${quote(name)} AND domain_id = 'Measurement' LIMIT 1`);
  return r ? String(r.n) : null;
}

/** Quality checks over every patient with the indication at the site, computed live. */
async function qualityChecks(
  siteId: number,
  ind: ReturnType<typeof getContent>["synthetic"]["indications"][number],
  indLit: string,
): Promise<UnifyCheck[]> {
  const cohort = `SELECT person_id FROM feasibility_cohort WHERE indication = ${indLit} AND care_site_id = ${siteId}`;
  const bm = ind.biomarkers.map((b) => `avg(CASE WHEN bm_${b.id.replace(/-/g, "_")}_tested THEN 1 ELSE 0 END) AS "${b.id}"`).join(", ");
  const [r] = await querySynthetic(`
    SELECT count(*) AS n,
           avg(has_labs::INT) AS labs, avg(has_medications::INT) AS meds, avg(has_outcomes::INT) AS outcomes,
           avg(has_genomics::INT) AS genomics, avg(has_imaging::INT) AS imaging,
           avg(CASE WHEN died IS NULL THEN 0 ELSE 1 END) AS linked,
           sum(CASE WHEN age_at_dx < ${ind.min_age || 18} OR age_at_dx > 105 THEN 1 ELSE 0 END) AS implausible_age
           ${bm ? `, ${bm}` : ""}
      FROM feasibility_cohort WHERE indication = ${indLit} AND care_site_id = ${siteId}`);
  const n = Number(r.n);
  const [k] = await querySynthetic(`
    WITH c AS (${cohort})
    SELECT
      (SELECT count(*) FROM condition_occurrence x JOIN c USING (person_id)) AS cond_rows,
      (SELECT count(*) FROM measurement x JOIN c USING (person_id)) AS meas_rows,
      (SELECT count(*) FROM drug_exposure x JOIN c USING (person_id)) AS drug_rows,
      (SELECT count(*) FROM condition_occurrence x JOIN c USING (person_id) LEFT JOIN concept k ON k.concept_id = x.condition_concept_id WHERE k.concept_id IS NULL)
      + (SELECT count(*) FROM measurement x JOIN c USING (person_id) LEFT JOIN concept k ON k.concept_id = x.measurement_concept_id WHERE k.concept_id IS NULL)
      + (SELECT count(*) FROM drug_exposure x JOIN c USING (person_id) LEFT JOIN concept k ON k.concept_id = x.drug_concept_id WHERE k.concept_id IS NULL) AS unknown_concepts,
      (SELECT count(*) FROM condition_occurrence x JOIN c USING (person_id) JOIN death d USING (person_id) WHERE x.condition_start_date > d.death_date) AS after_death,
      (SELECT count(*) FROM condition_occurrence x JOIN c USING (person_id) JOIN observation_period o USING (person_id)
         WHERE x.condition_start_date > o.observation_period_end_date OR x.condition_start_date < o.observation_period_start_date) AS outside_obs,
      (SELECT count(*) FROM condition_occurrence x JOIN c USING (person_id) JOIN person pp USING (person_id) WHERE year(x.condition_start_date) < pp.year_of_birth) AS before_birth,
      (SELECT count(*) - count(DISTINCT (person_id, condition_concept_id, condition_start_date)) FROM condition_occurrence x JOIN c USING (person_id)) AS dup_conditions,
      (SELECT count(*) - count(DISTINCT (person_id, measurement_concept_id, measurement_date)) FROM measurement x JOIN c USING (person_id)) AS dup_measurements`);
  const num = (v: unknown) => Number(v ?? 0);
  const allRows = num(k.cond_rows) + num(k.meas_rows) + num(k.drug_rows);
  const comp = (check: string, rate: number, note: string): UnifyCheck => ({
    group: "Completeness",
    check,
    checked: n,
    failing: Math.round(n * (1 - rate)),
    rate,
    status: rate < COMPLETENESS_FLAG ? "flag" : "pass",
    note: rate < COMPLETENESS_FLAG ? `Gap: under ${COMPLETENESS_FLAG * 100}% of patients. Flagged so study designs do not rely on it.` : note,
  });
  const rule = (group: UnifyCheck["group"], check: string, checked: number, failing: number, note: string): UnifyCheck => ({
    group,
    check,
    checked,
    failing,
    status: failing ? "flag" : "pass",
    note: failing ? `${failing.toLocaleString("en-GB")} record(s) flagged for review` : note,
  });
  return [
    comp("Treatment records", num(r.meds), "Most patients have treatment records"),
    comp("Laboratory results", num(r.labs), "Most patients have laboratory results"),
    comp("Mortality linkage", num(r.linked), "Vital status known for most patients"),
    ...ind.biomarkers.map((b) => comp(`${b.name} tested`, num(r[b.id]), "Tested for most patients")),
    comp("Genomic data", num(r.genomics), "Most patients have genomic data"),
    comp("Imaging", num(r.imaging), "Most patients have imaging"),
    rule("Conformance", "Every code maps to a concept in the vocabulary", allRows, num(k.unknown_concepts), "No unmapped codes"),
    rule("Plausibility", `Age at diagnosis between ${ind.min_age || 18} and 105`, n, num(r.implausible_age), "All ages plausible"),
    rule("Plausibility", "No diagnosis after the date of death", num(k.cond_rows), num(k.after_death), "No events after death"),
    rule("Plausibility", "No diagnosis before the year of birth", num(k.cond_rows), num(k.before_birth), "No events before birth"),
    rule("Plausibility", "Diagnoses inside the observation period", num(k.cond_rows), num(k.outside_obs), "All inside the observation period"),
    rule("Uniqueness", "No duplicate diagnoses (same person, concept and date)", num(k.cond_rows), num(k.dup_conditions), "No duplicates"),
    rule("Uniqueness", "No duplicate results (same person, test and date)", num(k.meas_rows), num(k.dup_measurements), "No duplicates"),
  ];
}
