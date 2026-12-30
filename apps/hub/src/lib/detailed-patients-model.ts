/**
 * The uploaded detailed synthetic patients (made with Synthea, converted to OMOP with ETL-Synthea): pure functions, no database
 * access (unit-tested). Reads and checks the one file `data/synthetic/synthea/export-patients.sql` writes, groups diagnoses into
 * the diseases of `content/synthea/diseases.yaml`, and answers what every demo asks of a patient: which diagnoses, medicines and
 * results, since when, and which are current. Nothing is made up here: what the history does not hold is left out.
 */
import type { DetailedDisease, DetailedDiseasesFile } from "@demo-hub/content";

export const DP_FORMAT = "demo-hub-patients-2";
export const DP_KINDS = ["condition", "drug", "measurement", "observation", "procedure", "device", "visit"] as const;
export type DpKind = (typeof DP_KINDS)[number];

/** One OMOP row, dates ISO. `end` is missing when the row has none, or when it ended the day it started. */
export interface DpRecord {
  start: string;
  end?: string;
  concept: string;
  source?: string;
  num?: number;
  value?: string;
  unit?: string;
  text?: string;
}

export interface DpConcept {
  vocabulary: string;
  domain: string;
  code: string;
  name: string;
}

/** A record of Synthea's own tables: what the conversion has no place for, or dropped. `f` as the export lists them. */
export interface DpOriginal {
  start: string;
  end: string;
  f: string[];
}

export const DP_ORIGINALS = [
  "vaccination",
  "allergy",
  "care plan",
  "medicine for",
  "procedure for",
  "stay",
  "imaging",
  "dropped condition",
  "dropped medicine",
  "dropped procedure",
  "dropped device",
  "dropped result",
] as const;
export type DpOriginalKind = (typeof DP_ORIGINALS)[number];

export interface DpPatient {
  no: number;
  sex: "F" | "M";
  born: number;
  died: string | null;
  from: string;
  to: string;
  concepts: Record<string, DpConcept>;
  records: Record<DpKind, DpRecord[]>;
  original: Record<DpOriginalKind, DpOriginal[]>;
}

/** What the lists, the choice of patient and the checks across patients need, without opening each patient. */
export interface DpEntry {
  no: number;
  sex: "F" | "M";
  born: number;
  died: string | null;
  from: string;
  to: string;
  /** Diagnoses: concept and first date. */
  conditions: [string, string][];
  /** Diagnoses a medicine was given for. */
  treated: string[];
  counts: Record<DpKind, number>;
  original: Record<DpOriginalKind, number>;
  distinct: { condition: number; drug: number; measurement: number; procedure: number };
  smoking: boolean;
  alerts: boolean;
  functional: boolean;
  /** The newest value of the tests that make a disease recognisable. */
  latest: Record<string, number>;
  checks: { rows: number; coded: number; noUnit: number; numbers: number; endBeforeStart: number; repeated: number; conditions: number };
}

export interface DpIndex {
  batch: string;
  file: string;
  exported: string;
  vocabulary: string;
  /** ICD-10 codes the vocabulary maps to each diagnosis. */
  icd: Record<string, string[]>;
  leftOut: Record<string, number>;
  patients: DpEntry[];
}

export class DetailedImportError extends Error {}

const HEADER = ["kind", "patient", "name", "n", "data"];
const value = (s: string | undefined) => (s === undefined || s === "NULL" ? "" : s.trim());
const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
const isDay = (d: string) => /^\d{8}$/.test(d) && !Number.isNaN(Date.parse(iso(d))) && new Date(`${iso(d)}T00:00:00Z`).toISOString().slice(0, 10) === iso(d);

/** Text that looks like a person's name as Synthea writes it, an address, an identifier or contact details: such a file is refused. */
const PERSONAL: [RegExp, string][] = [
  [/\b[A-Z][a-z'-]+\d{2,3} [A-Z][A-Za-z'-]+\d{2,3}\b/, "a person's name"],
  [/[\w.+-]+@[\w-]+\.\w/, "an email address"],
  [/\b\d{3}-\d{2}-\d{4}\b/, "a social security number"],
  [/\(\d{3}\) ?\d{3}-\d{4}|\b\d{3}-\d{3}-\d{4}\b/, "a phone number"],
  [/\b\d{1,5} [A-Z][a-z]+(?: [A-Z][a-z]+)* (?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Boulevard|Blvd|Way|Court|Ct)\b/, "a street address"],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i, "a patient identifier"],
];
export const personalText = (s: string): string | null => PERSONAL.find(([re]) => re.test(s))?.[1] ?? null;

const emptyRecords = () => Object.fromEntries(DP_KINDS.map((k) => [k, [] as DpRecord[]])) as Record<DpKind, DpRecord[]>;
const emptyOriginal = () => Object.fromEntries(DP_ORIGINALS.map((k) => [k, [] as DpOriginal[]])) as Record<DpOriginalKind, DpOriginal[]>;

/**
 * Reads the export: every row is checked, and the first thing that is wrong stops it with a message for the admin. `rest` lets
 * the server answer others between patients.
 */
export async function readDetailedExport(rows: Iterable<string[]>, file: string, rest: () => Promise<void> = async () => {}): Promise<{ index: Omit<DpIndex, "batch">; patients: DpPatient[] }> {
  const fail = (m: string): never => {
    throw new DetailedImportError(m);
  };
  let line = 0;
  let info: { persons: number; vocabulary: string; exported: string } | null = null;
  const concepts = new Map<string, DpConcept>();
  const icd: Record<string, string[]> = {};
  const leftOut: Record<string, number> = {};
  const patients = new Map<string, DpPatient>();
  const check = (text: string) => {
    const what = personalText(text);
    if (what) fail(`Refused: line ${line} holds text that looks like ${what}. Only synthetic patients without names, addresses or numbers may be uploaded.`);
  };
  for (const raw of rows) {
    line++;
    if (line === 1) {
      if (raw.map((c) => c.trim().toLowerCase()).join(",") !== HEADER.join(",")) fail(`This is not the export of the detailed patients: its columns should be ${HEADER.join(", ")}.`);
      continue;
    }
    if (raw.length !== HEADER.length) fail(`Line ${line} has ${raw.length} columns instead of ${HEADER.length}.`);
    const [kind, patient, name, n, data] = raw.map(value);
    if (kind === "info") {
      if (name !== DP_FORMAT) fail(`This file was made with ${name === "demo-hub-patients-1" ? "an older version of the query" : "another query"}. Run export-patients.sql again and upload its result.`);
      info = { persons: Number(n), vocabulary: /vocabulary ([^;]+)/.exec(data)?.[1].trim() ?? "", exported: /exported (\S+)/.exec(data)?.[1] ?? "" };
      continue;
    }
    if (!info) fail("The file does not start with its description. Run export-patients.sql again and save the whole result.");
    if (kind === "concept") {
      const [domain, code, ...label] = data.split("|");
      check(label.join("|"));
      concepts.set(n, { vocabulary: name, domain, code: code ?? "", name: label.join("|") });
    } else if (kind === "icd10") (icd[n] ??= []).push(data.split("|")[0]);
    else if (kind === "left out") leftOut[name] = (leftOut[name] ?? 0) + Number(n);
    else if (kind === "patient") {
      const [gender, born, died, from, to] = data.split("|");
      const year = Number(born);
      if (gender !== "8532" && gender !== "8507") fail(`Patient ${patient} has no sex the hub knows (line ${line}).`);
      if (!Number.isInteger(year) || year < 1880 || year > 2100) fail(`Patient ${patient} has no year of birth (line ${line}).`);
      for (const d of [died, from, to]) if (d && !isDay(d)) fail(`Patient ${patient} has a date that is not a date: ${d} (line ${line}).`);
      patients.set(patient, { no: Number(patient), sex: gender === "8532" ? "F" : "M", born: year, died: died ? iso(died) : null, from: from ? iso(from) : "", to: to ? iso(to) : "", concepts: {}, records: emptyRecords(), original: emptyOriginal() });
    } else if (kind === "records" || kind === "original") {
      const p = patients.get(patient) ?? fail(`Line ${line} belongs to patient ${patient}, who is not in the file.`);
      const inLife = (d: string, what: string) => {
        if (!isDay(d)) fail(`Patient ${patient} has a ${what} with a date that is not a date: ${d} (line ${line}).`);
        const day = iso(d);
        if (Number(day.slice(0, 4)) < p.born) fail(`Patient ${patient} has a ${what} dated before birth: ${day}.`);
        if (p.died && day > p.died) fail(`Patient ${patient} has a ${what} dated after death: ${day}.`);
        return day;
      };
      const entries = data ? data.split(";") : [];
      if (kind === "records") {
        if (!DP_KINDS.includes(name as DpKind)) fail(`Line ${line} has records of a kind the hub does not know: ${name}.`);
        if (entries.length !== Number(n)) fail(`Patient ${patient}: ${n} ${name} records announced, ${entries.length} found. The file may be cut off.`);
        const list = p.records[name as DpKind];
        for (const e of entries) {
          const [d1, d2 = "", concept, source = "", num = "", val = "", unit = "", ...text] = e.split(",");
          const r: DpRecord = { start: inLife(d1, name), concept };
          const known = (id: string) => {
            const c = concepts.get(id) ?? fail(`Patient ${patient} has a ${name} with a code that is not in the file: ${id}.`);
            p.concepts[id] = c;
            return id;
          };
          known(concept);
          if (d2) r.end = isDay(d2) ? iso(d2) : fail(`Patient ${patient} has a ${name} with an end that is not a date: ${d2}.`);
          if (source) r.source = known(source);
          if (num !== "") r.num = Number.isFinite(Number(num)) ? Number(num) : fail(`Patient ${patient} has a ${name} with a value that is not a number: ${num}.`);
          if (val) r.value = known(val);
          if (unit) r.unit = unit.startsWith("~") ? unit : known(unit);
          const t = text.join(",").trim();
          if (t) {
            check(t);
            r.text = t;
          }
          list.push(r);
        }
      } else {
        if (!DP_ORIGINALS.includes(name as DpOriginalKind)) fail(`Line ${line} has records of a kind the hub does not know: ${name}.`);
        for (const e of entries) {
          const [d1, d2 = "", ...f] = e.split("|");
          check(f.slice(1).join(" "));
          if (d2 && !isDay(d2)) fail(`Patient ${patient} has a ${name} with an end that is not a date: ${d2}.`);
          p.original[name as DpOriginalKind].push({ start: d1 ? inLife(d1, name) : "", end: d2 ? iso(d2) : "", f: f.map((x) => x.replace(/\s+/g, " ").trim()) });
        }
      }
      await rest();
    } else fail(`Line ${line} is of a kind the hub does not know: ${kind || "(empty)"}.`);
  }
  if (!info || !patients.size) fail("There are no patients in this file.");
  if (info!.persons !== patients.size) fail(`The file announces ${info!.persons} patients but holds ${patients.size}. It may be cut off: save the whole result.`);
  const list = [...patients.values()].sort((a, b) => a.no - b.no);
  // A visit around midnight ends the history a day before its own last record.
  for (const p of list) for (const k of DP_KINDS) for (const r of p.records[k]) if (r.start > p.to && !p.died) p.to = r.start;
  return { patients: list, index: { file, exported: info!.exported, vocabulary: info!.vocabulary, icd, leftOut, patients: list.map(entryOf) } };
}

// ---------- names ----------

/** A name without the vocabulary's tag for its kind ("(disorder)") and without the American product number. */
export const plain = (s: string) =>
  s
    .replace(/\s*\((?:disorder|finding|procedure|situation|substance|organism|regime\/therapy|record artifact|physical object|qualifier value|body structure|morphologic abnormality|observable entity|event|environment)\)?$/i, "")
    .replace(/^NDA\d+ /, "")
    .replace(/\s{2,}/g, " ")
    .trim();
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A disease name in the middle of a sentence: "type 2 diabetes", but "COPD" and "Alzheimer's disease". */
export const inSentence = (name: string) => (/^([A-Z]{2}|Alz)/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1));
export const nameOf = (p: Pick<DpPatient, "concepts">, id: string) => {
  const c = p.concepts[id];
  return capital(c?.domain === "Drug" ? medicineName(c.name) : plain(c?.name ?? `Code ${id}`));
};

/** A product as people write it: "Metformin hydrochloride 500 mg extended release oral tablet". The standard name stays beside its code. */
export function medicineName(full: string): string {
  const pack = /^\{[^(]*\(([a-z][a-z ]+?) [\d.]+ MG/i.exec(full);
  if (pack) {
    const brand = /\} Pack \[([^\]]+)\]/i.exec(full)?.[1].replace(/ \d+ Day$/i, "");
    return `${pack[1].trim()} pack${brand ? ` (${brand})` : ""}`;
  }
  return plain(full)
    .replace(/^(?:Abuse-Deterrent |Breath-Actuated )?(?:[\d.]+ (?:ML|ACTUAT|HR|DAY) )*/i, "")
    .replace(/ (Extended Release|Oral|Tablet|Capsule|Injection|Injectable|Solution|Suspension|Metered|Dose|Inhaler|Inhalation|Topical|Cream|Gel|Mucosal|Spray|Ophthalmic|Prefilled|Syringe|Auto-Injector|Chewable|Sublingual|Transdermal|System|Drug|Implant|Intrauterine|Vaginal|Dry|Powder|Release|Extended)\b/g, (w) => w.toLowerCase())
    .replace(/\bMG\b/g, "mg").replace(/\bML\b/g, "mL").replace(/\bUNT\b/g, "units").replace(/\bACTUAT\b/g, "puff").replace(/\bHR\b/g, "hour").replace(/\[(.+)\]$/, "($1)");
}

/** Units as the laboratory writes them, short. */
const UNIT: Record<string, string> = { "{score}": "", "{nominal}": "", "{presence}": "", "{INR}": "", "[pH]": "", pH: "", "{SG}": "", "{T-score}": "", "10*3/uL": "10³/µL", "10*6/uL": "10⁶/µL", "mm[Hg]": "mmHg", Cel: "°C", "kg/m2": "kg/m²", "/uL": "/µL", "ug/dL": "µg/dL", "ug/L": "µg/L", "ug/mL": "µg/mL", "[iU]/L": "IU/L", "m[IU]/L": "mIU/L", "{copies}/mL": "copies/mL", "/[HPF]": "per field", "mL/min/{1.73_m2}": "mL/min/1.73 m²", "ng/dl": "ng/dL" };
export function unitOf(p: Pick<DpPatient, "concepts">, r: DpRecord): string {
  if (!r.unit) return "";
  const u = r.unit.startsWith("~") ? r.unit.slice(1).trim() : (p.concepts[r.unit]?.code ?? "");
  return UNIT[u] ?? u;
}

/** Made once: a new one per number took most of the time of a long list. */
const NUMBER = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
/** A number, a coded answer or a text, as shown: "7.4 %". */
export function valueOf(p: Pick<DpPatient, "concepts">, r: DpRecord): string {
  if (r.num !== undefined) {
    const u = unitOf(p, r);
    return `${NUMBER.format(r.num)}${u ? `${u === "%" || u === "°C" ? "" : " "}${u}` : ""}`;
  }
  if (r.value) return nameOf(p, r.value);
  const n = numberOf(r);
  return n !== null ? NUMBER.format(n) : r.text ? capital(plain(r.text)) : "";
}
/** A value as a number, also where it was stored as text ("1.0"). */
export const numberOf = (r: DpRecord): number | null => r.num ?? (r.text && /^-?\d+(\.\d+)?$/.test(r.text) ? Number(r.text) : null);

/** Tests under the short names clinicians use; the standard name stays where codes are shown. */
const SHORT: [RegExp, string][] = [
  [/^Hemoglobin A1c/i, "HbA1c"],
  [/^Glomerular filtration rate/i, "eGFR"],
  [/^Natriuretic peptide.B prohormone/i, "NT-proBNP"],
  [/^Prostate specific Ag/i, "PSA"],
  [/^HIV 1 RNA/i, "HIV viral load"],
  [/^CD3\+CD4\+/i, "CD4 cell count"],
  [/^Cholesterol in LDL/i, "LDL cholesterol"],
  [/^Cholesterol in HDL/i, "HDL cholesterol"],
  [/^Cholesterol \[/i, "Total cholesterol"],
  [/^Body mass index \(BMI\) \[Percentile\]/i, "BMI percentile"],
  [/^Body mass index/i, "Body mass index"],
  [/^Pain severity - 0-10/i, "Pain score (0 to 10)"],
  [/^SARS-CoV-2/i, "SARS-CoV-2 test"],
  [/^INR in/i, "INR"],
  [/^Microalbumin\/Creatinine/i, "Urine albumin/creatinine ratio"],
  [/^Left ventricular Ejection fraction/i, "Ejection fraction"],
  [/^Erythrocyte \[DistWidth\]/i, "Red cell distribution width"],
  [/^Erythrocytes \[#\/volume\]/i, "Red blood cells"],
  [/^Leukocytes \[#\/volume\]/i, "White blood cells"],
  [/^Platelets \[#\/volume\]/i, "Platelets"],
  [/^Platelet \[Entitic mean volume\]/i, "Mean platelet volume"],
  [/^Platelet distribution width/i, "Platelet distribution width"],
  [/^pH of Urine/i, "Urine pH"],
  [/^Tobacco smoking status/i, "Smoking status"],
  [/^Study observation (Left|Right) retina/i, "Retina finding"],
  [/^Thyrotropin/i, "TSH"],
  [/^Troponin I/i, "Troponin I"],
  [/^Patient Health Questionnaire 2 item/i, "PHQ-2 depression score"],
  [/^Patient Health Questionnaire 9 item/i, "PHQ-9 depression score"],
  [/^Patient Health Questionnaire-9: Modified/i, "PHQ-9 depression score (teens)"],
  [/^Generalized anxiety disorder 7 item/i, "GAD-7 anxiety score"],
  [/^Fall risk total/i, "Fall risk score (Morse)"],
  [/^Fall risk level/i, "Fall risk (Morse)"],
  [/^Total score \[MMSE\]/i, "Mini-Mental State score"],
  [/^Overall summary score \[KCCQ-12\]/i, "Heart failure quality of life score (KCCQ-12)"],
  [/^Functional capacity NYHA/i, "NYHA functional class"],
];
export function testName(p: Pick<DpPatient, "concepts">, id: string): string {
  const full = p.concepts[id]?.name ?? "";
  const eye = /\b(left|right) (?:eye|retina)/i.exec(full)?.[1].toLowerCase();
  const short = SHORT.find(([re]) => re.test(full))?.[1];
  if (short) return eye ? `${short}, ${eye} eye` : short;
  if (eye) return capital(`${plain(full.replace(/^(left|right) eye /i, "").replace(/ by .*$/i, "")).toLowerCase()}, ${eye} eye`);
  const blood = / in (Blood|Serum or Plasma|Arterial blood|Venous blood|Urine)\b/i.exec(full)?.[1].toLowerCase().replace("serum or plasma", "serum");
  const base = plain(full.replace(/ \[[^\]]*\]/g, "").replace(/ in (Blood|Serum or Plasma|Platelet poor plasma|Red Blood Cells|Arterial blood|Venous blood|Urine|Serum|Respiratory system specimen|Upper respiratory specimen)\b.*$/i, "").replace(/ by .*$/i, "")).replace(/\.(\w)/, ", $1");
  if (blood === "urine" && /\[Presence\]/i.test(full)) return capital(`${base} (urine, test strip)`);
  return capital(blood && !/pressure of|blood/i.test(base) ? `${base} (${blood})` : base || nameOf(p, id));
}

// ---------- what happened, one entry per thing ----------

export interface Episode {
  concept: string;
  name: string;
  first: string;
  /** The last day it is recorded for: the last end, or the last start. */
  last: string;
  n: number;
  /** No end is recorded for its latest record. */
  open: boolean;
  spans: [string, string | null][];
}

/** One entry per diagnosis, medicine, procedure or device, the latest first. */
const kept = new WeakMap<DpPatient, Map<string, unknown[]>>();
/** A list worked out once per patient. Every caller gets a copy of its own, because callers sort. */
function once<T>(p: DpPatient, name: string, make: () => T[]): T[] {
  let lists = kept.get(p);
  if (!lists) kept.set(p, (lists = new Map()));
  if (!lists.has(name)) lists.set(name, make());
  return [...(lists.get(name) as T[])];
}

export const episodes = (p: DpPatient, kind: DpKind): Episode[] => once(p, `episodes.${kind}`, () => makeEpisodes(p, kind));
function makeEpisodes(p: DpPatient, kind: DpKind): Episode[] {
  const by = new Map<string, Episode>();
  for (const r of p.records[kind]) {
    const end = r.end && r.end >= r.start ? r.end : null;
    const e = by.get(r.concept);
    if (!e) by.set(r.concept, { concept: r.concept, name: nameOf(p, r.concept), first: r.start, last: end ?? r.start, n: 1, open: !end, spans: [[r.start, end]] });
    else {
      e.n++;
      if (r.start < e.first) e.first = r.start;
      if (r.start >= e.spans[e.spans.length - 1][0]) e.open = !end;
      if ((end ?? r.start) > e.last) e.last = end ?? r.start;
      e.spans.push([r.start, end]);
    }
  }
  return [...by.values()].sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name));
}

export interface Diagnosis extends Episode {
  current: boolean;
  /** The later stage or disease that took its place. */
  then: string | null;
}

/** Events, not states: the history often has no end for them, but nobody still has them a year on. */
const EVENT = /^acute|infarction|sepsis|septic|pneumonia|rupture|overdose|fracture|burn|appendicitis|dislocation|injury|miscarriage|wound|infection of tooth|reaction/i;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/**
 * Diagnoses, the current ones first. Without an end a diagnosis is still there, with three exceptions: an event of long ago, an
 * earlier stage of the same disease, and prediabetes once there is diabetes.
 */
export const diagnoses = (p: DpPatient): Diagnosis[] => once(p, "diagnoses", () => makeDiagnoses(p));
function makeDiagnoses(p: DpPatient): Diagnosis[] {
  const eps = episodes(p, "condition");
  const until = p.died ?? p.to;
  const stage = (e: Episode) => /^(.*) stage (\d)/i.exec(/end-stage renal/i.test(e.name) ? "Chronic kidney disease stage 5" : e.name);
  return eps
    .map((e) => {
      const s = stage(e);
      const later = s ? eps.filter((o) => { const t = stage(o); return !!t && t[1] === s[1] && Number(t[2]) > Number(s[2]); }).sort((a, b) => Number(stage(b)![2]) - Number(stage(a)![2]))[0] : /^prediabetes$/i.test(e.name) ? eps.find((o) => /^type 2 diabetes/i.test(o.name)) : undefined;
      return { ...e, then: later?.name ?? null, current: e.open && !later && !(EVENT.test(e.name) && daysBetween(e.last, until) > 365) };
    })
    .sort((a, b) => Number(b.current) - Number(a.current) || b.first.localeCompare(a.first) || a.name.localeCompare(b.name));
}

/** Given by staff, not taken at home: infusions, injections, anaesthetics, drops for an examination, fluoride at the dentist. */
const IN_HOSPITAL = /\b(injection|injectable|prefilled syringe|ophthalmic|inhalation solution|oral gel)\b/i;
const HOME_ANYWAY = /insulin|auto-injector|budesonide|albuterol|medroxyprogesterone|enoxaparin|dornase/i;
export const takenAtHome = (name: string) => !/intrauterine system|drug implant/i.test(name) && (!IN_HOSPITAL.test(name) || HOME_ANYWAY.test(name));

/** The substance of a product, without its strength. */
const substance = (name: string) => name.toLowerCase().split(/ [\d.]/)[0];

export interface Medicine extends Episode {
  home: boolean;
  /**
   * "current": taken at home, no end recorded, and renewed or for a diagnosis that is still there; "no end": no end recorded and
   * nothing else says it is still taken; "past": ended; "given": given by staff, or once only during a stay.
   */
  status: "current" | "no end" | "past" | "given";
  /** Why it was given, as recorded, and the diagnosis it names. */
  reason: string | null;
  reasonConcept: string | null;
}

/** The standard concept a code of Synthea's own tables stands for in this patient. */
function conceptByCode(p: DpPatient, kind: DpKind): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of p.records[kind]) for (const id of [r.concept, r.source]) if (id && p.concepts[id]) m.set(p.concepts[id].code, r.concept);
  return m;
}

/** What a medicine or procedure was for: by the concept of the medicine. */
function reasons(p: DpPatient, kind: "drug" | "procedure"): Map<string, { text: string; concept: string | null }[]> {
  const own = conceptByCode(p, kind);
  const dx = conceptByCode(p, "condition");
  const out = new Map<string, { text: string; concept: string | null }[]>();
  for (const o of p.original[kind === "drug" ? "medicine for" : "procedure for"]) {
    const id = own.get(o.f[0]);
    if (!id || !o.f[2]) continue;
    const text = capital(plain(o.f[2]));
    // Synthea records the stage with the reason: "Non-small cell carcinoma of lung TNM stage 1" is the lung cancer diagnosis.
    const concept = dx.get(o.f[1]) ?? (/non-small cell/i.test(text) ? (p.records.condition.find((r) => /non-small cell/i.test(p.concepts[r.concept].name))?.concept ?? null) : null);
    out.set(id, [...(out.get(id) ?? []), { text, concept }]);
  }
  return out;
}

const DENTAL = /dental|gingiv|tooth|teeth|plaque|denture/i;

export const medicines = (p: DpPatient): Medicine[] => once(p, "medicines", () => makeMedicines(p));
function makeMedicines(p: DpPatient): Medicine[] {
  const why = reasons(p, "drug");
  const eps = episodes(p, "drug");
  const until = p.died ?? p.to;
  const still = new Set(diagnoses(p).filter((d) => d.current).map((d) => d.concept));
  const inStay = (d: string) => p.original.stay.some((s) => d >= s.start && d <= (s.end || s.start));
  return eps.map((e) => {
    const home = takenAtHome(e.name);
    const r = (why.get(e.concept) ?? []).find((x) => x.concept) ?? why.get(e.concept)?.[0] ?? null;
    // One dose in an emergency: the same substance goes on in another strength, or nothing says what it was for.
    const once = e.n === 1 && e.open && inStay(e.first) && (!r || eps.some((o) => o !== e && o.open && substance(o.name) === substance(e.name) && o.name !== e.name));
    return { ...e, home, status: !home || once ? "given" : !e.open ? "past" : daysBetween(e.last, until) <= 730 || (r?.concept && still.has(r.concept)) ? "current" : "no end", reason: r?.text ?? null, reasonConcept: r?.concept ?? null };
  });
}

export interface Procedure extends Episode {
  reason: string | null;
  reasonConcept: string | null;
  /** Dental care, assessments and check-ups: part of the history, but not what a clinician looks for first. */
  routine: boolean;
}

const ROUTINE = /assessment|examination|reconciliation|counsel|education|discussion|guidance|history|review|interview|planning|care plan|plan of care|specimen|collection|impression|evaluation|medication|hearing|triage|management|testing|preparation|anticipatory|cognitive and|walk|rehabilitation|physical therapy|movement therapy/i;

export const procedures = (p: DpPatient): Procedure[] => once(p, "procedures", () => makeProcedures(p));
function makeProcedures(p: DpPatient): Procedure[] {
  const why = reasons(p, "procedure");
  return episodes(p, "procedure")
    .map((e) => {
      const r = (why.get(e.concept) ?? []).find((x) => x.concept) ?? why.get(e.concept)?.[0] ?? null;
      return { ...e, reason: r?.text ?? null, reasonConcept: r?.concept ?? null, routine: DENTAL.test(e.name) || ROUTINE.test(e.name) };
    })
    .sort((a, b) => Number(a.routine) - Number(b.routine) || b.last.localeCompare(a.last));
}

/** Equipment of the hospital, not of the patient. */
const HOSPITAL_DEVICE = /x-ray system|analyzer|laryngoscope|ventilator|lifting system|recording system/i;
export const devices = (p: DpPatient) => episodes(p, "device").filter((e) => !HOSPITAL_DEVICE.test(e.name));

export interface TestSeries {
  concept: string;
  name: string;
  /** Loinc or other code of the test. */
  code: string;
  kind: "lab" | "vital" | "score";
  /** With a value, oldest first. */
  values: DpRecord[];
  latest: DpRecord;
}

const VITAL = /blood pressure|heart rate|respiratory rate|body (weight|height|mass|temperature)|head occipital|weight-for-length|oxygen saturation|capillary refill/i;
const SCORE = /score|questionnaire|fall risk|percentage area|^symptom|nyha|pain|pregnancy status|tobacco/i;

/** Every test with a value (number, answer or text), the latest first. Records that only say a test was done are left out. */
export const tests = (p: DpPatient): TestSeries[] => once(p, "tests", () => makeTests(p));
function makeTests(p: DpPatient): TestSeries[] {
  const by = new Map<string, DpRecord[]>();
  for (const k of ["measurement", "observation"] as const)
    for (const r of p.records[k])
      if (r.num !== undefined || r.value || r.text) {
        const had = by.get(r.concept);
        if (had) had.push(r);
        else by.set(r.concept, [r]);
      }
  return [...by]
    .map(([concept, values]) => {
      const full = p.concepts[concept]?.name ?? "";
      const sorted = values.sort((a, b) => a.start.localeCompare(b.start));
      return { concept, name: testName(p, concept), code: p.concepts[concept]?.code ?? "", kind: (VITAL.test(full) ? "vital" : SCORE.test(full) ? "score" : "lab") as TestSeries["kind"], values: sorted, latest: sorted[sorted.length - 1] };
    })
    .sort((a, b) => b.latest.start.localeCompare(a.latest.start) || b.values.length - a.values.length || a.name.localeCompare(b.name));
}

export const latestOf = (p: DpPatient, name: RegExp): DpRecord | null =>
  [...p.records.observation, ...p.records.measurement].filter((r) => name.test(p.concepts[r.concept]?.name ?? "") && (r.num !== undefined || r.value || r.text)).sort((a, b) => b.start.localeCompare(a.start))[0] ?? null;

export const smoking = (p: DpPatient): { text: string; date: string } | null => {
  const r = latestOf(p, /^Tobacco smoking status/i);
  return r ? { text: valueOf(p, r), date: r.start } : null;
};

export interface Fact {
  concept: string;
  text: string;
  date: string;
}
/** What the care team should know at once: a severe allergic reaction, a high fall risk, waiting for a transplant. */
export function alerts(p: DpPatient): Fact[] {
  const out: Fact[] = allergies(p)
    .filter((a) => a.reactions.some((r) => r.severity === "severe"))
    .map((a) => ({ concept: "", text: `Severe allergic reaction: ${a.name.toLowerCase()} (${a.reactions.find((r) => r.severity === "severe")!.name})`, date: a.date }));
  const fall = latestOf(p, /^Fall risk level/i);
  if (fall && /high/i.test(valueOf(p, fall))) out.push({ concept: fall.concept, text: "High fall risk", date: fall.start });
  const waiting = p.records.observation.filter((r) => /^Awaiting transplantation/i.test(p.concepts[r.concept].name)).pop();
  if (waiting && !p.records.procedure.some((r) => /^Transplant of kidney/i.test(p.concepts[r.concept].name) && r.start >= waiting.start)) out.push({ concept: waiting.concept, text: nameOf(p, waiting.concept), date: waiting.start });
  return out;
}

/** How somebody manages day to day, as far as a scale recorded it. */
export function functional(p: DpPatient): Fact[] {
  const out: Fact[] = [];
  for (const re of [/^Functional capacity NYHA/i, /^Total score \[MMSE\]/i, /^Overall summary score \[KCCQ/i, /^Fall risk level/i, /^Generalized anxiety disorder 7 item/i]) {
    const r = latestOf(p, re);
    if (r) out.push({ concept: r.concept, text: `${testName(p, r.concept)}: ${valueOf(p, r)}`, date: r.start });
  }
  return out.slice(0, 3);
}

export interface Vaccine {
  code: string;
  name: string;
  doses: string[];
}
/** One entry per vaccine with the dates of its doses, the latest first. */
export function vaccines(p: DpPatient): Vaccine[] {
  const by = new Map<string, Vaccine>();
  for (const v of p.original.vaccination) {
    const had = by.get(v.f[0]);
    if (had) had.doses.push(v.start);
    else by.set(v.f[0], { code: v.f[0], name: VACCINE[v.f[0]] ?? capital(v.f[1]), doses: [v.start] });
  }
  return [...by.values()].map((v) => ({ ...v, doses: v.doses.sort((a, b) => b.localeCompare(a)) })).sort((a, b) => b.doses[0].localeCompare(a.doses[0]));
}
/** Our own words for the vaccines Synthea gives (by CVX code). */
const VACCINE: Record<string, string> = { "3": "Measles, mumps and rubella", "8": "Hepatitis B (child)", "10": "Polio, inactivated", "20": "Diphtheria, tetanus and pertussis (child)", "21": "Chickenpox", "33": "Pneumococcal polysaccharide, 23-valent", "43": "Hepatitis B (adult)", "49": "Haemophilus influenzae type b", "52": "Hepatitis A (adult)", "62": "Human papillomavirus, 4-valent", "83": "Hepatitis A (child)", "113": "Tetanus and diphtheria booster", "114": "Meningococcal conjugate", "115": "Tetanus, diphtheria and pertussis booster", "119": "Rotavirus", "121": "Shingles, live", "133": "Pneumococcal conjugate, 13-valent", "140": "Seasonal influenza", "187": "Shingles, recombinant", "207": "COVID-19, mRNA (100 or 50 µg)", "208": "COVID-19, mRNA (30 µg)", "212": "COVID-19, vector" };

export interface Allergy {
  code: string;
  name: string;
  kind: string;
  date: string;
  reactions: { name: string; severity: string }[];
}
/** Allergies with their reactions, the severe ones first. The general note that somebody tends to allergies is not one itself. */
export function allergies(p: DpPatient): Allergy[] {
  const rank = (a: Allergy) => (a.reactions.some((r) => r.severity === "severe") ? 0 : a.reactions.length ? 1 : 2);
  return p.original.allergy
    .filter((a) => !/^allergic disposition/i.test(a.f[1] ?? ""))
    .map((a) => ({
      code: a.f[0],
      name: a.f[1] === "Glycine max (substance)" ? "Soya bean" : capital(plain(a.f[1])),
      kind: [({ environment: "environmental", medication: "medicine" } as Record<string, string>)[a.f[3]] ?? a.f[3], a.f[2] === "intolerance" ? "intolerance" : "allergy"].filter(Boolean).join(" "),
      date: a.start,
      reactions: [[a.f[4], a.f[5]], [a.f[6], a.f[7]]].filter(([n]) => n).map(([n, s]) => ({ name: plain(n).toLowerCase(), severity: (s ?? "").toLowerCase() })),
    }))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export interface Stay {
  start: string;
  end: string;
  kind: "inpatient" | "emergency" | "hospice" | "nursing";
  reason: string | null;
}
export const stays = (p: DpPatient): Stay[] =>
  p.original.stay
    .map((s) => ({ start: s.start, end: s.end || s.start, kind: (s.f[0] === "snf" ? "nursing" : s.f[0]) as Stay["kind"], reason: s.f[2] ? capital(plain(s.f[2])) : null }))
    .sort((a, b) => b.start.localeCompare(a.start));

export interface CarePlan {
  code: string;
  name: string;
  reason: string | null;
  start: string;
  end: string | null;
}
export const carePlans = (p: DpPatient): CarePlan[] =>
  p.original["care plan"].map((c) => ({ code: c.f[0], name: capital(plain(c.f[1])), reason: c.f[2] ? capital(plain(c.f[2])) : null, start: c.start, end: c.end || null })).sort((a, b) => Number(!!a.end) - Number(!!b.end) || b.start.localeCompare(a.start));

export interface Imaging {
  date: string;
  code: string;
  modality: string;
  region: string;
}
export const imagingStudies = (p: DpPatient): Imaging[] =>
  p.original.imaging
    .map((i) => ({ date: i.start, code: i.f[0], modality: capital(i.f[1].toLowerCase()), region: plain(i.f[2]).replace(/^(entire|structure of|bone structure of) /i, "").replace(/ structure$/i, "").replace(/^region of internal part of mouth$/i, "mouth and teeth").replace(/^thoracic$/i, "chest").replace(/^entire chest/i, "chest").toLowerCase() }))
    .sort((a, b) => b.date.localeCompare(a.date));

/** Diagnoses, procedures and results the conversion had no standard code for, one entry each. */
export function unmapped(p: DpPatient): { kind: string; code: string; name: string; n: number; last: string; value: string }[] {
  const by = new Map<string, { kind: string; code: string; name: string; n: number; last: string; value: string }>();
  for (const k of ["condition", "medicine", "procedure", "device", "result"] as const)
    for (const o of p.original[`dropped ${k}`]) {
      const key = `${k}|${o.f[0]}`;
      const had = by.get(key);
      const v = k === "result" ? [plain(o.f[2] ?? ""), (UNIT[o.f[3]] ?? o.f[3] ?? "").replace(/[{}]/g, "")].filter(Boolean).join(" ") : "";
      if (!had) by.set(key, { kind: k, code: o.f[0], name: capital(plain(o.f[1])), n: 1, last: o.start, value: v });
      else {
        had.n++;
        if (o.start >= had.last) Object.assign(had, { last: o.start, value: v });
      }
    }
  return [...by.values()].sort((a, b) => a.kind.localeCompare(b.kind) || b.last.localeCompare(a.last));
}

// ---------- the index and the diseases ----------

/** The tests `typical` in diseases.yaml can name. */
const TYPICAL: Record<string, RegExp> = { HbA1c: /^Hemoglobin A1c/i, eGFR: /^Glomerular filtration rate/i, "Systolic blood pressure": /^Systolic blood pressure/i, "LDL cholesterol": /^Cholesterol in LDL/i, Hemoglobin: /^Hemoglobin \[Mass\/volume\] in Blood/i, "Ejection fraction": /^Left ventricular Ejection fraction/i, "Body mass index": /^Body mass index \(BMI\) \[Ratio\]/i };
const isTypical = (e: DpEntry, d: DetailedDisease) => {
  const v = d.typical && e.latest[d.typical.test];
  return v !== undefined && v >= (d.typical!.from ?? -Infinity) && v <= (d.typical!.to ?? Infinity);
};

export function entryOf(p: DpPatient): DpEntry {
  const count = (k: DpKind) => p.records[k].length;
  const distinct = (k: DpKind) => new Set(p.records[k].map((r) => r.concept)).size;
  const first = new Map<string, string>();
  for (const r of p.records.condition) if (!first.has(r.concept) || r.start < first.get(r.concept)!) first.set(r.concept, r.start);
  const all = DP_KINDS.flatMap((k) => p.records[k]);
  const numbers = p.records.measurement.filter((r) => r.num !== undefined);
  const latest: Record<string, number> = {};
  for (const [name, re] of Object.entries(TYPICAL)) {
    const r = latestOf(p, re);
    const v = r && numberOf(r);
    if (v !== null) latest[name] = v;
  }
  const seen = new Set<string>();
  let repeated = 0;
  for (const r of p.records.condition) {
    const k = `${r.concept}|${r.start}`;
    if (seen.has(k)) repeated++;
    seen.add(k);
  }
  return {
    no: p.no,
    sex: p.sex,
    born: p.born,
    died: p.died,
    from: p.from,
    to: p.to,
    conditions: [...first],
    treated: [...new Set(medicines(p).flatMap((m) => (m.reasonConcept ? [m.reasonConcept] : [])))],
    counts: Object.fromEntries(DP_KINDS.map((k) => [k, count(k)])) as Record<DpKind, number>,
    original: Object.fromEntries(DP_ORIGINALS.map((k) => [k, p.original[k].length])) as Record<DpOriginalKind, number>,
    distinct: { condition: distinct("condition"), drug: distinct("drug"), measurement: distinct("measurement"), procedure: distinct("procedure") },
    smoking: smoking(p) !== null,
    alerts: alerts(p).length > 0,
    functional: functional(p).length > 0,
    latest,
    checks: { rows: all.length, coded: all.filter((r) => p.concepts[r.concept]).length, noUnit: numbers.filter((r) => !r.unit).length, numbers: numbers.length, endBeforeStart: all.filter((r) => r.end && r.end < r.start).length, repeated, conditions: count("condition") },
  };
}

export interface DiseaseGroup {
  disease: DetailedDisease;
  /** Patients with it, the living one with the most complete history first. */
  patients: DpEntry[];
}

/** Which disease a diagnosis belongs to: by its concept, else (not listed anywhere) by the ICD-10 codes in the upload. */
export function diseaseOf(file: DetailedDiseasesFile, icd: Record<string, string[]>): (concept: string) => DetailedDisease | null {
  const by = new Map<string, DetailedDisease>();
  const listed = new Set<string>();
  for (const d of file.diseases) for (const c of d.concepts) by.set(String(c), d);
  for (const o of file.other_codes) for (const c of o.concepts) listed.add(String(c));
  const byCode = file.diseases.filter((d) => d.icd10_match.length);
  return (c) => by.get(c) ?? (listed.has(c) ? null : (byCode.find((d) => (icd[c] ?? []).some((code) => d.icd10_match.some((m) => code.startsWith(m)))) ?? null));
}

/** The ICD-10 category of a diagnosis, from the hand-checked list only. */
export function icd10Of(file: DetailedDiseasesFile, icd: Record<string, string[]>): (concept: string) => { code: string; text: string } | null {
  const other = new Map(file.other_codes.flatMap((o) => o.concepts.map((c) => [String(c), { code: o.icd10, text: o.icd10_text }] as const)));
  const of = diseaseOf(file, icd);
  return (c) => {
    const d = of(c);
    return d ? { code: d.icd10, text: d.icd10_text } : (other.get(c) ?? null);
  };
}

/** Diagnoses of an upload that content/synthea/diseases.yaml does not know: they have no ICD-10 category and count for no disease. The most frequent first. */
export function unlistedDiagnoses(file: DetailedDiseasesFile, index: Pick<DpIndex, "patients" | "icd">): { concept: string; patients: number }[] {
  const known = icd10Of(file, index.icd);
  const n = new Map<string, number>();
  for (const p of index.patients) for (const [c] of p.conditions) if (!known(c)) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n].map(([concept, patients]) => ({ concept, patients })).sort((a, b) => b.patients - a.patients || Number(a.concept) - Number(b.concept));
}

/** How much there is to show: up to one point each for medicines, results, diagnoses and procedures, more when the disease is treated. */
function completeness(e: DpEntry, concepts: Set<string>) {
  const part = (n: number, enough: number) => Math.min(n, enough) / enough;
  return (
    part(e.distinct.drug, 8) + part(e.distinct.measurement, 40) + part(e.distinct.condition, 10) + part(e.distinct.procedure, 15) +
    (e.treated.some((c) => concepts.has(c)) ? 1.5 : 0) + part(e.original.allergy, 1) * 0.5 + part(e.original.stay, 1) * 0.5 + part(e.original.vaccination, 5) * 0.25
  );
}

export function diseaseGroups(file: DetailedDiseasesFile, index: Pick<DpIndex, "patients" | "icd"> | null): DiseaseGroup[] {
  const of = diseaseOf(file, index?.icd ?? {});
  const by = new Map<string, { patients: Map<number, DpEntry>; concepts: Set<string> }>();
  for (const p of index?.patients ?? [])
    for (const [c] of p.conditions) {
      const d = of(c);
      if (!d) continue;
      const g = by.get(d.id) ?? { patients: new Map(), concepts: new Set() };
      g.patients.set(p.no, p);
      g.concepts.add(c);
      by.set(d.id, g);
    }
  // Everybody without one of these diseases can still be picked.
  const rest = file.diseases.find((d) => d.rest);
  if (rest) {
    const ill = new Set([...by.values()].flatMap((g) => [...g.patients.keys()]));
    const others = (index?.patients ?? []).filter((p) => !ill.has(p.no));
    if (others.length) by.set(rest.id, { patients: new Map(others.map((p) => [p.no, p])), concepts: new Set() });
  }
  // Somebody who already stands first for another disease makes room, so that the diseases do not all show one person.
  const leads = new Map<number, number>();
  return file.diseases.map((disease) => {
    const g = by.get(disease.id);
    if (!g) return { disease, patients: [] };
    const score = new Map([...g.patients.values()].map((p) => {
      const never = tooYoung(p, disease, of) || (disease.comes_with && !by.get(disease.comes_with)?.patients.has(p.no));
      const odd = oddities(p, !!by.get("chronic-kidney-disease")?.patients.has(p.no)) + (disease.first_sex && p.sex !== disease.first_sex ? 1 : 0);
      return [p.no, completeness(p, g.concepts) + (isTypical(p, disease) ? 2 : 0) - (never ? 20 : 0) - odd * 4] as const;
    }));
    const patients = [...g.patients.values()].sort((a, b) => Number(!!a.died) - Number(!!b.died) || score.get(b.no)! - score.get(a.no)! || a.no - b.no);
    const first = patients.filter((p) => !p.died === !patients[0].died).sort((a, b) => score.get(b.no)! - (leads.get(b.no) ?? 0) - (score.get(a.no)! - (leads.get(a.no) ?? 0)) || a.no - b.no)[0];
    leads.set(first.no, (leads.get(first.no) ?? 0) + 1);
    return { disease, patients: [first, ...patients.filter((p) => p !== first)] };
  });
}

/**
 * What a clinician would stop at: Synthea has long insulin users with an HbA1c no living person has, kidneys that fail
 * without a diagnosis, and histories of many thousand records (years of dialysis). Such patients stay in the list, further down.
 */
export const oddities = (p: DpEntry, kidneyDisease: boolean) =>
  Number(p.latest.HbA1c !== undefined && p.latest.HbA1c < 3.5) + Number(p.latest.eGFR !== undefined && p.latest.eGFR < 30 && !kidneyDisease) + Number(p.checks.rows > 5000);

/** Synthea now and then gives a child a disease of adults: such a patient stays in the list, never first, and is flagged. */
export const tooYoung = (p: DpEntry, disease: DetailedDisease, of: (concept: string) => DetailedDisease | null) =>
  !!disease.from_age && p.conditions.some(([c, first]) => of(c)?.id === disease.id && Number(first.slice(0, 4)) - p.born < disease.from_age!);

/** `?patient=<disease>` or `?patient=<disease>-2` for the second patient with it. Null when there is no such disease or patient. */
export function pickPatient(groups: DiseaseGroup[], key: string | null | undefined): { group: DiseaseGroup; n: number; entry: DpEntry } | null {
  if (!key) return null;
  const whole = groups.find((g) => g.disease.id === key);
  const m = /^(.+)-(\d+)$/.exec(key);
  const group = whole ?? (m ? groups.find((g) => g.disease.id === m[1]) : undefined);
  const n = whole ? 1 : Number(m?.[2] ?? 1);
  const entry = group?.patients[n - 1];
  return group && entry ? { group, n, entry } : null;
}
export const patientKey = (disease: string, n: number) => (n > 1 ? `${disease}-${n}` : disease);

/** Years at the end of the history (or at death). Only the year of birth is known, so it can be one too many. */
export const ageOf = (e: Pick<DpEntry, "born" | "died" | "to">) => Number((e.died ?? e.to).slice(0, 4)) - e.born;
export const whoIs = (e: Pick<DpEntry, "sex" | "born" | "died" | "to">) => {
  const age = ageOf(e);
  return `${age < 18 ? (e.sex === "F" ? "Girl" : "Boy") : e.sex === "F" ? "Woman" : "Man"}, ${age < 1 ? "under 1" : age}${e.died ? ", died" : ""}`;
};
