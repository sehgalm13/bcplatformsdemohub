import "server-only";
import { loadPatientSummary, loadUnify, PS_SETTINGS, type PatientSummaryContent, type PsSettingId } from "@demo-hub/content";
import { getContent } from "./content";
import { buildPatientSummary, type PatientSummaryModel, type PsDiagnosis, type PsEvent, type SectionStatus } from "./patient-summary-model";
import { SimulatorError, querySynthetic, quote } from "./simulator";
import type { DateFormat } from "./unify-model";

/**
 * The patient summary walkthrough for one indication and setting: the largest synthetic site for
 * the indication, one living synthetic patient there (with more than one diagnosis where there is
 * one), and section completeness computed live over every patient with the indication at the site.
 */

export interface SiteSectionCheck {
  n: number;
  name: string;
  /** Patients whose summary would have the section filled, among patients it applies to. */
  filled: number;
  applicable: number;
  status: "pass" | "flag" | "not-held";
}

export interface PatientSummaryView {
  content: Pick<PatientSummaryContent, "framing" | "stages" | "refs" | "annex"> & { settings: { id: PsSettingId; name: string; text: string }[] };
  indication: { id: string; name: string };
  indications: { id: string; name: string }[];
  setting: PsSettingId;
  site: { name: string; country: string; countryName: string; patients: number };
  summaryDate: string;
  diagnoses: number;
  model: PatientSummaryModel;
  siteChecks: SiteSectionCheck[];
}

const cache = new Map<string, PatientSummaryView>();
export const SITE_FLAG = 0.5;

type Cfg = ReturnType<typeof getContent>["synthetic"];

/** Which diagnosis each drug, procedure and measurement row belongs to. */
function attribution(cfg: Cfg) {
  const treatment = new Map<number, string>();
  const markers = new Map<number, string[]>();
  for (const i of cfg.indications) {
    for (const t of i.treatments) treatment.set(t.concept_id, i.id);
    for (const b of i.biomarkers) markers.set(b.concept_id, [...(markers.get(b.concept_id) ?? []), i.id]);
  }
  return { treatment, markers };
}

export async function patientSummaryFor(indicationId: string | null, settingId: string | null): Promise<PatientSummaryView> {
  const c = getContent();
  const cfg = c.synthetic;
  const ind = cfg.indications.find((i) => i.id === indicationId) ?? cfg.indications.find((i) => i.id === "nsclc") ?? cfg.indications[0];
  const setting: PsSettingId = (PS_SETTINGS as readonly string[]).includes(settingId ?? "") ? (settingId as PsSettingId) : "hospital";
  const key = `${ind.id}:${setting}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const content = loadPatientSummary(c.root);
  const unify = loadUnify(c.root);
  const indLit = quote(ind.id);

  const [site] = await querySynthetic(`
    SELECT f.care_site_id AS id, cs.care_site_name AS name, f.country_code AS cc, l.country_name AS country, count(*) AS n
      FROM feasibility_cohort f JOIN care_site cs USING (care_site_id) JOIN location l ON l.location_id = cs.location_id
     WHERE f.indication = ${indLit} GROUP BY ALL ORDER BY n DESC, id LIMIT 1`);
  if (!site) throw new SimulatorError(`No synthetic patients for ${ind.id}`, 404);
  const siteId = Number(site.id);
  const cc = String(site.cc);
  const dateFormat = (unify.date_formats[cc] ?? unify.date_formats.default ?? "YYYY-MM-DD") as DateFormat;

  // Every patient with the indication at the site: their diagnoses, rows and observation end.
  const cohort = `SELECT person_id FROM feasibility_cohort WHERE indication = ${indLit} AND care_site_id = ${siteId}`;
  const people = await querySynthetic(`
    SELECT f.person_id AS pid, p.year_of_birth AS yob, f.sex, o.observation_period_end_date::VARCHAR AS obs_end,
           list(struct_pack(ind := f.indication, dx := f.dx_date::VARCHAR, sub := f.subtype) ORDER BY f.dx_date) AS dx,
           bool_or(f.indication = ${indLit} AND f.died = false) AS alive,
           bool_or(f.indication = ${indLit} AND f.has_labs AND f.has_medications) AS rich,
           any_value(CASE WHEN f.indication = ${indLit} THEN f.age_at_dx END) AS age
      FROM feasibility_cohort f JOIN person p USING (person_id) JOIN observation_period o USING (person_id)
     WHERE f.person_id IN (${cohort}) GROUP BY ALL`);
  const rows = await querySynthetic(`
    SELECT 'measurement' AS t, person_id AS pid, measurement_date::VARCHAR AS d, c.concept_id AS cid, c.concept_name AS what, coalesce(v.concept_name, '') AS val
      FROM measurement x JOIN concept c ON c.concept_id = x.measurement_concept_id LEFT JOIN concept v ON v.concept_id = x.value_as_concept_id
     WHERE person_id IN (${cohort})
    UNION ALL
    SELECT 'drug_exposure', person_id, drug_exposure_start_date::VARCHAR, c.concept_id, c.concept_name, ''
      FROM drug_exposure x JOIN concept c ON c.concept_id = x.drug_concept_id WHERE person_id IN (${cohort})
    UNION ALL
    SELECT 'procedure_occurrence', person_id, procedure_date::VARCHAR, c.concept_id, c.concept_name, ''
      FROM procedure_occurrence x JOIN concept c ON c.concept_id = x.procedure_concept_id WHERE person_id IN (${cohort})`);

  const att = attribution(cfg);
  const byPerson = new Map<number, Record<string, unknown>[]>();
  for (const r of rows) {
    const pid = Number(r.pid);
    if (!byPerson.has(pid)) byPerson.set(pid, []);
    byPerson.get(pid)!.push(r);
  }
  const stageNames = new Set(["Tumour stage", ...cfg.indications.map((i) => i.subtypes?.name).filter((x): x is string => !!x)]);

  const inputFor = (p: Record<string, unknown>) => {
    const dxList = (p.dx as { ind: string; dx: string; sub: string | null }[]).map((x) => ({ ...x, dx: x.dx.slice(0, 10) }));
    const diagnoses: PsDiagnosis[] = dxList.map((x) => {
      const i = cfg.indications.find((v) => v.id === x.ind)!;
      const icd = (x.sub && unify.diagnoses[x.ind]?.by_subtype?.[x.sub]) || unify.diagnoses[x.ind] || { code: "R69", text: i.name };
      return { indication: i.id, name: i.name, area: i.area ?? "Other", conceptId: i.concept_id, icd: { code: icd.code, text: icd.text }, date: x.dx, focus: i.id === ind.id };
    });
    const nearest = (cands: string[], date: string) =>
      cands.sort((a, b) => Math.abs(Date.parse(dxList.find((x) => x.ind === a)!.dx) - Date.parse(date)) - Math.abs(Date.parse(dxList.find((x) => x.ind === b)!.dx) - Date.parse(date)))[0];
    const held = new Set(dxList.map((x) => x.ind));
    const events: PsEvent[] = [];
    for (const r of byPerson.get(Number(p.pid)) ?? []) {
      const t = String(r.t) as PsEvent["table"];
      const cid = Number(r.cid);
      const date = String(r.d).slice(0, 10);
      let owner: string | undefined;
      if (t === "measurement") {
        const cands = stageNames.has(String(r.what)) ? [...held] : (att.markers.get(cid) ?? []).filter((x) => held.has(x));
        owner = cands.length ? nearest(cands, date) : undefined;
      } else owner = att.treatment.get(cid);
      if (owner && held.has(owner)) events.push({ table: t, date, conceptId: cid, concept: String(r.what), value: String(r.val), indication: owner });
    }
    // Stage and subtype rows are shared concepts: keep one per diagnosis.
    const seen = new Set<string>();
    const unique = events.filter((e) => {
      const k = `${e.table}:${e.concept}:${e.indication}`;
      if (e.table !== "measurement" || !stageNames.has(e.concept)) return true;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return {
      content,
      setting,
      person: { id: Number(p.pid), sex: (String(p.sex) === "F" ? "F" : "M") as "F" | "M", yearOfBirth: Number(p.yob), countryName: String(site.country), site: String(site.name), dateFormat },
      summaryDate: String(p.obs_end).slice(0, 10),
      diagnoses,
      events: unique.sort((a, b) => a.date.localeCompare(b.date)),
    };
  };

  // The patient: living, with more than one diagnosis, medicines and results where possible; age near 64.
  const NOT_MEDICINES = /^(no systemic therapy|lifestyle only|active surveillance|other or none)$/i;
  const shows = new Map<number, number>();
  for (const [pid, rs] of byPerson) {
    const meds = rs.filter((r) => r.t === "drug_exposure" && !NOT_MEDICINES.test(String(r.what))).length;
    const labs = rs.filter((r) => r.t === "measurement").length;
    shows.set(pid, (meds ? 0 : 3) + (labs ? 0 : 1));
  }
  const ranked = [...people].sort((a, b) => {
    const score = (p: Record<string, unknown>) => (p.alive ? 0 : 8) + ((p.dx as unknown[]).length > 1 ? 0 : 4) + (shows.get(Number(p.pid)) ?? 4);
    return score(a) - score(b) || Math.abs(Number(a.age) - 64) - Math.abs(Number(b.age) - 64) || Number(a.pid) - Number(b.pid);
  });
  const chosen = ranked[0];
  if (!chosen) throw new SimulatorError(`No synthetic patient at ${String(site.name)}`, 404);
  const input = inputFor(chosen);
  const model = buildPatientSummary(input);

  // Section completeness over every patient with the indication at the site (same model, same rules).
  const tally = new Map<number, { filled: number; applicable: number; status: SectionStatus }>();
  for (const p of people) {
    const m = buildPatientSummary(inputFor(p));
    for (const s of m.sections) {
      const t = tally.get(s.n) ?? { filled: 0, applicable: 0, status: s.status };
      if (s.status !== "not-applicable") t.applicable++;
      if (s.status === "filled") t.filled++;
      if (s.status === "not-held") t.status = "not-held";
      tally.set(s.n, t);
    }
  }
  const siteChecks: SiteSectionCheck[] = content.sections.map((s) => {
    const t = tally.get(s.n)!;
    return {
      n: s.n,
      name: s.name,
      filled: t.filled,
      applicable: t.applicable,
      status: t.status === "not-held" ? "not-held" : t.applicable && t.filled / t.applicable < SITE_FLAG ? "flag" : "pass",
    };
  });

  const view: PatientSummaryView = {
    content: { framing: content.framing, stages: content.stages, refs: content.refs, annex: content.annex, settings: content.settings.map((s) => ({ id: s.id, name: s.name, text: s.text })) },
    indication: { id: ind.id, name: ind.name },
    indications: cfg.indications.map((i) => ({ id: i.id, name: i.name })),
    setting,
    site: { name: String(site.name), country: cc, countryName: String(site.country), patients: people.length },
    summaryDate: input.summaryDate,
    diagnoses: input.diagnoses.length,
    model,
    siteChecks,
  };
  cache.set(key, view);
  return view;
}
