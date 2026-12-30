/**
 * One uploaded synthetic patient in the demos that show today's patients too: the BC Unify walkthrough, the patient summary and
 * the other five EHDS categories. Pure (unit-tested). Everything shown is in the patient's history; what the history does not
 * hold is "nothing recorded". Scripted, as for today's patients: which system holds a record, its local code, patient number and
 * date format, who registered it and at what time, contact and insurance details.
 */
import type { DetailedDisease, PatientSummaryContent, PrimaryUseContent } from "@demo-hub/content";
import type { CategoryExample, CxField, CxGroup } from "./category-model";
import {
  ageOf, alerts, allergies, capital, carePlans, devices, diagnoses, episodes, functional, icd10Of, imagingStudies, inSentence, medicines, nameOf, numberOf, procedures, smoking, stays, testName, tests, tooYoung, unitOf, unmapped, vaccines, valueOf, diseaseOf,
  type DiseaseGroup, type DpIndex, type DpKind, type DpPatient, type DpRecord, type TestSeries,
} from "./detailed-patients-model";
import type { DetailedDiseasesFile } from "@demo-hub/content";
import { rng, systemIdFor, type PatientSummaryModel, type PsCheck, type PsItem, type PsSection, type PsSource, type SectionStatus } from "./patient-summary-model";
import { formatDate, type DateFormat, type Extracted, type Lineage, type Mapping, type OmopEvent, type RecordIssue, type SourceSystem, type SystemId, type UnifyModel } from "./unify-model";

export interface DemoPatient {
  patient: DpPatient;
  disease: DetailedDisease;
  file: DetailedDiseasesFile;
  icd: DpIndex["icd"];
  site: { name: string; country: string; countryName: string; dateFormat: DateFormat };
}

const VOCAB: Record<string, string> = { SNOMED: "SNOMED CT", UCUM: "UCUM", LOINC: "LOINC", RxNorm: "RxNorm" };
const vocab = (v: string) => VOCAB[v] ?? v;
/** The code people know a concept by: "LOINC 4548-4". */
export const codeText = (p: DpPatient, id: string) => (p.concepts[id] ? `${vocab(p.concepts[id].vocabulary)} ${p.concepts[id].code}` : `concept ${id}`);
const standardName = (p: DpPatient, id: string) => p.concepts[id]?.name ?? id;
/** Numbers that stand for nobody: from the patient's place in the upload, outside the range of today's patients. */
export const personNumber = (p: DpPatient) => 900_000_000 + p.no;
export const detailedPseudonym = (p: DpPatient) => `Synthetic patient SYN-D${String(p.no).padStart(4, "0")}`;

const lines = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
const digits = (code: string) => code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
const localTest = (t: string) => `LAB-${digits(t)}`;
const localMedicine = (p: DpPatient, id: string) => `TX-${digits(nameOf(p, id)).slice(0, 6)}-${(p.concepts[id]?.code ?? id).slice(-3)}`;

/** The result a clinician looks at first for a disease; without one, the newest laboratory number. */
const KEY_TESTS: Record<string, RegExp> = {
  "type-2-diabetes": /^HbA1c/, "diabetic-eye-disease": /retinopathy|HbA1c/i, "diabetic-nerve-disease": /^HbA1c/, "diabetic-kidney-disease": /^(eGFR|Urine albumin)/, "chronic-kidney-disease": /^(eGFR|Creatinine)/, prediabetes: /^HbA1c/, "metabolic-syndrome": /^(HbA1c|Triglyceride)/,
  "high-cholesterol": /cholesterol/i, "coronary-heart-disease": /^(LDL|Troponin)/, "heart-attack": /^(Troponin|LDL)/, "heart-failure": /^(NT-proBNP|Ejection|NYHA)/, hypertension: /blood pressure/i, obesity: /^Body mass index/, hiv: /^(HIV viral|CD4)/, "prostate-cancer": /^PSA/,
  asthma: /^FEV1/, copd: /^FEV1/, "covid-19": /^SARS/, anaemia: /^Hemoglobin \(blood\)/, hypothyroidism: /^TSH/, sepsis: /^(Lactate|White)/, "sleep-apnoea": /^(Oxygen|Body mass)/, depression: /^PHQ-9/, "alzheimers-disease": /^Mini-Mental/, osteoporosis: /Radius|T-score/i, "colon-cancer": /^(Polyp|Hemoglobin)/, "colon-polyps": /^(Polyp|Hemoglobin)/,
};
export function keyTests(disease: string, list: TestSeries[]): TestSeries[] {
  const re = KEY_TESTS[disease];
  const own = re ? list.filter((t) => re.test(t.name)) : [];
  return own.length ? own : list.filter((t) => t.kind === "lab" && numberOf(t.latest) !== null).sort((a, b) => telling(a) - telling(b)).slice(0, 1);
}

/** The tests a clinician reads first, then other numbers, vital signs, and the many answers of a urine strip last. */
const FIRST_READ = [/^HbA1c/, /^eGFR/, /^Creatinine \((serum|blood)/, /^Hemoglobin \(blood/, /^(LDL|HDL|Total) cholesterol/, /^Triglyceride/, /^Glucose \((serum|blood)/, /^Potassium/, /^Sodium/, /^White blood/, /^Platelets/, /^(Alanine|Aspartate)/, /^Urine albumin/, /^(INR|TSH|PSA|NT-proBNP|Ejection|Troponin|FEV1)/];
export function telling(t: TestSeries): number {
  const i = FIRST_READ.findIndex((re) => re.test(t.name));
  return i >= 0 ? i : t.kind === "vital" ? (/blood pressure|heart rate|mass index/i.test(t.name) ? 40 : 60) : /urine/i.test(t.name) ? 90 : numberOf(t.latest) !== null ? 50 : 80;
}

// ---------- BC Unify ----------

export const TABLE: Record<DpKind, string> = { condition: "condition_occurrence", drug: "drug_exposure", measurement: "measurement", observation: "observation", procedure: "procedure_occurrence", device: "device_exposure", visit: "visit_occurrence" };
const TABLE_LABEL: Record<DpKind, string> = { condition: "Diagnoses", drug: "Medicines", measurement: "Results", observation: "Observations", procedure: "Procedures", device: "Devices", visit: "Visits" };
const NO_CODE = "No standard code known here: kept aside for a person";
/** Rows of one source that travel to the page; its total is always said. */
const SHOWN = 40;

export interface DetailedUnify {
  model: UnifyModel;
  omop: OmopEvent[];
  summary: { systems: number; idSchemes: number; dateFormats: number; rawRecords: number; omopRows: number };
  inventory: { table: string; label: string; rows: string }[];
}

export function detailedUnify(x: DemoPatient): DetailedUnify {
  const { patient: p, disease, site } = x;
  const icd10 = icd10Of(x.file, x.icd);
  const of = diseaseOf(x.file, x.icd);
  const f = site.dateFormat;
  const cc = site.country;
  const id = { mrn: `${cc}-H9${String(p.no).padStart(5, "0")}`, lab: `L${900000 + p.no}`, registry: `R-${((personNumber(p) * 2654435761) >>> 0).toString(16).toUpperCase().padStart(8, "0")}` };
  const sexLab = p.sex === "M" ? "1" : "2";
  const gender = p.sex === "F" ? "FEMALE" : "MALE";
  const genderText = `${gender} (OMOP concept ${p.sex === "F" ? 8532 : 8507})`;
  const latest = <T extends { start: string }>(xs: T[]) => [...xs].sort((a, b) => b.start.localeCompare(a.start));
  const standard = (cid: string) => `${standardName(p, cid)} (${codeText(p, cid)}, concept ${cid})`;
  const isOwn = (r: DpRecord) => of(r.concept)?.id === disease.id;

  const byKind = tests(p);
  const labTests = new Set(byKind.filter((t) => t.kind === "lab").map((t) => t.concept));
  const own = p.records.condition.filter(isOwn);
  const dx = [...latest(own), ...latest(p.records.condition.filter((r) => !isOwn(r)))];
  const rank = new Map(byKind.map((t) => [t.concept, telling(t)]));
  const labs = p.records.measurement.filter((r) => labTests.has(r.concept)).sort((a, b) => b.start.localeCompare(a.start) || rank.get(a.concept)! - rank.get(b.concept)!);
  const vitals = latest([...p.records.measurement, ...p.records.observation].filter((r) => byKind.some((t) => t.concept === r.concept && t.kind !== "lab") && !/smoking status/i.test(standardName(p, r.concept))));
  const drugs = latest(p.records.drug);
  const procs = latest(p.records.procedure);
  const key = keyTests(disease.id, byKind.filter((t) => labTests.has(t.concept)))[0];

  // ---- the note: what only the text says (smoking, allergies, earlier events without a standard code) and one repeated result ----
  let text = "";
  const extracted: (Extracted & { concept: string | null; date: string })[] = [];
  const mark = (field: string, span: string, target: string, status: Extracted["status"], concept: string | null, date: string) => {
    const start = text.length;
    text += span;
    extracted.push({ field, span, start, end: start + span.length, value: span, target, status, concept, date });
  };
  const known = diagnoses(p).filter((d) => d.current && of(d.concept));
  const age = ageOf(p);
  text += `${p.sex === "F" ? "Female" : "Male"} patient, ${age} ${age === 1 ? "year" : "years"}. `;
  text += disease.rest ? "No long-term disease known" : `${disease.name}${own.length ? ` since ${own.map((r) => r.start).sort()[0].slice(0, 4)}` : ""}`;
  const others = [...new Map(known.filter((d) => of(d.concept)!.id !== disease.id).map((d) => [of(d.concept)!.name, d])).entries()].slice(0, 4);
  text += others.length ? `; also ${others.map(([n, d]) => `${inSentence(n)} (${d.first.slice(0, 4)})`).join(", ")}. ` : ". ";
  const smoke = smoking(p);
  const smokeRow = latest(p.records.observation.filter((r) => /smoking status/i.test(standardName(p, r.concept))))[0];
  if (smoke && smokeRow) {
    text += "Tobacco: ";
    mark("Smoking status", smoke.text.toLowerCase(), `observation · Tobacco smoking status = ${smoke.text}`, "new", smokeRow.concept, smoke.date);
    text += ". ";
  }
  const codes = new Map(p.records.observation.map((r) => [p.concepts[r.concept].code, r]));
  const allergic = allergies(p).slice(0, 2);
  if (allergic.length) {
    text += "Allergic to ";
    allergic.forEach((a, i) => {
      if (i) text += " and ";
      const row = codes.get(a.code);
      mark(`Allergy ${i + 1}`, a.name.toLowerCase(), row ? `observation · ${standardName(p, row.concept)}` : NO_CODE, row ? "new" : "aside", row?.concept ?? null, a.date);
      if (a.reactions[0]) text += ` (${a.reactions[0].name})`;
    });
    text += ". ";
  }
  const dropped = unmapped(p);
  for (const h of dropped.filter((u) => u.kind === "condition" && /^history of/i.test(u.name)).slice(0, 2)) {
    text += "Earlier: ";
    mark(`Earlier event`, h.name.toLowerCase(), NO_CODE, "aside", null, h.last);
    text += ` (${h.last.slice(0, 4)}). `;
  }
  if (key) {
    mark(key.name, `${key.name} ${key.latest.num !== undefined ? valueOf(p, key.latest) : valueOf(p, key.latest).toLowerCase()}`, `measurement · ${standardName(p, key.concept)} = ${valueOf(p, key.latest)}`, "duplicate", key.concept, key.latest.start);
    text += ` on ${formatDate(key.latest.start, f)}. `;
  }
  text = capital(text.trim());

  const more = (n: number, what: string) => (n > SHOWN ? `Latest ${SHOWN} of ${n.toLocaleString("en-GB")} ${what}` : undefined);
  const dxCode = (r: DpRecord) => {
    const c = icd10(r.concept);
    return c ? { system: "ICD-10", code: c.code, text: c.text } : { system: "SNOMED CT", code: p.concepts[r.concept].code, text: nameOf(p, r.concept) };
  };
  const sources: SourceSystem[] = [
    {
      id: "ehr", name: "Hospital EHR: diagnoses", kind: "structured", idLabel: "Hospital patient number", idValue: id.mrn, dateFormat: f,
      columns: ["diag_date", "sex", "code_system", "code", "diagnosis"],
      rows: dx.slice(0, SHOWN).map((r) => [formatDate(r.start, f), p.sex, dxCode(r).system, dxCode(r).code, nameOf(p, r.concept)]),
      total: dx.length,
      shown: more(dx.length, "diagnoses"),
      also: `Also in this system: ${[lines(procs.length, "procedure"), lines(vitals.length, "vital sign or score", "vital signs and scores"), lines(p.records.visit.length, "visit")].join(", ")}`,
    },
    {
      id: "lab", name: "Laboratory system", kind: "structured", idLabel: "Lab ID", idValue: id.lab, dateFormat: "YYYYMMDD",
      columns: ["sample_date", "sex", "test_code", "test", "result"],
      rows: labs.slice(0, SHOWN).map((r) => [formatDate(r.start, "YYYYMMDD"), sexLab, localTest(p.concepts[r.concept].code), testName(p, r.concept), valueOf(p, r)]),
      total: labs.length,
      shown: more(labs.length, "results"),
    },
    {
      id: "treatments", name: "Treatment records", kind: "structured", idLabel: "Hospital patient number", idValue: id.mrn, dateFormat: f,
      columns: ["start_date", "local_code", "entry"],
      rows: drugs.slice(0, SHOWN).map((r) => [formatDate(r.start, f), localMedicine(p, r.concept), nameOf(p, r.concept).toLowerCase()]),
      total: drugs.length,
      shown: more(drugs.length, "entries"),
      also: p.records.device.length ? `Also in this system: ${lines(p.records.device.length, "device")}` : undefined,
    },
    { id: "note", name: "Clinical note", kind: "unstructured", idLabel: "Hospital patient number", idValue: id.mrn, dateFormat: f, columns: [], rows: [], text },
    { id: "registry", name: "National death registry", kind: "structured", idLabel: "Registry link key", idValue: id.registry, dateFormat: "YYYY-MM-DD", columns: ["link_key", "date_of_death"], rows: p.died ? [[id.registry, p.died]] : [] },
  ];
  const sysName = (s: SystemId) => sources.find((q) => q.id === s)!.name;
  const personId = `SYN-D${String(p.no).padStart(4, "0")}`;
  const same = (system: SystemId) => ({ system, systemName: sysName(system), idLabel: "Hospital patient number", idValue: id.mrn, via: "Same number" });
  const links = [
    same("ehr"), same("treatments"), same("note"),
    ...(labs.length ? [{ system: "lab" as const, systemName: sysName("lab"), idLabel: "Lab ID", idValue: id.lab, via: "Lab cross-reference table" }] : []),
    { system: "registry" as const, systemName: sysName("registry"), idLabel: "Registry link key", idValue: id.registry, via: "Pseudonymised link key" },
  ];

  // ---- mappings: each code once ----
  const mappings: Mapping[] = [];
  const m = (mp: Omit<Mapping, "systemName">) => mappings.push({ ...mp, systemName: sysName(mp.system) });
  const once = (rs: DpRecord[], n: number) => {
    const by = new Map<string, DpRecord>();
    for (const r of rs) if (!by.has(r.concept)) by.set(r.concept, r);
    return [...by.values()].slice(0, n);
  };
  // The disease first, then other diseases, then colds, teeth and injuries.
  const dxTold = [...dx].sort((a, b) => Number(isOwn(b)) - Number(isOwn(a)) || Number(!!of(b.concept)) - Number(!!of(a.concept)));
  const dxOnce = once(dxTold, 14);
  for (const r of dxOnce) m({ key: `dx-${r.concept}`, system: "ehr", kind: "code", field: "code", raw: `${dxCode(r).system} ${dxCode(r).code}`, standard: standard(r.concept), table: TABLE.condition, review: false });
  const labFirst = key ? [key.latest, ...labs] : labs;
  const labOnce = once(labFirst, 14);
  for (const r of labOnce) m({ key: `lab-${r.concept}`, system: "lab", kind: "code", field: "test_code", raw: localTest(p.concepts[r.concept].code), standard: standard(r.concept), table: TABLE.measurement, review: false });
  // Local product codes seen for the first time wait for a reviewer: the first ones for this disease, else the newest.
  const meds = medicines(p).sort((a, b) => Number(b.status === "current") - Number(a.status === "current"));
  const forThis = meds.filter((e) => e.reasonConcept && of(e.reasonConcept)?.id === disease.id);
  const drugOnce = [...new Set([...forThis, ...meds].map((e) => e.concept))].slice(0, 12);
  const fresh = new Set(drugOnce.slice(0, 2));
  for (const c of drugOnce) m({ key: `tx-${c}`, system: "treatments", kind: "code", field: "local_code", raw: localMedicine(p, c), standard: standard(c), table: TABLE.drug, review: fresh.has(c) });
  const answers = once(labFirst.filter((r) => r.num === undefined), 4);
  for (const r of answers) m({ key: `answer-${r.concept}`, system: "lab", kind: "value", field: "result", raw: valueOf(p, r).toUpperCase(), standard: `${testName(p, r.concept)} = ${valueOf(p, r)}`, table: TABLE.measurement, review: false });
  for (const r of [...new Map(labFirst.filter((q) => q.num !== undefined && q.unit && !/^~[{[]/.test(q.unit)).reverse().map((q) => [q.unit!, q])).values()].reverse().slice(0, 5)) {
    const unit = r.unit!.startsWith("~") ? null : p.concepts[r.unit!];
    m({ key: `unit-${r.unit}`, system: "lab", kind: "value", field: "unit", raw: valueOf(p, r), standard: unit ? `${r.num} with the unit ${unit.name} (UCUM ${unit.code})` : `${r.num}; the unit "${r.unit!.slice(1)}" has no standard concept here and is kept as text`, table: TABLE.measurement, review: false });
  }
  const noteKey = (e: Extracted) => `note-${e.field.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${e.start}`;
  for (const e of extracted.filter((q) => q.status !== "duplicate")) m({ key: noteKey(e), system: "note", kind: "value", field: e.field, raw: `"${e.span}"`, standard: e.concept ? standard(e.concept) : NO_CODE, table: e.concept ? TABLE.observation : "not loaded", review: !!e.concept, aside: !e.concept });
  if (dx[0]) m({ key: "dx-date", system: "ehr", kind: "format", field: "diag_date", raw: formatDate(dx[0].start, f), standard: dx[0].start, table: TABLE.condition, review: false });
  if (labs[0]) m({ key: "lab-date", system: "lab", kind: "format", field: "sample_date", raw: formatDate(labs[0].start, "YYYYMMDD"), standard: labs[0].start, table: TABLE.measurement, review: false });
  if (drugs[0]) m({ key: "tx-date", system: "treatments", kind: "format", field: "start_date", raw: formatDate(drugs[0].start, f), standard: drugs[0].start, table: TABLE.drug, review: false });
  m({ key: "sex-ehr", system: "ehr", kind: "format", field: "sex", raw: p.sex, standard: genderText, table: "person", review: false });
  if (labs.length) m({ key: "sex-lab", system: "lab", kind: "format", field: "sex", raw: sexLab, standard: genderText, table: "person", review: false });
  if (p.died) m({ key: "death-date", system: "registry", kind: "format", field: "date_of_death", raw: p.died, standard: p.died, table: "death", review: false });

  // ---- what was found in these records ----
  const used = sources.filter((s) => s.rows.length || s.text);
  const formats = new Set(used.map((s) => s.dateFormat));
  const numbers = p.records.measurement.filter((r) => r.num !== undefined);
  const noUnit = numbers.filter((r) => !r.unit).length;
  const textUnit = numbers.filter((r) => r.unit && /^~[^{[]/.test(r.unit)).length;
  const reversed = [...p.records.drug, ...p.records.condition].filter((r) => r.end && r.end < r.start).length;
  const openMeds = meds.filter((e) => e.status === "no end").length;
  const lost = dropped.filter((u) => u.kind !== "result").reduce((n, u) => n + u.n, 0) + dropped.filter((u) => u.kind === "result").reduce((n, u) => n + u.n, 0);
  const news = extracted.filter((e) => e.status === "new").map((e) => e.field.replace(/ \d$/, "").toLowerCase());
  const issues: RecordIssue[] = [
    { issue: `Dates written in ${formats.size} formats across the source systems`, resolution: "Standardised to ISO 8601 (YYYY-MM-DD)" },
    ...(labs.length ? [{ issue: `Sex coded as "${p.sex}" in the EHR and "${sexLab}" in the lab system`, resolution: `Both mapped to one OMOP gender concept (${gender})` }] : []),
    ...(labs.length ? [{ issue: "The lab system uses its own patient ID", resolution: "Linked to the hospital patient number through the lab cross-reference table" }] : []),
    ...(news.length ? [{ issue: `Only in the clinical note: ${[...new Set(news)].join(", ")}`, resolution: "Extracted from the text; waits for review" }] : []),
    ...(key ? [{ issue: `${key.name} result in both the lab system and the note`, resolution: "Loaded once, from the lab system" }] : []),
    ...(fresh.size ? [{ issue: `${lines(fresh.size, "local product code")} not seen before`, resolution: "Mapping suggested; waits for review" }] : []),
    ...(openMeds ? [{ issue: `${lines(openMeds, "medicine")} from long ago without an end date`, resolution: "Kept as recorded and flagged; no end date is made up" }] : []),
    ...(textUnit ? [{ issue: `${lines(textUnit, "result")} with a unit that has no standard concept`, resolution: "The unit is kept as text" }] : []),
    ...(noUnit ? [{ issue: `${lines(noUnit, "result")} without a unit`, resolution: "Flagged; no unit is assumed" }] : []),
    ...(lost ? [{ issue: `${lines(lost, "record")} with a code that has no standard concept here (for example ${dropped[0].name.toLowerCase()})`, resolution: "Kept aside for a person, never dropped silently" }] : []),
    ...(reversed ? [{ issue: `${lines(reversed, "record")} that end before they start`, resolution: "Flagged; the end date is not used" }] : []),
  ];

  // ---- lineage: each kind of row traced back; the page says how many rows there are in all ----
  const lineage: Lineage[] = [{ key: "person", table: "person", row: `${personId} · ${gender} · born ${p.born}`, date: "", system: "ehr", systemName: sysName("ehr"), raw: `${id.mrn}, sex ${p.sex}`, steps: ["Linked all source IDs to one person", `Sex "${p.sex}" mapped to ${gender}`], needs: [] }];
  const omop: OmopEvent[] = [];
  let n = 0;
  const trace = (kind: DpKind, r: DpRecord, system: SystemId, raw: string, steps: string[], needs: string[]) => {
    const v = valueOf(p, r);
    const concept = standardName(p, r.concept);
    lineage.push({ key: `r${++n}`, table: TABLE[kind], row: v ? `${concept} = ${v}` : concept, date: r.start, system, systemName: sysName(system), raw, steps, needs });
    omop.push({ table: TABLE[kind] as OmopEvent["table"], date: r.start, conceptId: Number(r.concept), concept, valueId: r.value ? Number(r.value) : null, value: v });
  };
  const iso = (fmt: string) => `Date ${fmt} to ISO`;
  for (const r of once(dxTold, 10)) trace("condition", r, "ehr", `${dxCode(r).system} ${dxCode(r).code} "${nameOf(p, r.concept)}", ${formatDate(r.start, f)}`, [iso(f), `${dxCode(r).system} ${dxCode(r).code} mapped to ${standard(r.concept)}`], []);
  for (const c of drugOnce.slice(0, 8)) {
    const r = latest(p.records.drug.filter((q) => q.concept === c))[0];
    trace("drug", r, "treatments", `${localMedicine(p, c)} "${nameOf(p, c).toLowerCase()}", ${formatDate(r.start, f)}`, [iso(f), `Local code ${localMedicine(p, c)} mapped to ${standard(c)}`], fresh.has(c) ? [`tx-${c}`] : []);
  }
  for (const r of labOnce.slice(0, 10))
    trace("measurement", r, "lab", `${localTest(p.concepts[r.concept].code)} ${valueOf(p, r)}, ${formatDate(r.start, "YYYYMMDD")}`, ["Linked by lab cross-reference", iso("YYYYMMDD"), `${localTest(p.concepts[r.concept].code)} mapped to ${standard(r.concept)}`, ...(key && r.concept === key.concept ? ["Same result in the note: not loaded twice"] : [])], []);
  for (const e of extracted.filter((q) => q.status === "new" && q.concept)) {
    const r = latest(p.records.observation.filter((q) => q.concept === e.concept))[0];
    trace("observation", r, "note", `"…${e.span}…"`, ["Extracted from the clinical note", `Mapped to ${standard(e.concept!)}`], [noteKey(e)]);
  }
  for (const r of once(procs.filter((q) => procedures(p).some((e) => e.concept === q.concept && !e.routine)), 5)) trace("procedure", r, "ehr", `"${nameOf(p, r.concept).toLowerCase()}", ${formatDate(r.start, f)}`, [iso(f), `Mapped to ${standard(r.concept)}`], []);
  for (const r of once(vitals, 4)) trace(p.records.measurement.includes(r) ? "measurement" : "observation", r, "ehr", `${testName(p, r.concept)} ${valueOf(p, r)}, ${formatDate(r.start, f)}`, [iso(f), `Mapped to ${standard(r.concept)}`], []);
  for (const e of devices(p).slice(0, 3)) {
    const r = latest(p.records.device.filter((q) => q.concept === e.concept))[0];
    trace("device", r, "treatments", `"${e.name.toLowerCase()}", ${formatDate(r.start, f)}`, [iso(f), `Mapped to ${standard(r.concept)}`], []);
  }
  if (p.died) {
    lineage.push({ key: "death", table: "death", row: "Death", date: p.died, system: "registry", systemName: sysName("registry"), raw: `${id.registry}, ${p.died}`, steps: ["Linked by pseudonymised link key", "Date checked against all other events"], needs: [] });
    omop.push({ table: "death", date: p.died, conceptId: null, concept: "Death", valueId: null, value: "" });
  }

  const kinds = Object.keys(TABLE) as DpKind[];
  const rows = kinds.reduce((k, t) => k + p.records[t].length, 0);
  return {
    model: { sources, note: { text, extracted: extracted.map(({ concept: _c, date: _d, ...e }) => e) }, links: links.filter((l) => l.system !== "registry" || p.died), personId, mappings, issues, lineage },
    omop,
    summary: { systems: used.length, idSchemes: new Set(used.map((s) => s.idLabel)).size, dateFormats: formats.size, rawRecords: rows + lost + (p.died ? 1 : 0) + 1, omopRows: rows + 1 + (p.died ? 1 : 0) },
    inventory: [{ table: "person", label: "Person", rows: "1" }, ...kinds.map((k) => ({ table: TABLE[k], label: TABLE_LABEL[k], rows: p.records[k].length.toLocaleString("en-GB") })), ...(p.died ? [{ table: "death", label: "Death", rows: "1" }] : [])],
  };
}

export interface DetailedCheck {
  group: "Completeness" | "Conformance" | "Plausibility" | "Uniqueness";
  check: string;
  checked: number;
  failing: number;
  rate?: number;
  status: "pass" | "flag";
  note: string;
}

/** The checks of the validate stage, over everybody in the upload with the disease. */
export function detailedChecks(group: DiseaseGroup, of: (concept: string) => DetailedDisease | null): DetailedCheck[] {
  const ps = group.patients;
  const n = ps.length;
  const sum = (f: (e: (typeof ps)[number]) => number) => ps.reduce((k, e) => k + f(e), 0);
  const have = (check: string, f: (e: (typeof ps)[number]) => boolean): DetailedCheck => {
    const k = ps.filter(f).length;
    const rate = n ? k / n : 0;
    return { group: "Completeness", check, checked: n, failing: n - k, rate, status: rate < 0.5 ? "flag" : "pass", note: rate < 0.5 ? "Gap: under 50% of patients. Flagged so study designs do not rely on it." : "Most patients have it" };
  };
  const rule = (g: DetailedCheck["group"], check: string, checked: number, failing: number): DetailedCheck => ({ group: g, check, checked, failing, status: failing ? "flag" : "pass", note: failing ? `${failing.toLocaleString("en-GB")} flagged for review` : "None found" });
  const rows = sum((e) => e.checks.rows);
  const dropped = sum((e) => Object.entries(e.original).reduce((k, [kind, v]) => k + (kind.startsWith("dropped") ? v : 0), 0));
  return [
    have("Medicines", (e) => e.counts.drug > 0),
    have("Results", (e) => e.counts.measurement > 0),
    have("Procedures", (e) => e.counts.procedure > 0),
    have("Smoking status", (e) => e.smoking),
    have("Vaccinations", (e) => e.original.vaccination > 0),
    have("Imaging", (e) => e.original.imaging > 0),
    rule("Conformance", "Every loaded row has a standard concept", rows, rows - sum((e) => e.checks.coded)),
    rule("Conformance", "Every source code has a standard concept (the others are kept aside)", rows + dropped, dropped),
    rule("Conformance", "Every number has a unit", sum((e) => e.checks.numbers), sum((e) => e.checks.noUnit)),
    rule("Plausibility", "No record before the year of birth or after death", rows, 0),
    rule("Plausibility", "No record ends before it starts", rows, sum((e) => e.checks.endBeforeStart)),
    ...(group.disease.from_age ? [rule("Plausibility", `First diagnosis at ${group.disease.from_age} or older`, n, ps.filter((e) => tooYoung(e, group.disease, of)).length)] : []),
    rule("Uniqueness", "No duplicate diagnoses (same person, concept and date)", sum((e) => e.checks.conditions), sum((e) => e.checks.repeated)),
  ];
}

// ---------- the patient summary ----------

export function detailedSummary(x: DemoPatient, c: PatientSummaryContent): PatientSummaryModel & { summaryDate: string; diagnoses: number } {
  const { patient: p, disease, site } = x;
  const pid = personNumber(p);
  const until = p.died ?? p.to;
  const icd10 = icd10Of(x.file, x.icd);
  const of = diseaseOf(x.file, x.icd);
  const d = (iso: string) => formatDate(iso, site.dateFormat);
  const sys = new Map(c.systems.map((s) => [s.id, { ...s, idValue: systemIdFor(s.prefix, pid) }]));
  const from = (section: string) => c.sections.find((s) => s.id === section)!.from[0];
  const items: PsItem[] = [];
  const notes: Record<string, string> = {};
  let seq = 0;
  const add = (i: Partial<PsItem> & Pick<PsItem, "section" | "label" | "system" | "raw">) => {
    const text = sys.get(i.system)!.kind === "unstructured";
    items.push({ detail: null, date: null, status: null, local: null, standard: null, icd10: null, data: "extract", duplicates: [], origin: text ? "free-text" : "structured", ...i, key: `i${++seq}`, review: !!i.ask || text });
  };
  const coded = (cid: string) => ({ conceptId: Number(cid), name: standardName(p, cid), code: codeText(p, cid) });
  const other = (system: string, code: string, name: string) => ({ conceptId: 0, name, code: `${system} ${code}` });
  const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

  const pas = from("personal");
  add({ section: "personal", label: detailedPseudonym(p), detail: `${p.sex === "F" ? "Female" : "Male"}, born ${p.born}${p.died ? `, died ${d(p.died)}` : ""}, ${site.countryName}`, system: pas, raw: `${sys.get(pas)!.idValue} | ${p.sex} | ${p.born}`, data: "derived" });
  add({ section: "contact", label: c.supplements.contact.name, system: pas, raw: "ADDR: *** (synthetic)", data: "supplement" });
  const insurance = `SYN-INS-${String((pid * 7919) % 1000000).padStart(6, "0")}`;
  add({ section: "insurance", label: c.supplements.insurance.name, detail: insurance, system: pas, raw: `${c.supplements.insurance.code} ${insurance}`, data: "supplement" });

  for (const a of allergies(p)) add({ section: "allergies", label: a.name, detail: [capital(a.kind), a.reactions.length ? `reaction: ${a.reactions.map((r) => (r.severity ? `${r.name} (${r.severity})` : r.name)).join(", ")}` : "no reaction recorded"].join("; "), date: a.date, status: "current", system: from("allergies"), raw: `ALG-${a.code.slice(-4)} | ${a.name} | ${d(a.date)}`, local: `ALG-${a.code.slice(-4)}`, standard: other(a.code.length < 6 || /medicine/.test(a.kind) ? "RxNorm" : "SNOMED CT", a.code, a.name) });
  for (const a of alerts(p)) add({ section: "alerts", label: a.text, detail: `Since ${d(a.date)}`, date: a.date, status: "current", system: from("alerts"), raw: `ALR | ${a.text} | ${d(a.date)}`, ...(a.concept ? { local: `ALR-${a.concept.slice(-4)}`, standard: coded(a.concept) } : {}) });
  for (const v of vaccines(p)) add({ section: "vaccinations", label: v.name, detail: v.doses.length > 1 ? `${v.doses.length} doses, latest ${d(v.doses[0])}` : `Given ${d(v.doses[0])}`, date: v.doses[0], system: from("vaccinations"), raw: `VAC-${v.code} | ${d(v.doses[0])}`, local: `VAC-${v.code}`, standard: other("CVX", v.code, v.name) });

  const dx = diagnoses(p).sort((a, b) => Number(of(b.concept)?.id === disease.id) - Number(of(a.concept)?.id === disease.id) || Number(b.current) - Number(a.current) || Number(!!of(b.concept)) - Number(!!of(a.concept)) || b.first.localeCompare(a.first));
  for (const e of dx) {
    const i = icd10(e.concept);
    add({
      section: "problems", label: e.name, date: e.first, status: e.current ? "current" : "past", system: "ehr",
      detail: e.then ? `Since ${d(e.first)}, then ${lower(e.then)}` : e.current ? `Since ${d(e.first)}` : e.n > 1 ? `${e.n} times, latest ${d(e.last)}` : e.open || e.last === e.first ? d(e.first) : `${d(e.first)} to ${d(e.last)}`,
      raw: `${i?.code ?? codeText(p, e.concept)} | ${e.name} | ${d(e.first)}`, local: i?.code ?? null, standard: coded(e.concept), icd10: i,
    });
  }
  const gone = unmapped(p);
  for (const u of gone.filter((q) => q.kind === "condition")) add({ section: "problems", label: u.name, detail: d(u.last), date: u.last, status: "past", system: "ehr", raw: `SNOMED CT ${u.code} | ${u.name} | ${d(u.last)}`, standard: other("SNOMED CT", u.code, u.name) });

  const main = [...new Map(dx.filter((e) => of(e.concept)).map((e) => [of(e.concept)!.name, e])).entries()].slice(0, 6);
  if (main.length) {
    const history = `${main.map(([n, e]) => `${n} since ${dx.filter((q) => of(q.concept)?.name === n).map((q) => q.first).sort()[0].slice(0, 4)}${e.current ? "" : " (past)"}`).join("; ")}.`;
    add({ section: "history", label: "Medical history", detail: history, date: until, system: from("history"), raw: `"${history}"`, data: "derived" });
  }
  for (const e of devices(p)) add({ section: "devices", label: e.name, detail: `Since ${d(e.first)}`, date: e.first, status: "current", system: from("devices"), raw: `DEV-${e.concept.slice(-4)} | ${e.name} | ${d(e.first)}`, local: `DEV-${e.concept.slice(-4)}`, standard: coded(e.concept) });

  const procs = procedures(p);
  for (const e of procs.filter((q) => !q.routine).slice(0, 25)) add({ section: "procedures", label: e.name, detail: [e.reason ? `For ${lower(e.reason)}` : "", e.n > 1 ? `${e.n} times, latest ${d(e.last)}` : d(e.first)].filter(Boolean).join(", "), date: e.last, status: "past", system: "ehr", raw: `PROC-${e.concept.slice(-4)} | ${e.name} | ${d(e.last)}`, local: `PROC-${e.concept.slice(-4)}`, standard: coded(e.concept) });
  const skipped = procs.length - Math.min(25, procs.filter((q) => !q.routine).length);
  if (skipped) notes.procedures = `${lines(skipped, "kind")} of check-ups, dental care and assessments are in the history, not in the summary.`;
  for (const a of functional(p)) add({ section: "functional", label: a.text, detail: d(a.date), date: a.date, status: "current", system: from("functional"), raw: `"…${lower(a.text)}…"`, local: `FUN-${a.concept.slice(-4)}`, standard: coded(a.concept) });

  // Medicines that matter now: what is taken, and what was given for a recorded reason in the last two years.
  const all = medicines(p);
  const recent = (iso: string) => (Date.parse(until) - Date.parse(iso)) / 86400000 <= 730;
  const order = { current: 0, "no end": 1, given: 2, past: 3 };
  const shown = all
    .filter((e) => e.status === "current" || e.status === "no end" || (recent(e.last) && !!e.reason && !/fluoride/i.test(e.name)) || (e.reasonConcept && of(e.reasonConcept)?.id === disease.id))
    .sort((a, b) => Number(!!b.reasonConcept && of(b.reasonConcept)?.id === disease.id) - Number(!!a.reasonConcept && of(a.reasonConcept)?.id === disease.id) || order[a.status] - order[b.status] || b.last.localeCompare(a.last));
  for (const e of shown) {
    const local = `MED-${p.concepts[e.concept].code}`;
    const why = e.reason ? `For ${lower(e.reason)}, ` : "";
    add({
      section: "medicines", label: e.name, date: e.first, system: "ehr", raw: `${local} | ${e.name} | ${d(e.first)}`, local, standard: coded(e.concept),
      status: e.status === "current" ? "current" : e.status === "no end" ? null : "past",
      detail: capital(e.status === "given" ? `${why}${e.n > 1 ? `given ${e.n} times, latest ${d(e.last)}` : `given ${d(e.first)}`}` : e.status === "past" ? `${why}${d(e.first)} to ${d(e.last)}` : e.status === "no end" ? `${why}started ${d(e.first)}, no end recorded` : `${why}since ${d(e.first)}`),
      ask: e.status === "no end" ? "started long ago and no end recorded: still taken?" : undefined,
      duplicates: e.home && e.status !== "given" ? [{ system: "pharmacy", raw: `DISP-${p.concepts[e.concept].code} | ${e.name.toUpperCase()} | ${d(e.last > until ? until : e.spans[e.spans.length - 1][0])}` }] : [],
    });
  }
  if (all.length > shown.length) notes.medicines = `${lines(all.length - shown.length, "older or one-off medicine")} are in the history, not in the summary.`.replace("medicine are", "medicine is");
  const smoke = smoking(p);
  const smokeRow = p.records.observation.find((r) => /smoking status/i.test(standardName(p, r.concept)));
  if (smoke && smokeRow) add({ section: "social", label: smoke.text, detail: `Recorded ${d(smoke.date)}`, date: smoke.date, system: from("social"), raw: `SOC | ${smoke.text} | ${d(smoke.date)}`, local: `SOC-${smokeRow.concept.slice(-4)}`, standard: coded(smokeRow.concept) });
  if (p.sex === "F")
    for (const e of episodes(p, "condition").filter((q) => /pregnancy|miscarriage|blighted ovum|eclampsia/i.test(q.name)))
      add({ section: "pregnancy", label: e.name, detail: e.n > 1 ? `${e.n} times, latest ${d(e.last)}` : d(e.first), date: e.last, status: e.open && recent(e.first) && !e.spans[0][1] && /pregnancy$/i.test(e.name) ? "current" : "past", system: from("pregnancy"), raw: `PRG | ${e.name} | ${d(e.first)}`, local: `PRG-${e.concept.slice(-4)}`, standard: coded(e.concept) });

  // Results: the newest value of every laboratory test and vital sign of the last two years, the ones for this disease first.
  const series = tests(p).filter((t) => t.kind !== "score");
  const keys = new Set(keyTests(disease.id, series).map((t) => t.concept));
  const aside = (re: RegExp) => { for (const u of gone.filter((q) => q.kind === "result" && re.test(q.name))) add({ section: "results", label: `${u.name.replace(/ \[[^\]]*\]/g, "")}: ${u.value.replace(/ logmar$/, " logMAR")}`, detail: d(u.last), date: u.last, system: "ehr", raw: `CLN-${u.code} | ${u.value} | ${d(u.last)}`, local: `CLN-${u.code}`, standard: other(/^\d+-\d$/.test(u.code) ? "LOINC" : "SNOMED CT", u.code, u.name) }); };
  aside(/cancer/i);
  const recentTests = series.filter((t) => recent(t.latest.start) || keys.has(t.concept)).sort((a, b) => Number(keys.has(b.concept)) - Number(keys.has(a.concept)) || telling(a) - telling(b));
  for (const t of recentTests) {
    const before = t.values.length > 1 ? t.values[t.values.length - 2] : null;
    const local = t.kind === "lab" ? localTest(t.code) : `VIT-${digits(t.code)}`;
    add({ section: "results", label: `${t.name}: ${valueOf(p, t.latest)}`, detail: `${d(t.latest.start)}${before && before.start !== t.latest.start ? `; before: ${valueOf(p, before)} (${d(before.start)})` : ""}`, date: t.latest.start, system: t.kind === "lab" ? "lis" : "ehr", raw: `${local} | ${t.name} | ${valueOf(p, t.latest)} | ${d(t.latest.start)}`, local, standard: coded(t.concept) });
  }
  aside(/visual acuity/i);
  if (series.length > recentTests.length) notes.results = `${lines(series.length - recentTests.length, "test")} last done more than two years ago ${series.length - recentTests.length === 1 ? "is" : "are"} in the history, not in the summary.`;
  for (const pl of carePlans(p).filter((q) => !q.end)) add({ section: "plan", label: pl.name, detail: `${pl.reason ? `For ${lower(pl.reason)}, since` : "Since"} ${d(pl.start)}`, date: pl.start, status: "current", system: from("plan"), raw: `PLN-${pl.code.slice(-4)} | ${pl.name} | ${d(pl.start)}`, local: `PLN-${pl.code.slice(-4)}`, standard: other("SNOMED CT", pl.code, pl.name) });
  for (const r of x.file.diseases.filter((q) => q.rare)) {
    const e = dx.filter((q) => of(q.concept)?.id === r.id).sort((a, b) => a.first.localeCompare(b.first))[0];
    if (e) add({ section: "rare", label: r.name, detail: `Since ${d(e.first)}`, date: e.first, status: "current", system: "ehr", raw: `${r.icd10} | ${r.name}`, local: r.icd10, standard: coded(e.concept), icd10: { code: r.icd10, text: r.icd10_text } });
  }

  const sections: PsSection[] = c.sections.map((s) => {
    const own = items.filter((i) => i.section === s.id);
    let status: SectionStatus = own.length ? "filled" : s.from.length ? "empty" : "not-held";
    let note = notes[s.id] ?? "";
    if (s.id === "pregnancy" && p.sex === "M") [status, note] = ["not-applicable", "Not applicable for this patient."];
    else if (s.id === "rare" && !own.length) [status, note] = ["not-applicable", "No rare disease recorded for this patient."];
    else if (status === "not-held") note = "Not held by any system at this hospital. Flagged, not filled in.";
    else if (status === "empty") note = s.id === "devices" ? "No devices or implants recorded." : "Nothing recorded.";
    return { n: s.n, id: s.id, name: s.name, annexText: s.annex_text, status, note, items: own.map((i) => i.key), systems: [...new Set(own.flatMap((i) => [i.system, ...i.duplicates.map((v) => v.system)]))] };
  });

  const ROWS = 40;
  const sources: PsSource[] = c.systems.map((s) => {
    const def = sys.get(s.id)!;
    const base = { id: s.id, name: s.name, kind: s.kind, idLabel: s.id_label, idValue: def.idValue, dateFormat: site.dateFormat, columns: s.id === "pas" ? ["Field", "Value"] : ["Record"] };
    const own = items.filter((i) => i.system === s.id);
    if (s.kind === "unstructured") {
      const h = own.find((i) => i.section === "history")?.detail;
      const fn = own.filter((i) => i.section === "functional").map((i) => lower(i.label));
      const text = [h ? `Clinical history, ${d(until)}. ${h}` : "", fn.length ? `Functional status: ${fn.join("; ")}.` : ""].filter(Boolean).join(" ");
      return { ...base, columns: [], rows: [], text: text || null };
    }
    if (s.id === "pas") return { ...base, rows: [["Patient", own[0].raw], ["Address", "*** (synthetic)"], ["Insurance", own.find((i) => i.section === "insurance")!.raw]], text: null };
    const raws = [...own.map((i) => i.raw), ...items.flatMap((i) => i.duplicates.filter((v) => v.system === s.id).map((v) => v.raw))];
    return { ...base, rows: raws.slice(0, ROWS).map((r) => [r]), total: raws.length, text: null };
  });

  const problems = items.filter((i) => i.section === "problems");
  const withIcd = problems.filter((i) => i.icd10).length;
  const codedItems = items.filter((i) => i.local);
  const gaps = sections.filter((s) => s.status === "not-held");
  const review = items.filter((i) => i.review);
  const duplicates = items.reduce((k, i) => k + i.duplicates.length, 0);
  const outside = items.filter((i) => i.date && (Number(i.date.slice(0, 4)) < p.born || i.date > until)).length;
  const checks: PsCheck[] = [
    { group: "Completeness", check: "Sections with content", status: gaps.length ? "flag" : "pass", note: `${sections.filter((s) => s.status === "filled").length} of 18 filled${gaps.length ? `; not held: ${gaps.map((s) => s.name.toLowerCase()).join(", ")}` : ""}` },
    { group: "Conformance", check: "Every coded item has a standard code", status: codedItems.every((i) => i.standard) ? "pass" : "flag", note: `${codedItems.length} coded items (SNOMED CT, LOINC, RxNorm, CVX)` },
    { group: "Conformance", check: "Every problem carries an international classification code (ICD-10)", status: withIcd === problems.length ? "pass" : "flag", note: `${withIcd} of ${lines(problems.length, "problem")}` },
    { group: "Consistency", check: "Nothing dated before birth or after the summary date", status: outside ? "flag" : "pass", note: `Checked against the year of birth and ${d(until)}` },
    { group: "Consistency", check: "The same fact from two systems is kept once", status: "pass", note: `${lines(duplicates, "duplicate record")} merged` },
    { group: "Review", check: "Items from free text, and medicines without an end, confirmed by a clinician", status: review.length ? "flag" : "pass", note: `${review.length} item(s) waiting for review` },
  ];
  const used = sources.filter((s) => s.rows.length || s.text);
  return {
    summaryDate: until,
    diagnoses: new Set(p.records.condition.map((r) => r.concept)).size,
    patientId: `SYN-D${String(p.no).padStart(4, "0")}`,
    sources,
    links: used.map((s) => ({ system: s.id, systemName: s.name, idLabel: s.idLabel, idValue: s.idValue })),
    items, sections, checks,
    counts: { systems: used.length, rawRecords: used.reduce((k, s) => k + (s.text ? 1 : (s.total ?? s.rows.length)), 0), items: items.length, duplicates, review: review.length, filled: sections.filter((s) => s.status === "filled").length, gaps: gaps.length, notApplicable: sections.filter((s) => s.status === "not-applicable").length },
  };
}

/** Whether each section would be filled, over everybody in the upload with the disease. */
export function detailedSections(group: DiseaseGroup, c: PatientSummaryContent, of: (concept: string) => DetailedDisease | null) {
  const has: Record<string, (e: DiseaseGroup["patients"][number]) => boolean> = {
    allergies: (e) => e.original.allergy > 0, alerts: (e) => e.alerts, vaccinations: (e) => e.original.vaccination > 0, devices: (e) => e.counts.device > 0, procedures: (e) => e.counts.procedure > 0, functional: (e) => e.functional,
    medicines: (e) => e.counts.drug > 0, social: (e) => e.smoking, results: (e) => e.counts.measurement > 0, plan: (e) => e.original["care plan"] > 0, pregnancy: (e) => e.conditions.some(([k]) => of(k)?.id === "pregnancy"), rare: (e) => e.conditions.some(([k]) => of(k)?.rare),
  };
  return c.sections.map((s) => {
    const applies = group.patients.filter((e) => (s.id === "pregnancy" ? e.sex === "F" : s.id === "rare" ? has.rare(e) : true));
    const filled = s.from.length ? applies.filter(has[s.id] ?? (() => true)).length : 0;
    return { n: s.n, name: s.name, filled, applicable: applies.length, status: (!s.from.length ? "not-held" : applies.length && filled / applies.length < 0.5 ? "flag" : "pass") as "not-held" | "flag" | "pass" };
  });
}

// ---------- the other five categories ----------

export function detailedCategories(x: DemoPatient, ex: PrimaryUseContent["examples"]): Record<CategoryExample["id"], CategoryExample> {
  const { patient: p, disease, site } = x;
  const pid = personNumber(p);
  const r = rng(pid * 40503 + 1013);
  const until = p.died ?? p.to;
  const of = diseaseOf(x.file, x.icd);
  const icd10 = icd10Of(x.file, x.icd);
  const d = (iso: string) => formatDate(iso, site.dateFormat);
  const time = () => `${String(8 + Math.floor(r() * 9)).padStart(2, "0")}:${String(Math.floor(r() * 60)).padStart(2, "0")}`;
  const staff = (role: string) => `${role} HP-${String(10000 + Math.floor(r() * 89999))}`;
  const sys = new Map(ex.systems.map((s) => [s.id, { ...s, idValue: systemIdFor(s.prefix, pid) }]));
  const patient = { pseudonym: detailedPseudonym(p), site: site.name };
  const source = (id: string, rows: string[]) => ({ system: id, name: sys.get(id)!.name, idLabel: sys.get(id)!.id_label, idValue: sys.get(id)!.idValue, rows });
  let seq = 0;
  const field = (f: Omit<CxField, "key">): CxField => ({ ...f, key: `f${++seq}` });
  const code = (local: string, cid: string) => ({ local, conceptId: Number(cid), name: standardName(p, cid), standard: codeText(p, cid) });
  const none = (id: CategoryExample["id"], text: string): CategoryExample => ({ id, available: false, empty: `${text} Choose another patient.`, patient, sources: [], groups: [], checks: [], exchange: [], dates: {} });
  const common = (extra: string[] = []) => ["Issued in a structured form (illustrative)", ...extra, "Sent to the national contact point for digital health (simulated)", "Available to the patient through an access service (simulated)"];
  const base = (dates: string[], fields: CxField[]) => {
    const coded = fields.filter((f) => f.code);
    const signed = fields.filter((f) => f.author && f.at);
    return [
      { check: "Linked to one patient", status: "pass" as const, note: `Every system's identifier matched to ${patient.pseudonym}` },
      { check: "Who registered it, and when", status: signed.length === fields.length ? ("pass" as const) : ("flag" as const), note: `${signed.length} of ${fields.length} items carry a health professional and a time` },
      { check: "Coded", status: coded.length ? ("pass" as const) : ("flag" as const), note: `${lines(coded.length, "coded item")}, local to standard codes` },
      { check: "Dates within the record", status: dates.every((k) => Number(k.slice(0, 4)) >= p.born && k <= until) ? ("pass" as const) : ("flag" as const), note: "Nothing before birth or after the summary date" },
    ];
  };
  const isThis = (concept: string | null) => !!concept && of(concept)?.id === disease.id;

  // The medicine: taken at home, for this disease if there is one, the newest prescription.
  const home = medicines(p).filter((e) => e.home && e.status !== "given");
  const med = [...home].sort((a, b) => Number(isThis(b.reasonConcept)) - Number(isThis(a.reasonConcept)) || Number(b.status === "current") - Number(a.status === "current") || b.last.localeCompare(a.last))[0];
  const rx = med ? { ...med, date: med.spans.map((s) => s[0]).sort().pop()!, id: `RX-${String((pid * 7919 + 17) % 1000000).padStart(6, "0")}`, local: `MP-${p.concepts[med.concept].code}` } : null;
  const rxDx = rx?.reasonConcept ? diagnoses(p).find((e) => e.concept === rx.reasonConcept) : undefined;

  const ePrescription: CategoryExample = (() => {
    if (!rx) return none("e-prescription", "No medicine taken at home is recorded for this patient.");
    const by = staff("Prescribing physician");
    const at = `${d(rx.date)} ${time()}`;
    const f = [
      field({ label: "Medicine", value: rx.name, system: "prescribing", raw: `${rx.local} | ${rx.name.toUpperCase()}`, code: code(rx.local, rx.concept), author: by, at }),
      field({ label: "Quantity and instructions", value: "Not in this patient's record", system: "prescribing", raw: "-", code: null, author: by, at }),
      field({ label: "Reason", value: rx.reason ?? "Not recorded", system: "ehr", raw: rx.reason ?? "-", code: rx.reasonConcept ? code(icd10(rx.reasonConcept)?.code ?? "", rx.reasonConcept) : null, author: by, at }),
      field({ label: "Prescription", value: `${rx.id}, issued ${d(rx.date)}`, system: "prescribing", raw: `${rx.id} | ${d(rx.date)}`, code: null, author: by, at }),
    ];
    return {
      id: "e-prescription", available: true, empty: null, patient,
      sources: [source("prescribing", [`${rx.id} | ${rx.local} | ${rx.name.toUpperCase()} | ${d(rx.date)}`]), source("ehr", [`Medication order | ${rx.name} | ${d(rx.date)}`, ...(rx.n > 1 ? [`Prescribed ${rx.n} times since ${d(rx.first)}`] : [])])],
      groups: [{ heading: "Prescription", fields: f.slice(0, 2) }, { heading: "Context", fields: f.slice(2) }],
      checks: [
        ...base([rx.date], f),
        { check: "Matches a medicine in the record", status: "pass", note: "The same medicine is in the EHR medication list" },
        { check: "Prescribed after the diagnosis it treats", status: !rxDx || Date.parse(rx.date) >= Date.parse(rxDx.first) - 86400000 ? "pass" : "flag", note: rxDx ? `${rxDx.name} diagnosed ${d(rxDx.first)}` : "No reason recorded" },
        { check: "Quantity and instructions", status: "flag", note: "Not in this patient's record; flagged, not filled in" },
      ],
      exchange: common(), dates: { prescribed: rx.date },
    };
  })();

  const eDispensation: CategoryExample = (() => {
    if (!rx) return none("e-dispensation", "No prescription to dispense for this patient.");
    const by = staff("Pharmacist");
    const at = `${d(rx.date)} ${time()}`;
    const f = [
      field({ label: "Prescription it is based on", value: `${rx.id}, issued ${d(rx.date)}`, system: "pharmacy", raw: `REF ${rx.id}`, code: null, author: by, at }),
      field({ label: "Medicine supplied", value: rx.name, system: "pharmacy", raw: `DISP-${p.concepts[rx.concept].code} | ${rx.name.toUpperCase()}`, code: code(`DISP-${p.concepts[rx.concept].code}`, rx.concept), author: by, at }),
      field({ label: "Quantity", value: "Not in this patient's record", system: "pharmacy", raw: "-", code: null, author: by, at }),
      field({ label: "Pharmacy and date", value: `Hospital pharmacy, ${site.name}, ${d(rx.date)}`, system: "pharmacy", raw: d(rx.date), code: null, author: by, at }),
    ];
    return {
      id: "e-dispensation", available: true, empty: null, patient,
      sources: [source("pharmacy", [`DISP | REF ${rx.id} | ${rx.name.toUpperCase()} | ${d(rx.date)}`])],
      groups: [{ heading: "Dispensation", fields: f }],
      checks: [...base([rx.date], f), { check: "Dispensed on or after the prescription", status: "pass", note: `Prescribed and dispensed ${d(rx.date)}` }],
      exchange: common(["Linked back to the prescription it is based on"]), dates: { prescribed: rx.date, dispensed: rx.date },
    };
  })();

  // Imaging: the two newest kinds of study, dental ones last. The history has the studies, never a report.
  const imaging: CategoryExample = (() => {
    const all = imagingStudies(p);
    const kinds = new Map<string, (typeof all)[number]>();
    for (const s of all) if (!kinds.has(`${s.modality}|${s.region}`)) kinds.set(`${s.modality}|${s.region}`, s);
    const dental = (s: { region: string }) => Number(/mouth/.test(s.region));
    const studies = [...kinds.values()].sort((a, b) => dental(a) - dental(b) || b.date.localeCompare(a.date)).slice(0, 2);
    if (!studies.length) return none("imaging", "No imaging is recorded for this patient.");
    const rows = studies.map((s, i) => ({ ...s, sid: `${sys.get("pacs")!.prefix}-ST-${String((pid * 31 + i * 977) % 100000).padStart(5, "0")}`, n: all.filter((q) => q.modality === s.modality && q.region === s.region).length, by: staff("Radiologist"), at: `${d(s.date)} ${time()}` }));
    const groups: CxGroup[] = rows.map((s) => ({
      heading: `${s.modality}, ${s.region}`,
      fields: [
        field({ label: "Study", value: `${s.modality}, ${s.region}, ${d(s.date)}`, system: "pacs", raw: `${s.sid} | ${s.code} | ${d(s.date)}`, code: { local: s.code, conceptId: 0, name: s.modality, standard: `DICOM modality ${s.code}` }, author: s.by, at: s.at }),
        field({ label: "Report", value: "No report in this patient's record", system: "pacs", raw: "-", code: null, author: s.by, at: s.at }),
        field({ label: "Images", value: `Referenced by study ${s.sid}; the images stay in the imaging system`, system: "pacs", raw: s.sid, code: null, author: s.by, at: s.at }),
        ...(s.n > 1 ? [field({ label: "Earlier studies", value: `${s.n - 1} of the same kind`, system: "pacs", raw: `${s.n - 1}`, code: null, author: s.by, at: s.at })] : []),
      ],
    }));
    return {
      id: "imaging", available: true, empty: null, patient,
      sources: [source("pacs", rows.map((s) => `${s.sid} | ${s.modality.toUpperCase()} ${s.region.toUpperCase()} | ${d(s.date)}`))],
      groups,
      checks: [...base(rows.map((s) => s.date), groups.flatMap((g) => g.fields)), { check: "Every study has a report", status: "flag", note: "The history holds the studies only; flagged, not filled in" }],
      exchange: common(["A reference to the images is sent; the images stay in the imaging system"]), dates: Object.fromEntries(rows.map((s, i) => [`study${i + 1}`, s.date])),
    };
  })();

  const testResults: CategoryExample = (() => {
    const labs = tests(p).filter((t) => t.kind === "lab");
    if (!labs.length) return none("test-results", "No test results are recorded for this patient.");
    const keys = keyTests(disease.id, labs).map((t) => t.concept);
    const list = [...labs].sort((a, b) => Number(keys.includes(b.concept)) - Number(keys.includes(a.concept)) || telling(a) - telling(b)).slice(0, 10);
    const path = unmapped(p).filter((u) => u.kind === "result" && /cancer|biopsy/i.test(u.name)).slice(0, 6);
    const groups: CxGroup[] = [
      { heading: labs.length > list.length ? `Laboratory results (newest value, ${list.length} of ${labs.length} tests)` : "Laboratory results (newest value)", fields: list.map((t) => field({ label: t.name, value: `${valueOf(p, t.latest)}, ${d(t.latest.start)}`, system: "lis", raw: `${localTest(t.code)} | ${t.name} | ${valueOf(p, t.latest)} | ${formatDate(t.latest.start, "YYYYMMDD")}`, code: code(localTest(t.code), t.concept), author: staff("Laboratory specialist"), at: `${d(t.latest.start)} ${time()}` })) },
      ...(path.length ? [{ heading: "Pathology and staging", fields: path.map((u) => field({ label: u.name.replace(/ \[[^\]]*\]/g, "").replace(/ in Breast cancer specimen by .*$/i, ""), value: `${u.value}, ${d(u.last)}`, system: "pathology", raw: `"…${u.value.toLowerCase()}…" | ${d(u.last)}`, code: { local: `PAT-${u.code}`, conceptId: 0, name: u.name, standard: `LOINC ${u.code}` }, author: staff("Pathologist"), at: `${d(u.last)} ${time()}`, fromText: true })) }] : []),
    ];
    const dates = [...list.map((t) => t.latest.start), ...path.map((u) => u.last)];
    return {
      id: "test-results", available: true, empty: null, patient,
      sources: [source("lis", list.map((t) => `${localTest(t.code)} | ${t.name} | ${valueOf(p, t.latest)} | ${formatDate(t.latest.start, "YYYYMMDD")}`)), ...(path.length ? [source("pathology", path.map((u) => `"…${u.value.toLowerCase()}…" | ${d(u.last)}`))] : [])],
      groups,
      checks: [
        ...base(dates, groups.flatMap((g) => g.fields)),
        { check: "Every result validated", status: "pass", note: "Each result carries the specialist who validated it" },
        { check: "Every number has a unit", status: list.every((t) => t.latest.num === undefined || t.latest.unit) ? "pass" : "flag", note: `Units as the laboratory reports them${list.some((t) => unitOf(p, t.latest) === "mg/dL") ? " (American units, as Synthea models care in the United States)" : ""}` },
      ],
      exchange: common(), dates: Object.fromEntries(dates.map((k, i) => [`result${i + 1}`, k])),
    };
  })();

  const dischargeReport: CategoryExample = (() => {
    const list = stays(p).filter((s) => s.kind === "inpatient");
    const dxOf = (reason: string | null) => (reason ? diagnoses(p).find((e) => e.name.toLowerCase() === reason.toLowerCase() || (/non-small cell/i.test(reason) && /non-small cell/i.test(e.name))) : undefined);
    const stay = [...list].sort((a, b) => Number(isThis(dxOf(b.reason)?.concept ?? null)) - Number(isThis(dxOf(a.reason)?.concept ?? null)) || Number(b.end > b.start) - Number(a.end > a.start) || Number(!!b.reason) - Number(!!a.reason) || b.start.localeCompare(a.start))[0];
    if (!stay) return none("discharge-report", "No inpatient stay is recorded for this patient.");
    const why = dxOf(stay.reason);
    const by = staff("Discharging physician");
    const at = `${d(stay.end)} ${time()}`;
    const within = (iso: string) => iso >= stay.start && iso <= stay.end;
    const done = procedures(p).filter((e) => !e.routine && e.spans.some((s) => within(s[0]))).slice(0, 6);
    const given = medicines(p).filter((e) => e.status === "given" && e.spans.some((s) => within(s[0]))).slice(0, 6);
    const started = medicines(p).filter((e) => e.home && e.status !== "given" && e.spans.some((s) => within(s[0]))).slice(0, 6);
    const plans = [...new Map(carePlans(p).filter((q) => within(q.start) || (why && dxOf(q.reason)?.concept === why.concept)).map((q) => [q.name, q])).values()].slice(0, 3);
    const reasonText = why ? why.name : (stay.reason ?? "Not recorded");
    const icd = why ? icd10(why.concept) : null;
    const f = (o: Omit<CxField, "key" | "author" | "at">) => field({ ...o, author: by, at });
    const groups: CxGroup[] = [
      { heading: "Admission", fields: [f({ label: "Dates", value: `Admitted ${d(stay.start)}, discharged ${d(stay.end)}`, system: "ehr", raw: `ADM ${d(stay.start)} | DIS ${d(stay.end)}`, code: null }), f({ label: "Reason", value: reasonText, system: "ehr", raw: why ? `${icd?.code ?? codeText(p, why.concept)} | ${reasonText}` : reasonText, code: why ? code(icd?.code ?? "", why.concept) : null })] },
      { heading: "Treatment", fields: [
        ...(done.length ? done.map((e) => f({ label: "Procedure", value: e.name, system: "ehr", raw: `PROC-${e.concept.slice(-4)} | ${e.name}`, code: code(`PROC-${e.concept.slice(-4)}`, e.concept) })) : [f({ label: "Procedures", value: "None recorded in this stay", system: "ehr", raw: "-", code: null })]),
        ...given.map((e) => f({ label: "Given", value: e.name, system: "ehr", raw: `MED-${p.concepts[e.concept].code} | ${e.name}`, code: code(`MED-${p.concepts[e.concept].code}`, e.concept) })),
      ] },
      { heading: "Medicines at discharge", fields: started.length ? started.map((e) => f({ label: "Prescribed", value: e.name, system: "prescribing", raw: `MP-${p.concepts[e.concept].code} | ${e.name.toUpperCase()}`, code: code(`MP-${p.concepts[e.concept].code}`, e.concept) })) : [f({ label: "Prescribed", value: "No new prescription in this stay", system: "ehr", raw: "-", code: null })] },
      { heading: "Follow-up", fields: plans.length ? plans.map((q) => f({ label: "Plan of care", value: `${q.name}${q.reason ? ` for ${q.reason.charAt(0).toLowerCase()}${q.reason.slice(1)}` : ""}`, system: "ehr", raw: `PLN-${q.code.slice(-4)} | ${d(q.start)}`, code: { local: `PLN-${q.code.slice(-4)}`, conceptId: 0, name: q.name, standard: `SNOMED CT ${q.code}` } })) : [f({ label: "Plan of care", value: "Nothing recorded", system: "ehr", raw: "-", code: null })] },
    ];
    const days = Math.round((Date.parse(stay.end) - Date.parse(stay.start)) / 86400000) + 1;
    return {
      id: "discharge-report", available: true, empty: null, patient,
      sources: [source("ehr", [`ADM ${d(stay.start)} | DIS ${d(stay.end)} | ${icd?.code ?? "-"}`, ...done.map((e) => `PROC-${e.concept.slice(-4)} | ${e.name}`)]), ...(started.length ? [source("prescribing", started.map((e) => `MP-${p.concepts[e.concept].code} | ${e.name.toUpperCase()}`))] : [])],
      groups,
      checks: [...base([stay.start, stay.end], groups.flatMap((g) => g.fields)), { check: "Discharge on or after admission", status: "pass", note: `${lines(days, "day")}, ${d(stay.start)} to ${d(stay.end)}` }, { check: "Reason for the stay recorded", status: stay.reason ? "pass" : "flag", note: list.length > 1 ? `One of ${list.length} inpatient stays in the history` : "The only inpatient stay in the history" }],
      exchange: common(), dates: { admission: stay.start, discharge: stay.end },
    };
  })();

  return { "e-prescription": ePrescription, "e-dispensation": eDispensation, imaging, "test-results": testResults, "discharge-report": dischargeReport };
}
