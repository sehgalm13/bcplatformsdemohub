/**
 * The patient summary walkthrough model (EHDS Primary use, roadmap): pure functions, no database
 * access (unit-tested).
 *
 * Starting point: one synthetic patient's rows from the extract, across all their diagnoses, plus
 * SYNTHETIC supplementary records (allergies, vaccinations, devices...) generated from the person
 * id, so the same patient always gets the same records. From these we write what each source
 * system of a hospital or a treatment centre would hold, then assemble, code, check and deliver a
 * patient summary in the 18 sections of Annex I. Illustrative only: not a product interface and
 * not the European electronic health record exchange format.
 */
import type { PatientSummaryContent, PsSettingId } from "@demo-hub/content";
import { formatDate, type DateFormat } from "./unify-model";

export interface PsDiagnosis {
  indication: string;
  name: string;
  area: string;
  conceptId: number;
  icd: { code: string; text: string };
  date: string;
  /** The diagnosis the walkthrough was opened for (the treatment centre's specialty). */
  focus: boolean;
}

export interface PsEvent {
  table: "measurement" | "drug_exposure" | "procedure_occurrence";
  date: string;
  conceptId: number;
  concept: string;
  value: string;
  /** Which diagnosis the row belongs to (indication id). */
  indication: string;
}

export interface PsInput {
  content: PatientSummaryContent;
  setting: PsSettingId;
  person: { id: number; sex: "M" | "F"; yearOfBirth: number; countryName: string; site: string; dateFormat: DateFormat };
  /** The date the summary is assembled (the end of the person's observation period). */
  summaryDate: string;
  diagnoses: PsDiagnosis[];
  events: PsEvent[];
}

export type ItemOrigin = "structured" | "free-text" | "patient";
export interface PsItem {
  key: string;
  section: string;
  label: string;
  detail: string | null;
  date: string | null;
  status: "current" | "past" | null;
  system: string;
  /** As stored in the source system: local code, wording and date format. */
  raw: string;
  local: string | null;
  standard: { conceptId: number; name: string } | null;
  icd10: { code: string; text: string } | null;
  data: "extract" | "supplement" | "derived";
  origin: ItemOrigin;
  /** Items from free text, letters and the patient's own answers wait for a clinician. */
  review: boolean;
  /** The same fact held in other systems, loaded once. */
  duplicates: { system: string; raw: string }[];
}

export interface PsSource {
  id: string;
  name: string;
  kind: "structured" | "unstructured";
  idLabel: string;
  idValue: string;
  dateFormat: DateFormat;
  columns: string[];
  rows: string[][];
  text: string | null;
}

export type SectionStatus = "filled" | "empty" | "not-held" | "not-applicable";
export interface PsSection {
  n: number;
  id: string;
  name: string;
  annexText: string;
  status: SectionStatus;
  note: string;
  items: string[];
  systems: string[];
}

export interface PsCheck {
  group: "Completeness" | "Conformance" | "Consistency" | "Review";
  check: string;
  status: "pass" | "flag";
  note: string;
}

export interface PatientSummaryModel {
  patientId: string;
  sources: PsSource[];
  links: { system: string; systemName: string; idLabel: string; idValue: string }[];
  items: PsItem[];
  sections: PsSection[];
  checks: PsCheck[];
  counts: { systems: number; rawRecords: number; items: number; duplicates: number; review: number; filled: number; gaps: number; notApplicable: number };
}

// ---------- deterministic synthetic supplements ----------

/** mulberry32: a small seeded generator, so each synthetic person always gets the same records. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T extends { weight: number }>(r: () => number, list: T[]): T {
  const total = list.reduce((n, x) => n + x.weight, 0);
  let v = r() * total;
  for (const x of list) {
    v -= x.weight;
    if (v < 0) return x;
  }
  return list[list.length - 1];
}

const addDays = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
const addMonths = (iso: string, m: number) => {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCMonth(dt.getUTCMonth() + m);
  return dt.toISOString().slice(0, 10);
};
const clampDate = (iso: string, min: string, max: string) => (iso < min ? min : iso > max ? max : iso);

/** Not medicines: treatment options in the extract that are not a drug given to the patient. */
const NOT_MEDICINES = /^(no systemic therapy|lifestyle only|active surveillance|other or none)$/i;

export interface Supplements {
  birthDate: string;
  allergy: PatientSummaryContent["supplements"]["allergies"][number] & { date: string };
  alert: PatientSummaryContent["supplements"]["alerts"][number] & { date: string };
  vaccinations: { code: string; concept: number; name: string; date: string }[];
  devices: { code: string; concept: number; name: string; date: string }[];
  functional: { code: string; concept: number; name: string; date: string };
  smoking: { code: string; concept: number; name: string; date: string };
  pregnancies: number | null;
  questionnaire: { code: string; concept: number; name: string; date: string }[];
  plans: { code: string; concept: number; name: string; date: string }[];
  insuranceNumber: string;
}

/**
 * Supplementary synthetic records for one person. Coherence rules: nothing before birth or after
 * the summary date; pregnancy history only for women; smoking weighted for lung cancer; an
 * implanted port only where chemotherapy was given (placed before it started); age-based vaccines.
 */
export function supplementsFor(x: Pick<PsInput, "content" | "person" | "summaryDate" | "diagnoses" | "events">): Supplements {
  const s = x.content.supplements;
  const r = rng(x.person.id * 2654435761 + 7919);
  const age = Number(x.summaryDate.slice(0, 4)) - x.person.yearOfBirth;
  const fits = (w?: { min_age?: number }) => !w?.min_age || age >= w.min_age;
  const birthDate = clampDate(addDays(`${x.person.yearOfBirth}-01-01`, Math.floor(r() * 365)), `${x.person.yearOfBirth}-01-01`, `${x.person.yearOfBirth}-12-31`);
  const firstDx = x.diagnoses.map((d) => d.date).sort()[0] ?? x.summaryDate;
  const recorded = (spread: number) => clampDate(addDays(firstDx, Math.floor(r() * spread)), birthDate, x.summaryDate);

  const allergy = { ...pick(r, s.allergies), date: recorded(400) };
  const alert = { ...pick(r, s.alerts.filter((a) => fits(a.when))), date: recorded(600) };

  const vaccinations: Supplements["vaccinations"] = [];
  for (const v of s.vaccinations) {
    if (!fits(v.when)) continue;
    for (let k = 0; k < v.last; k++) {
      // Seasonal vaccines in October of recent years; one-off vaccines within the last ten years.
      const date = v.every_months
        ? `${Number(x.summaryDate.slice(0, 4)) - 1 - k}-10-${String(1 + Math.floor(r() * 28)).padStart(2, "0")}`
        : addDays(x.summaryDate, -Math.floor(r() * 3650));
      if (date > birthDate && date <= x.summaryDate) vaccinations.push({ code: v.code, concept: v.concept, name: v.name, date });
    }
  }
  vaccinations.sort((a, b) => b.date.localeCompare(a.date));

  const devices: Supplements["devices"] = [];
  const chemo = x.events.filter((e) => e.table === "drug_exposure" && /chemo/i.test(e.concept)).sort((a, b) => a.date.localeCompare(b.date))[0];
  for (const d of s.devices) {
    if (d.rule === "chemotherapy") {
      if (chemo) devices.push({ code: d.code, concept: d.concept, name: d.name, date: clampDate(addDays(chemo.date, -7), birthDate, x.summaryDate) });
    } else if (fits(d.when) && r() * 100 < (d.weight ?? 0)) {
      devices.push({ code: d.code, concept: d.concept, name: d.name, date: clampDate(addDays(x.summaryDate, -Math.floor(r() * 3650)), addDays(birthDate, 18 * 365), x.summaryDate) });
    }
  }

  const lung = x.diagnoses.some((d) => d.indication === "nsclc");
  const smokingPick = pick(r, s.smoking.map((v) => ({ ...v, weight: lung ? v.lung_weight : v.weight })));
  const pregnancies = x.person.sex === "F" ? Math.floor(r() * 4) : null;
  const areas = [...new Set(x.diagnoses.map((d) => d.area))];
  const focus = x.diagnoses.find((d) => d.focus) ?? x.diagnoses[0];
  return {
    birthDate,
    allergy,
    alert,
    vaccinations,
    devices,
    functional: { ...pick(r, s.functional), date: addDays(x.summaryDate, -Math.floor(r() * 30)) },
    smoking: { code: smokingPick.code, concept: smokingPick.concept, name: smokingPick.name, date: firstDx },
    pregnancies,
    questionnaire: s.questionnaire.filter((q) => areas.includes(q.area)).map((q) => ({ code: q.code, concept: q.concept, name: q.name, date: addDays(x.summaryDate, -14) })),
    plans: s.plans.filter((p) => p.area === focus?.area).map((p) => ({ code: p.code, concept: p.concept, name: p.name, date: addMonths(x.summaryDate, p.months) })),
    insuranceNumber: `SYN-INS-${String((x.person.id * 7919) % 1000000).padStart(6, "0")}`,
  };
}

// ---------- the walkthrough ----------

function idFor(prefix: string, pid: number, salt: number) {
  return `${prefix}-${String(((pid * 2654435761 + salt * 40503) >>> 0) % 10000000).padStart(7, "0")}`;
}

export function buildPatientSummary(x: PsInput): PatientSummaryModel {
  const c = x.content;
  const setting = c.settings.find((s) => s.id === x.setting)!;
  // Systems that share a prefix share the identifier (the clinical note is part of the EHR).
  const salt = (prefix: string) => [...prefix].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 7);
  const sys = new Map(setting.systems.map((s) => [s.id, { ...s, idValue: idFor(s.prefix, x.person.id, salt(s.prefix)) }]));
  const df = x.person.dateFormat;
  const d = (iso: string | null) => (iso ? formatDate(iso, df) : "");
  const sup = supplementsFor(x);
  const hospital = x.setting === "hospital";
  const focus = x.diagnoses.find((v) => v.focus) ?? x.diagnoses[0];
  const items: PsItem[] = [];
  let seq = 0;
  const add = (p: Omit<PsItem, "key" | "duplicates" | "review" | "origin"> & { origin?: ItemOrigin; duplicates?: PsItem["duplicates"] }) => {
    const sysDef = sys.get(p.system)!;
    const origin: ItemOrigin = p.origin ?? (sysDef.kind === "unstructured" ? "free-text" : "structured");
    items.push({ ...p, key: `i${++seq}`, origin, review: origin !== "structured", duplicates: p.duplicates ?? [] });
  };
  const from = (section: string) => c.sections.find((s) => s.id === section)!.from[x.setting];
  const sexName = x.person.sex === "F" ? "Female" : "Male";
  const summaryYear = Number(x.summaryDate.slice(0, 4));

  // 1-3 Personal details, contact, insurance (administration system).
  const pas = from("personal")[0];
  const pseudonym = `Synthetic patient ${idFor("SYN", x.person.id, 99)}`;
  add({ section: "personal", label: pseudonym, detail: `${sexName}, born ${d(sup.birthDate)}, ${x.person.countryName}`, date: sup.birthDate, status: null, system: pas, raw: `${sys.get(pas)!.idValue} | ${x.person.sex} | ${d(sup.birthDate)}`, local: null, standard: null, icd10: null, data: "derived" });
  add({ section: "contact", label: c.supplements.contact.name, detail: null, date: null, status: null, system: pas, raw: "ADDR: *** (synthetic)", local: null, standard: null, icd10: null, data: "supplement" });
  add({ section: "insurance", label: c.supplements.insurance.name, detail: sup.insuranceNumber, date: null, status: null, system: pas, raw: `${c.supplements.insurance.code} ${sup.insuranceNumber}`, local: c.supplements.insurance.code, standard: { conceptId: c.supplements.insurance.concept, name: c.supplements.insurance.name }, icd10: null, data: "supplement" });

  // 4 Allergies, 5 alerts.
  const al = sup.allergy;
  add({ section: "allergies", label: al.name, detail: al.reaction ? `Reaction: ${al.reaction}` : null, date: al.date, status: al.code === "ALG-NKA" ? null : "current", system: from("allergies")[0], raw: hospital ? `${al.code} | ${al.name} | ${d(al.date)}` : `"…known ${al.code === "ALG-NKA" ? "to have no allergies" : al.name.toLowerCase()}…"`, local: al.code, standard: { conceptId: al.concept, name: al.name }, icd10: null, data: "supplement" });
  add({ section: "alerts", label: sup.alert.name, detail: null, date: sup.alert.date, status: sup.alert.code === "ALR-NON" ? null : "current", system: from("alerts")[0], raw: `${sup.alert.code} | ${sup.alert.name}`, local: sup.alert.code, standard: { conceptId: sup.alert.concept, name: sup.alert.name }, icd10: null, data: "supplement" });

  // 6 Vaccinations (not held at the treatment centre).
  const vac = from("vaccinations")[0];
  if (vac) for (const v of sup.vaccinations) add({ section: "vaccinations", label: v.name, detail: `Given ${d(v.date)}`, date: v.date, status: null, system: vac, raw: `${v.code} | ${d(v.date)}`, local: v.code, standard: { conceptId: v.concept, name: v.name }, icd10: null, data: "supplement" });

  // 7 Problems: every diagnosis in the extract, current, with ICD-10.
  for (const dx of [...x.diagnoses].sort((a, b) => a.date.localeCompare(b.date))) {
    const system = hospital ? "ehr" : dx.focus ? "specialist" : "referral";
    add({ section: "problems", label: dx.name, detail: `Since ${d(dx.date)}`, date: dx.date, status: "current", system, raw: system === "referral" ? `"…${dx.name.toLowerCase()} since ${dx.date.slice(0, 4)}…"` : `${dx.icd.code} | ${dx.icd.text} | ${d(dx.date)}`, local: dx.icd.code, standard: { conceptId: dx.conceptId, name: dx.name }, icd10: dx.icd, data: "extract" });
  }

  // 10 Procedures, 12 medicines, 16 results from the extract.
  const meds = x.events.filter((e) => e.table === "drug_exposure" && !NOT_MEDICINES.test(e.concept));
  for (const e of x.events.filter((v) => v.table === "procedure_occurrence")) {
    const system = hospital ? "ehr" : e.indication === focus.indication ? "specialist" : "referral";
    const dx = x.diagnoses.find((v) => v.indication === e.indication);
    add({ section: "procedures", label: e.concept, detail: dx ? `For ${dx.name.toLowerCase()}` : null, date: e.date, status: "past", system, raw: system === "referral" ? `"…${e.concept.toLowerCase()} in ${e.date.slice(0, 4)}…"` : `PROC-${e.conceptId % 1000} | ${e.concept} | ${d(e.date)}`, local: `PROC-${e.conceptId % 1000}`, standard: { conceptId: e.conceptId, name: e.concept }, icd10: null, data: "extract" });
  }
  for (const e of meds) {
    const dx = x.diagnoses.find((v) => v.indication === e.indication);
    // Oncology regimens are current within 12 months of the summary date; chronic-disease medicines stay current.
    const current = dx && dx.area !== "Oncology" ? true : e.date >= addMonths(x.summaryDate, -12);
    const [primary, second] = hospital ? ["ehr", "pharmacy"] : e.indication === focus.indication ? ["specialist", "eprescription"] : ["eprescription", null];
    const local = `MED-${e.conceptId % 1000}`;
    add({
      section: "medicines",
      label: e.concept,
      detail: `${dx ? `For ${dx.name.toLowerCase()}, ` : ""}started ${d(e.date)}`,
      date: e.date,
      status: current ? "current" : "past",
      system: primary,
      raw: `${local} | ${e.concept} | ${d(e.date)}`,
      local,
      standard: { conceptId: e.conceptId, name: e.concept },
      icd10: null,
      data: "extract",
      duplicates: second ? [{ system: second, raw: `${second === "pharmacy" ? "DISP" : "EPRX"}-${e.conceptId % 1000} | ${e.concept.toUpperCase()} | ${d(addDays(e.date, 1))}` }] : [],
    });
  }
  for (const e of x.events.filter((v) => v.table === "measurement")) {
    const clinical = /^(Tumour stage|Histology|Tumour site|Lauren type)$/.test(e.concept);
    // At a treatment centre, the clinical findings of diagnoses treated elsewhere arrive in the referral letter.
    const system = clinical ? (hospital ? "ehr" : e.indication === focus.indication ? "specialist" : "referral") : hospital ? "lis" : "lab-portal";
    const local = `${clinical ? "CLN" : "LAB"}-${e.conceptId % 1000}`;
    const owner = x.diagnoses.length > 1 ? x.diagnoses.find((v) => v.indication === e.indication) : undefined;
    add({ section: "results", label: `${e.concept}: ${e.value}`, detail: `${owner ? `For ${owner.name.toLowerCase()}, ` : ""}${d(e.date)}`, date: e.date, status: null, system, raw: `${local} | ${e.concept} | ${e.value} | ${d(e.date)}`, local, standard: { conceptId: e.conceptId, name: e.concept }, icd10: null, data: "extract" });
  }

  // 8 History (free text), 9 devices, 11 functional status, 13 social history, 14 pregnancy, 15 patient-provided, 17 plan, 18 rare disease.
  const history = [...x.diagnoses]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((v) => {
      const tx = meds.filter((e) => e.indication === v.indication).map((e) => e.concept.toLowerCase());
      const px = x.events.filter((e) => e.table === "procedure_occurrence" && e.indication === v.indication).map((e) => e.concept.toLowerCase());
      return `${v.name} diagnosed in ${v.date.slice(0, 4)}${[...px, ...tx].length ? `, treated with ${[...px, ...tx].join(" and ")}` : ""}.`;
    })
    .join(" ");
  add({ section: "history", label: "Medical history", detail: history, date: x.summaryDate, status: null, system: from("history")[0], raw: `"${history}"`, local: null, standard: null, icd10: null, data: "derived" });
  for (const v of sup.devices)
    add({ section: "devices", label: v.name, detail: `Since ${d(v.date)}`, date: v.date, status: "current", system: from("devices")[0], raw: hospital ? `${v.code} | ${v.name} | ${d(v.date)}` : `"…${v.name.toLowerCase()} in place…"`, local: v.code, standard: { conceptId: v.concept, name: v.name }, icd10: null, data: "supplement" });
  add({ section: "functional", label: sup.functional.name, detail: null, date: sup.functional.date, status: "current", system: from("functional")[0], raw: hospital ? `"…${sup.functional.name.toLowerCase()}…"` : `${sup.functional.code} | ${d(sup.functional.date)}`, local: sup.functional.code, standard: { conceptId: sup.functional.concept, name: sup.functional.name }, icd10: null, data: "supplement" });
  add({ section: "social", label: sup.smoking.name, detail: null, date: sup.smoking.date, status: "current", system: from("social")[0], raw: `${sup.smoking.code} | ${d(sup.smoking.date)}`, local: sup.smoking.code, standard: { conceptId: sup.smoking.concept, name: sup.smoking.name }, icd10: null, data: "supplement", origin: hospital ? "structured" : "patient" });
  if (sup.pregnancies !== null) {
    const p = c.supplements.pregnancy;
    add({ section: "pregnancy", label: `${p.name}: ${sup.pregnancies}`, detail: null, date: null, status: null, system: from("pregnancy")[0], raw: `${p.code} | ${sup.pregnancies}`, local: p.code, standard: { conceptId: p.concept, name: p.name }, icd10: null, data: "supplement", origin: hospital ? "structured" : "patient" });
  }
  const pp = from("patient-provided")[0];
  if (pp) for (const q of sup.questionnaire) add({ section: "patient-provided", label: q.name, detail: `Reported ${d(q.date)}`, date: q.date, status: null, system: pp, raw: `${q.code} | yes | ${d(q.date)}`, local: q.code, standard: { conceptId: q.concept, name: q.name }, icd10: null, data: "supplement", origin: "patient" });
  for (const p of sup.plans) add({ section: "plan", label: p.name, detail: `Planned for ${d(p.date)}`, date: p.date, status: null, system: from("plan")[0], raw: `${p.code} | ${d(p.date)}`, local: p.code, standard: { conceptId: p.concept, name: p.name }, icd10: null, data: "supplement" });

  // Sections: filled, empty (held but nothing recorded), not held (no system holds it here), not applicable.
  const sections: PsSection[] = c.sections.map((s) => {
    const own = items.filter((i) => i.section === s.id);
    const held = s.from[x.setting];
    let status: SectionStatus = own.length ? "filled" : held.length ? "empty" : "not-held";
    let note = "";
    if (s.id === "pregnancy" && x.person.sex === "M") {
      status = "not-applicable";
      note = "Not applicable for this patient.";
    } else if (s.id === "rare" && !own.length) {
      status = "not-applicable";
      note = "No rare disease recorded for this patient.";
    } else if (status === "not-held") note = `Not held by any system at this ${setting.name.toLowerCase()}. Flagged, not filled in.`;
    else if (status === "empty") note = s.id === "devices" ? "No devices or implants recorded." : "Nothing recorded.";
    return { n: s.n, id: s.id, name: s.name, annexText: s.annex_text, status, note, items: own.map((i) => i.key), systems: [...new Set(own.flatMap((i) => [i.system, ...i.duplicates.map((v) => v.system)]))] };
  });

  // Source systems as each would show them.
  const sources: PsSource[] = setting.systems.map((s) => {
    const own = items.filter((i) => i.system === s.id);
    const dups = items.flatMap((i) => i.duplicates.filter((v) => v.system === s.id).map((v) => ({ ...i, raw: v.raw })));
    const all = [...own, ...dups];
    const def = sys.get(s.id)!;
    if (s.kind === "unstructured")
      return { id: s.id, name: s.name, kind: s.kind, idLabel: s.id_label, idValue: def.idValue, dateFormat: df, columns: [], rows: [], text: unstructuredText(s.id, all, x, d) };
    return {
      id: s.id,
      name: s.name,
      kind: s.kind,
      idLabel: s.id_label,
      idValue: def.idValue,
      dateFormat: df,
      columns: s.id === "pas" ? ["Field", "Value"] : ["Record"],
      rows: s.id === "pas" ? [["Patient", own[0]?.raw ?? ""], ["Address", "*** (synthetic)"], ["Insurance", own.find((i) => i.section === "insurance")?.raw ?? ""]] : all.map((i) => [i.raw]),
      text: null,
    };
  });

  const consistent = items.every((i) => !i.date || i.section === "plan" || (i.date >= sup.birthDate && i.date <= x.summaryDate));
  const plansAfter = items.filter((i) => i.section === "plan").every((i) => !i.date || i.date > x.summaryDate);
  const coded = items.filter((i) => i.local);
  const problems = items.filter((i) => i.section === "problems");
  const gaps = sections.filter((s) => s.status === "not-held");
  const review = items.filter((i) => i.review);
  const duplicates = items.reduce((n, i) => n + i.duplicates.length, 0);
  const checks: PsCheck[] = [
    { group: "Completeness", check: "Sections with content", status: gaps.length ? "flag" : "pass", note: `${sections.filter((s) => s.status === "filled").length} of 18 filled${gaps.length ? `; not held: ${gaps.map((s) => s.name.toLowerCase()).join(", ")}` : ""}` },
    { group: "Conformance", check: "Every coded item has a standard code", status: coded.every((i) => i.standard) ? "pass" : "flag", note: `${coded.length} coded items` },
    { group: "Conformance", check: "Every problem carries an international classification code (ICD-10)", status: problems.every((i) => i.icd10) ? "pass" : "flag", note: `${problems.length} problems` },
    { group: "Consistency", check: "Nothing dated before birth or after the summary date", status: consistent ? "pass" : "flag", note: "Dates checked against birth and the summary date" },
    { group: "Consistency", check: "Planned care lies in the future", status: plansAfter ? "pass" : "flag", note: "Plan of care dated after the summary date" },
    { group: "Consistency", check: "The same fact from two systems is kept once", status: "pass", note: `${duplicates} duplicate record(s) merged` },
    { group: "Review", check: "Items from free text, letters or the patient confirmed by a clinician", status: review.length ? "flag" : "pass", note: `${review.length} item(s) waiting for review` },
  ];

  const used = sources.filter((s) => s.rows.length || s.text);
  return {
    patientId: idFor("SYN", x.person.id, 99),
    sources,
    links: used.map((s) => ({ system: s.id, systemName: s.name, idLabel: s.idLabel, idValue: s.idValue })),
    items,
    sections,
    checks,
    counts: {
      systems: used.length,
      rawRecords: used.reduce((n, s) => n + (s.text ? 1 : s.rows.length), 0),
      items: items.length,
      duplicates,
      review: review.length,
      filled: sections.filter((s) => s.status === "filled").length,
      gaps: gaps.length,
      notApplicable: sections.filter((s) => s.status === "not-applicable").length,
    },
  };
}

function unstructuredText(id: string, items: PsItem[], x: PsInput, d: (iso: string | null) => string): string {
  const by = (section: string) => items.filter((i) => i.section === section);
  if (id === "note") {
    const h = by("history")[0]?.detail ?? "";
    const f = by("functional")[0]?.label.toLowerCase() ?? "";
    return `Clinical history, ${d(x.summaryDate)}. ${h} Functional status today: ${f}.`;
  }
  // Treatment centre: the referral letter from the referring hospital.
  const others = by("problems").map((i) => i.label.toLowerCase());
  const al = by("allergies")[0];
  const dev = by("devices").map((i) => i.label.toLowerCase());
  const h = by("history")[0]?.detail ?? "";
  return [
    `Dear colleague, thank you for seeing this patient.`,
    h,
    others.length ? `Other problems: ${others.join(", ")}.` : "",
    al ? (al.local === "ALG-NKA" ? "No known allergies." : `Known ${al.label.toLowerCase()}.`) : "",
    dev.length ? `Has ${dev.map((v) => (/^[aeiou]/.test(v) ? `an ${v}` : `a ${v}`)).join(" and ")} in place.` : "",
    "Kind regards, referring hospital (synthetic).",
  ]
    .filter(Boolean)
    .join(" ");
}

/** An illustrative structured view of the confirmed summary. Not the European EHR exchange format. */
export function structuredView(m: PatientSummaryModel, approved: Set<string>) {
  const byKey = new Map(m.items.map((i) => [i.key, i]));
  return {
    illustrative: "Structure for this walkthrough only; not the European electronic health record exchange format",
    patient: m.patientId,
    sections: m.sections
      .filter((s) => s.status === "filled")
      .map((s) => ({
        annexItem: s.n,
        title: s.name,
        entries: s.items
          .map((k) => byKey.get(k)!)
          .filter((i) => !i.review || approved.has(i.key))
          .map((i) => ({
            display: i.label,
            ...(i.standard ? { code: { system: "synthetic-vocabulary", value: i.standard.conceptId } } : {}),
            ...(i.icd10 ? { icd10: i.icd10.code } : {}),
            ...(i.date ? { date: i.date } : {}),
            ...(i.status ? { status: i.status } : {}),
          })),
      })),
  };
}
