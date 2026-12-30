/**
 * The BC Unify walkthrough on the real raw files: what each of its seven steps shows, worked out from the traced records of one
 * patient (`raw-trace-model.ts`) and the account of everybody. Pure (unit-tested): every number is counted here, the words come
 * from content/unify/raw-story.yaml.
 */
import type { RawStoryFile } from "@demo-hub/content";
import type { Mine, QualityView } from "./raw-quality-model";
import { capital, medicineName, plain, testName, unitOf, type DpKind } from "./detailed-patients-model";
import { cell, RAW_COLUMNS, RAW_FILES, rawWhen, visitOf, type RawFile, type RawRow } from "./raw-pack";
import { rawCode, rawDay, rawName, type CodeAccount, type Fate, type RawAccount, type TracedPatient } from "./raw-trace-model";

export const OMOP_TABLE: Record<DpKind, string> = { condition: "condition_occurrence", drug: "drug_exposure", measurement: "measurement", observation: "observation", procedure: "procedure_occurrence", device: "device_exposure", visit: "visit_occurrence" };
const VOCABULARY: Record<string, string> = { SNOMED: "SNOMED CT" };
const vocab = (v: string) => VOCABULARY[v] ?? v;

/** A raw name as people read it. The commas Synthea took out left double blanks. */
const names = new Map<string, string>();
export function readable(f: RawFile, name: string): string {
  const key = `${f}|${name}`;
  let had = names.get(key);
  if (had === undefined) {
    // The codes of one upload are about 1,200; a new upload may bring others.
    if (names.size > 5000) names.clear();
    names.set(key, (had = makeReadable(f, name)));
  }
  return had;
}
function makeReadable(f: RawFile, name: string): string {
  if (f === "medications") return capital(medicineName(name));
  if (f === "observations" && !/\((?:observable entity|finding)\)$/.test(name)) return testName({ concepts: { x: { vocabulary: "LOINC", domain: "Measurement", code: "", name } } }, "x");
  return capital(plain(name.replace(/ {2,}/g, ", ")));
}

export interface StandardCode {
  table: string;
  id: string;
  vocabulary: string;
  code: string;
  name: string;
}
const standardOf = (to: CodeAccount["to"]): StandardCode | undefined => to && { table: OMOP_TABLE[to.kind], id: to.id, vocabulary: vocab(to.vocabulary), code: to.code, name: to.name };

/** One code of this patient: how often, what became of it, and its latest line. */
export interface StoryCode {
  key: string;
  file: RawFile;
  code: string;
  /** As written in the file, and as people read it. */
  raw: string;
  name: string;
  fate: Fate;
  n: number;
  to?: StandardCode;
  /** The decision of the review step it waits for. */
  decision?: string;
  latest: { cells: string[]; when: string; day: string; value: string; reason: string; visit: string; same?: boolean; shared?: boolean };
}
/** One code of everybody. */
export interface AllCode {
  file: RawFile;
  code: string;
  name: string;
  fate: Fate;
  n: number;
  people: number;
  to?: StandardCode;
}

export interface StoryFile {
  file: RawFile;
  label: string;
  columns: string[];
  /** This patient's records, the ones left out on purpose apart. */
  rows: number;
  left: number;
  all: number;
  lines: string[][];
  notices: string[];
}

export type WordKind = "substance" | "strength" | "form" | "brand" | "size" | "what" | "quantity" | "where" | "how" | "stage" | "cause" | "past" | "";
export interface Word {
  t: string;
  k: WordKind;
}
export interface WordRow {
  words: Word[];
  own: boolean;
}

export interface VisitFile {
  file: RawFile;
  label: string;
  total: number;
  rows: { name: string; value: string; reason: string }[];
}
export interface StoryVisit {
  id: number;
  day: string;
  time: string;
  kind: string;
  name: string;
  reason: string;
  files: VisitFile[];
  /** Records of this visit that carry another day. */
  otherDay: { label: string; day: string } | null;
}

export interface Tally {
  rows: number;
  fates: Record<Fate, number>;
  left: number;
}
export interface FileTally extends Tally {
  file: RawFile;
  label: string;
}

export interface StoryDecision {
  id: string;
  title: string;
  why: string;
  approve: string;
  n: number;
  people: number;
  mine: number;
  /** What it is about, for "records" in a sentence. */
  unit: string;
  examples: { raw: string; to: string }[];
}
export interface StoryQuestion {
  id: string;
  question: string;
  why: string;
  decision: string | null;
  before: number;
  after: number;
}

export interface RawStory {
  opens_on: string;
  framing: string;
  stages: RawStoryFile["stages"];
  who: { no: number; label: string };
  patients: number;
  files: StoryFile[];
  words: { title: string; hint: string; rows: WordRow[] }[];
  visits: StoryVisit[];
  /** The visit shown first: the one with the most files. */
  visit: number;
  codes: StoryCode[];
  allCodes: AllCode[];
  mine: { total: Tally; files: FileTally[] };
  all: { total: Tally; files: FileTally[]; omop: number };
  unexplained: { mine: number; all: number };
  values: { checked: number; same: number };
  findings: { id: string; title: string; text: string; parts?: [string, number][] }[];
  decisions: StoryDecision[];
  questions: StoryQuestion[];
  /** This patient's flags of the quality checks, and those of everybody (added by the server). */
  flags?: Mine;
  quality?: QualityView;
}

const LINES = 30;
const fmt = (n: number) => n.toLocaleString("en-GB");
const people = (n: number) => `${fmt(n)} ${n === 1 ? "person" : "people"}`;
export const dayText = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : iso);

// ---------- step 1: the files ----------

const CATEGORY = ["laboratory", "vital-signs", "exam", "imaging", "procedure", "social-history", "therapy", "survey", ""];
export const lineOf = (f: RawFile, r: RawRow) => RAW_COLUMNS[f].map((c) => (c === "VISIT" ? "…" : cell(f, r, c)));

function notices(f: RawFile, rows: RawRow[], a: RawAccount): string[] {
  const out: string[] = [];
  if (rows.length) out.push(rows.some((r) => rawWhen(f, r).includes("T")) ? "Date and time, in world time (the Z at the end)" : "A date without a time");
  const s = a.systems[f];
  if (s === "unknown") out.push("The code system is given as “Unknown”");
  else if (s === false && f !== "encounters") out.push("The file does not say which code system it uses");
  if (f === "observations") {
    out.push("Numbers, words and answers share one column");
    const u = a.units[0];
    if (u) out.push(`One test in two units: ${readable("observations", u.name)} in ${u.units.slice(0, 2).map(([x]) => x).join(" and in ")}`);
  }
  if (f === "medications" && a.openEnd.medicines) out.push(`${fmt(a.openEnd.medicines)} of ${fmt(a.openEnd.checked)} lines of all patients have no end date`);
  if (f === "conditions" && a.days.nextDay) out.push(`${fmt(a.days.nextDay)} of ${fmt(a.days.checked)} diagnoses carry the day after their visit began`);
  return out;
}

function storyFiles(t: TracedPatient, a: RawAccount, c: RawStoryFile): StoryFile[] {
  return RAW_FILES.map((f) => {
    // The latest lines first; of one day, results in reading order. Only the days that are shown are put in that order.
    const rows = t.rows[f];
    const days = [...new Set(rows.map((r) => rawDay(f, r)))].sort((a, b) => b.localeCompare(a));
    const shown: RawRow[] = [];
    for (const d of days) {
      if (shown.length >= LINES) break;
      const own = rows.filter((r) => rawDay(f, r) === d);
      shown.push(...(f === "observations" ? byNumber(own, readingOrder) : own));
    }
    return { file: f, label: c.files[f], columns: RAW_COLUMNS[f].map((x) => (x === "VISIT" ? "…" : x)), rows: rows.length, left: t.left[f] ?? 0, all: a.files.find((x) => x.file === f)?.rows ?? 0, lines: shown.slice(0, LINES).map((r) => lineOf(f, r)), notices: notices(f, rows, a) };
  });
}

// ---------- step 2: the words ----------

/** A medicine's name taken apart: size, substance, strength, form and brand. Every letter of the name stays. */
export function medicineWords(name: string): Word[] {
  const out: Word[] = [];
  let rest = name;
  let tail: Word[] = [];
  const brand = /\s*\[[^\]]+\]\s*$/.exec(rest);
  if (brand) {
    tail = [{ t: brand[0], k: "brand" }];
    rest = rest.slice(0, brand.index);
  }
  const pack = /^(\{\d+ \()(.*)(\) \} Pack)$/.exec(rest);
  // A pack can hold two kinds of tablets: "{21 (A) / 7 (B) } Pack".
  if (pack) return [{ t: pack[1], k: "size" }, ...pack[2].split(/(\) \/ \d+ \()/).flatMap((x, i): Word[] => (i % 2 ? [{ t: x, k: "size" }] : medicineWords(x))), { t: pack[3], k: "form" }, ...tail];
  const size = /^(?:NDA\d+ )?(?:(?:Abuse-Deterrent|Breath-Actuated) )?(?:[\d.]+ (?:ML|HR|ACTUAT|DAY) )*/i.exec(rest)![0];
  if (size) {
    out.push({ t: size, k: "size" });
    rest = rest.slice(size.length);
  }
  const strength = /\s?\b\d[\d.]*\s?(?:MG|MCG|UG|UNT|MEQ|MMOL|ML|%|BAU|CELLS)(?:\/(?:[\d.]+\s?)?(?:ML|HR|ACTUAT|MG))?(?=\s|$)/gi;
  let at = 0;
  for (let m = strength.exec(rest); m; m = strength.exec(rest)) {
    const before = rest.slice(at, m.index);
    const slash = /^\s*\/\s*/.exec(before)?.[0] ?? "";
    if (slash) out.push({ t: slash, k: "" });
    if (before.length > slash.length) out.push({ t: before.slice(slash.length), k: "substance" });
    out.push({ t: m[0], k: "strength" });
    at = m.index + m[0].length;
  }
  if (rest.slice(at)) out.push({ t: rest.slice(at), k: at ? "form" : "substance" });
  return [...out, ...tail];
}
/** A test's name: what is measured, which quantity, where and how. */
export function testWords(name: string): Word[] {
  // "Cholesterol in LDL [Mass/volume] in Serum": the first "in" belongs to what is measured.
  const m = /^(.*?)(\s*\[[^\]]+\])(\s+(?:in|of) (?:(?!\s+by\s).)+)?(\s+by .+)?$/.exec(name) ?? /^(.*?)()(\s+(?:in|of) (?:(?!\s+by\s).)+)?(\s+by .+)?$/.exec(name);
  if (!m) return [{ t: name, k: "what" }];
  return ([[m[1], "what"], [m[2], "quantity"], [m[3], "where"], [m[4], "how"]] as [string | undefined, WordKind][]).filter(([t]) => t).map(([t, k]) => ({ t: t!, k }));
}
/** A diagnosis with a stage, a cause or a past event in its words; null when there is nothing but the name. */
export function diagnosisWords(name: string): Word[] | null {
  const tag = /\s*\((?:disorder|finding|situation)\)$/.exec(name)?.[0] ?? "";
  const body = name.slice(0, name.length - tag.length);
  const past = /^History of /.exec(body);
  const m = past ? null : /\s+(?:(?:TNM )?stage \d\b.*|due to .+)$/i.exec(body);
  if (!m && !past) return null;
  const words: Word[] = past ? [{ t: past[0], k: "past" }, { t: body.slice(past[0].length), k: "" }] : [{ t: body.slice(0, m!.index), k: "" }, { t: m![0], k: /due to/i.test(m![0]) ? "cause" : "stage" }];
  return tag ? [...words, { t: tag, k: "" }] : words;
}

const READ_FIRST = [/^Hemoglobin A1c/, /^Glomerular filtration/, /^Creatinine/, /^Cholesterol in LDL/, /^Glucose/, /^Hemoglobin \[/, /^Triglyceride/, /^(Systolic|Diastolic)/, /^Potassium/, /^Cholesterol/, /^Leukocytes/, /^Body mass index/, /^Body weight/i];
const firsts = new Map<string, number>();
const first = (name: string) => {
  let had = firsts.get(name);
  if (had === undefined) {
    if (firsts.size > 5000) firsts.clear();
    const i = READ_FIRST.findIndex((re) => re.test(name));
    firsts.set(name, (had = i < 0 ? READ_FIRST.length : i));
  }
  return had;
};
/** Results in the order a clinician reads them: laboratory before vital signs, the telling tests first. */
const readingOrder = (r: RawRow) => CATEGORY.indexOf(cell("observations", r, "CATEGORY")) * 100 + first(cell("observations", r, "DESCRIPTION"));
/** Sorted by a number worked out once per row: a long history has thousands of results. */
function byNumber(rows: RawRow[], of: (r: RawRow) => number): RawRow[] {
  return rows.map((r) => [of(r), r] as const).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}

function words(codes: StoryCode[], a: RawAccount): RawStory["words"] {
  const own = (f: RawFile) => codes.filter((c) => c.file === f);
  const others = (f: RawFile, have: Set<string>, ok: (name: string) => boolean) => a.codes.filter((c) => c.file === f && !have.has(c.code) && ok(c.name));
  const rows = (f: RawFile, parts: (name: string) => Word[] | null, n: number, rank: (name: string) => number): WordRow[] => {
    const mine = own(f).filter((c) => parts(c.raw)).sort((x, y) => rank(x.raw) - rank(y.raw)).slice(0, n);
    const more = others(f, new Set(own(f).map((c) => c.code)), (name) => !!parts(name) && !/^History of/.test(name)).sort((x, y) => rank(x.name) - rank(y.name) || y.n - x.n).slice(0, Math.max(0, n - mine.length));
    return [...mine.map((c) => ({ words: parts(c.raw)!, own: true })), ...more.map((c) => ({ words: parts(c.name)!, own: false }))];
  };
  const stage = a.codes.find((c) => c.file === "conditions" && /lung.*stage/i.test(c.name));
  const dx = rows("conditions", diagnosisWords, 4, (n) => (/stage/i.test(n) ? 0 : /due to/i.test(n) ? 1 : 2));
  // The stage of a cancer is the example the later steps come back to.
  if (stage && !dx.some((r) => /lung.*stage/i.test(r.words.map((w) => w.t).join("")))) dx.splice(Math.min(dx.length, 3), 1, { words: diagnosisWords(stage.name)!, own: false });
  return [
    { title: "Medicines", hint: "Substance, strength and form in one name", rows: rows("medications", medicineWords, 5, (n) => -medicineWords(n).length) },
    { title: "Diagnoses", hint: "A stage, a cause or a past event", rows: dx },
    { title: "Tests", hint: "What is measured, which quantity, where and how", rows: rows("observations", (n) => (testWords(n).length > 1 ? testWords(n) : null), 5, first) },
  ].filter((g) => g.rows.length);
}

// ---------- step 3: one visit ----------

const CLASS: Record<string, string> = { ambulatory: "Outpatient visit", wellness: "Check-up", outpatient: "Outpatient visit", urgentcare: "Urgent care", inpatient: "Hospital stay", emergency: "Emergency", virtual: "Video or phone visit", home: "Home visit", hospice: "Hospice", snf: "Nursing facility" };
export const visitKind = (cls: string) => CLASS[cls.toLowerCase()] ?? capital(cls);
const VISITS = 10;
const PER_FILE = 7;

export function valueText(f: RawFile, r: RawRow): string {
  if (f === "observations") {
    const v = cell(f, r, "VALUE");
    const u = cell(f, r, "UNITS");
    return [/^-?\d/.test(v) ? v : capital(plain(v)), unitOf({ concepts: {} }, { start: "", concept: "", unit: `~${u}` })].filter(Boolean).join(" ").replace(/ %$/, "%");
  }
  if (f === "supplies") return cell(f, r, "QUANTITY");
  if (f === "allergies") return [cell(f, r, "DESCRIPTION1"), cell(f, r, "DESCRIPTION2")].filter(Boolean).map((x) => plain(x)).join(", ");
  if (f === "imaging_studies") return `${cell(f, r, "IMAGES")} ${cell(f, r, "IMAGES") === "1" ? "image" : "images"}`;
  return "";
}
/** The same thing twice in one visit is one line. */
const once = <T extends { name: string; value: string; reason: string }>(xs: T[]) => [...new Map(xs.map((x) => [`${x.name}|${x.value}|${x.reason}`, x])).values()];
const reasonText = (f: RawFile, r: RawRow) => (RAW_COLUMNS[f].includes("REASONDESCRIPTION") ? capital(plain(cell(f, r, "REASONDESCRIPTION").replace(/ {2,}/g, ", "))) : "");

function storyVisits(t: TracedPatient, c: RawStoryFile): { visits: StoryVisit[]; best: number } {
  const by = new Map<number, Map<RawFile, RawRow[]>>();
  for (const f of RAW_FILES) {
    if (f === "encounters") continue;
    for (const r of t.rows[f]) {
      const v = visitOf(f, r);
      if (v === null) continue;
      let files = by.get(v);
      if (!files) by.set(v, (files = new Map()));
      const had = files.get(f);
      if (had) had.push(r);
      else files.set(f, [r]);
    }
  }
  const score = (v: number) => {
    const files = by.get(v)!;
    const why = (files.get("medications") ?? []).some((r) => reasonText("medications", r));
    return files.size * 100 + (why ? 60 : 0) + (files.has("conditions") ? 40 : 0) + Math.min(40, [...files.values()].reduce((n, x) => n + x.length, 0));
  };
  const picked = [...by.keys()].filter((v) => t.rows.encounters[v]).map((v) => [score(v), v] as const).sort((x, y) => y[0] - x[0] || y[1] - x[1]).slice(0, VISITS).map(([, v]) => v);
  const visits = picked.map((v): StoryVisit => {
    const e = t.rows.encounters[v];
    const when = rawWhen("encounters", e);
    const day = when.slice(0, 10);
    const files = by.get(v)!;
    const other = RAW_FILES.flatMap((f) => (files.get(f) ?? []).filter((r) => f === "conditions" && rawDay(f, r) !== day).map((r) => ({ label: c.files[f].toLowerCase(), day: rawDay(f, r) })))[0];
    return {
      id: v, day, time: when.slice(11, 16), kind: visitKind(cell("encounters", e, "ENCOUNTERCLASS")), name: readable("encounters", cell("encounters", e, "DESCRIPTION")), reason: reasonText("encounters", e),
      files: RAW_FILES.filter((f) => files.has(f)).map((f) => {
        const rows = byNumber(files.get(f)!, f === "observations" ? readingOrder : (r) => (reasonText(f, r) ? 0 : 1));
        return { file: f, label: c.files[f], total: rows.length, rows: once(rows.map((r) => ({ name: readable(f, rawName(f, r)), value: valueText(f, r), reason: reasonText(f, r) }))).slice(0, PER_FILE) };
      }),
      otherDay: other ?? null,
    };
  });
  return { visits: visits.sort((x, y) => y.day.localeCompare(x.day)), best: picked[0] ?? -1 };
}

// ---------- step 4: every code ----------

function storyCodes(t: TracedPatient): StoryCode[] {
  const by = new Map<string, StoryCode>();
  const latest = new Map<StoryCode, number>();
  for (const f of RAW_FILES)
    t.rows[f].forEach((r, i) => {
      const tr = t.traces[f][i];
      const code = rawCode(f, r);
      const key = `${f}|${code}|${tr.fate}|${tr.concept ?? ""}`;
      const day = rawDay(f, r);
      let c = by.get(key);
      if (!c) {
        const to = tr.concept ? t.concepts[tr.concept] : undefined;
        by.set(key, (c = { key, file: f, code, raw: rawName(f, r), name: readable(f, rawName(f, r)), fate: tr.fate, n: 0, ...(to ? { to: standardOf({ kind: tr.kind!, id: tr.concept!, vocabulary: to.vocabulary, code: to.code, name: to.name }) } : {}), latest: { cells: [], when: "", day: "", value: "", reason: "", visit: "" } }));
      }
      c.n++;
      if (day >= c.latest.day) {
        c.latest.day = day;
        latest.set(c, i);
      }
    });
  for (const [c, i] of latest) {
    const f = c.file;
    const r = t.rows[f][i];
    const tr = t.traces[f][i];
    const v = visitOf(f, r);
    const e = v === null ? undefined : t.rows.encounters[v];
    c.latest = { cells: lineOf(f, r), when: rawWhen(f, r), day: c.latest.day, value: valueText(f, r), reason: reasonText(f, r), visit: e ? `${visitKind(cell("encounters", e, "ENCOUNTERCLASS"))}, ${dayText(rawDay("encounters", e))}` : "", ...(tr.value !== undefined ? { same: tr.value === 1 } : {}), ...(tr.shared ? { shared: true } : {}) };
  }
  return [...by.values()].sort((x, y) => RAW_FILES.indexOf(x.file) - RAW_FILES.indexOf(y.file) || y.n - x.n || x.name.localeCompare(y.name));
}

// ---------- step 5: every record ----------

const noFates = (): Record<Fate, number> => ({ same: 0, changed: 0, visit: 0, aside: 0 });
const total = (files: Tally[]): Tally => files.reduce<Tally>((s, f) => ({ rows: s.rows + f.rows, left: s.left + f.left, fates: { same: s.fates.same + f.fates.same, changed: s.fates.changed + f.fates.changed, visit: s.fates.visit + f.fates.visit, aside: s.fates.aside + f.fates.aside } }), { rows: 0, left: 0, fates: noFates() });

function findings(a: RawAccount, c: RawStoryFile): RawStory["findings"] {
  const out: RawStory["findings"] = [];
  if (a.values.checked) out.push({ id: "values", title: a.values.same === a.values.checked ? "Every value is the same" : "Values that differ", text: `${fmt(a.values.same)} of ${fmt(a.values.checked)} results in OMOP have exactly the value of their raw line.` });
  const visits = a.files.find((f) => f.file === "encounters");
  if (visits?.shared) out.push({ id: "visits", title: "Visits joined", text: `${fmt(visits.fates.visit)} raw visits are ${fmt(visits.fates.visit - visits.shared)} in OMOP: ${fmt(visits.shared)} fell on the same day or in the same hospital stay as another.` });
  const wrong = a.deaths.filter((d) => d.raw !== d.omop);
  if (wrong.length) {
    const days = wrong.map((d) => Math.round((Date.parse(d.omop) - Date.parse(d.raw)) / 86_400_000));
    const lo = Math.min(...days), hi = Math.max(...days);
    out.push({ id: "deaths", title: "Dates of death", text: `${fmt(wrong.length)} of ${fmt(a.deaths.length)} are ${lo === hi ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}`} ${hi === 1 ? "day" : "days"} later in OMOP than in the patients file. OMOP has the day of the certificate.` });
  }
  if (a.days.nextDay) out.push({ id: "days", title: "Two dates for one visit", text: `${fmt(a.days.nextDay)} of ${fmt(a.days.checked)} diagnoses carry the day after their visit began. Most likely because visits are written in world time and diagnoses with a local date.` });
  const checked = new Set(c.quality.checks.map((q) => q.code));
  for (const u of a.units.filter((x) => !checked.has(x.code)).slice(0, 2)) out.push({ id: `unit-${u.code}`, title: `Two units: ${readable("observations", u.name)}`, text: c.unit_notes[u.code] ?? "The files hold this test in more than one unit.", parts: u.units.map(([x, n]) => [x, n]) });
  return out;
}

// ---------- steps 6 and 7: decisions and questions ----------

/** Whether a code is what a decision is about. */
function fitsDecision(d: RawStoryFile["decisions"][number]) {
  const re = d.match ? new RegExp(d.match, "i") : null;
  return (x: { file: RawFile; code: string; fate: Fate; name: string; to?: { name: string } }) =>
    x.file === d.file && (d.kind === "aside" ? x.fate === "aside" && (!re || re.test(x.name)) : d.kind === "detail" ? x.fate === "changed" && re!.test(x.name) && !re!.test(x.to?.name ?? "") : d.kind === "unit" && x.code === d.code);
}

/** The decisions as they are for everybody; `mine` is counted per patient. */
function everybodysDecisions(a: RawAccount, c: RawStoryFile): StoryDecision[] {
  return c.decisions.flatMap((d): StoryDecision[] => {
    const base = { id: d.id, title: d.title, why: d.why, approve: d.approve, mine: 0 };
    if (d.kind === "death") {
      const wrong = a.deaths.filter((x) => x.raw !== x.omop);
      return wrong.length ? [{ ...base, unit: "dates", n: wrong.length, people: wrong.length, examples: wrong.slice(0, 3).map((x) => ({ raw: dayText(x.raw), to: `OMOP: ${dayText(x.omop)}` })) }] : [];
    }
    if (d.kind === "unit") {
      const u = a.units.find((x) => x.code === d.code);
      if (!u) return [];
      return [{ ...base, unit: "results", n: u.units.reduce((n, [, k]) => n + k, 0), people: u.people.length, examples: u.units.map(([x, n]) => ({ raw: x, to: `${fmt(n)} results` })) }];
    }
    const fits = fitsDecision(d);
    const hit = a.codes.filter(fits);
    if (!hit.length) return [];
    // Visits of one kind share one code: they are told by their code's name.
    return [{ ...base, unit: d.file === "encounters" ? "visits" : d.file === "immunizations" ? "doses" : "records", n: hit.reduce((n, x) => n + x.n, 0), people: new Set(hit.flatMap((x) => x.people)).size, examples: hit.slice(0, 4).map((x) => ({ raw: `${x.code} ${readable(x.file, x.name)}`, to: x.to ? `${vocab(x.to.vocabulary)} ${x.to.code} ${plain(x.to.name)}` : `${fmt(x.n)} kept aside` })) }];
  });
}

export function storyQuestions(a: RawAccount, c: RawStoryFile): StoryQuestion[] {
  return c.questions.flatMap((q): StoryQuestion[] => {
    const base = { id: q.id, question: q.question, why: q.why, decision: q.decision ?? null };
    if (q.kind === "death") return a.deaths.length ? [{ ...base, before: a.deaths.filter((d) => d.raw === d.omop).length, after: a.deaths.length }] : [];
    if (q.kind === "unit") {
      const u = a.units.find((x) => x.code === q.code);
      return u ? [{ ...base, before: u.people.length - u.both.length, after: u.people.length }] : [];
    }
    const re = new RegExp(q.match!, "i");
    const hit = a.codes.filter((x) => x.file === q.file && re.test(x.name));
    const who = (xs: typeof hit) => new Set(xs.flatMap((x) => x.people)).size;
    const after = who(hit);
    return after ? [{ ...base, before: who(hit.filter((x) => x.fate !== "aside" && (x.fate !== "changed" || re.test(x.to!.name)))), after }] : [];
  });
}

/** What is the same for every patient of an upload, worked out once. */
interface Everybody {
  decisions: StoryDecision[];
  /** Which decision a code waits for. */
  decisionOf: (x: { file: RawFile; code: string; fate: Fate; name: string; to?: { name: string } }) => string | undefined;
  questions: StoryQuestion[];
  findings: RawStory["findings"];
  allCodes: AllCode[];
  all: RawStory["all"];
}
const everybody = new WeakMap<RawAccount, { words: RawStoryFile; value: Everybody }>();
function forEverybody(a: RawAccount, c: RawStoryFile): Everybody {
  const had = everybody.get(a);
  if (had?.words === c) return had.value;
  const all = a.files.map((f): FileTally => ({ file: f.file, label: c.files[f.file], rows: f.rows, fates: f.fates, left: f.left }));
  const of = (fate: Fate) => a.codes.filter((x) => x.fate === fate);
  const told = [...of("changed"), ...of("aside"), ...of("visit"), ...of("same").slice(0, 60)];
  const fits = c.decisions.map((d) => [d.id, fitsDecision(d)] as const);
  const value: Everybody = {
    decisions: everybodysDecisions(a, c),
    decisionOf: (x) => fits.find(([, f]) => f(x))?.[0],
    questions: storyQuestions(a, c),
    findings: findings(a, c),
    allCodes: told.map((x) => ({ file: x.file, code: x.code, name: readable(x.file, x.name), fate: x.fate, n: x.n, people: x.people.length, ...(x.to ? { to: standardOf(x.to) } : {}) })),
    all: { total: total(all), files: all, omop: a.omop },
  };
  everybody.set(a, { words: c, value });
  return value;
}

export function buildStory(t: TracedPatient, a: RawAccount, c: RawStoryFile, label: string): RawStory {
  const same = forEverybody(a, c);
  const codes = storyCodes(t);
  const mineOf = new Map<string, number>();
  for (const x of codes) {
    const id = same.decisionOf({ file: x.file, code: x.code, fate: x.fate, name: x.raw, to: x.to });
    if (!id) continue;
    x.decision = id;
    mineOf.set(id, (mineOf.get(id) ?? 0) + x.n);
  }
  const wrongDeath = a.deaths.some((d) => d.no === t.no && d.raw !== d.omop) ? 1 : 0;
  const v = storyVisits(t, c);
  const mine = RAW_FILES.map((f): FileTally => {
    const fates = noFates();
    for (const x of t.traces[f]) fates[x.fate]++;
    return { file: f, label: c.files[f], rows: t.rows[f].length + (t.left[f] ?? 0), fates, left: t.left[f] ?? 0 };
  });
  const isDeath = new Set(c.decisions.filter((d) => d.kind === "death").map((d) => d.id));
  return {
    opens_on: c.opens_on, framing: c.framing, stages: c.stages, who: { no: t.no, label }, patients: a.patients,
    files: storyFiles(t, a, c), words: words(codes, a), visits: v.visits, visit: v.best, codes, allCodes: same.allCodes,
    mine: { total: total(mine), files: mine }, all: same.all,
    unexplained: { mine: t.unexplained, all: a.unexplained }, values: a.values,
    findings: same.findings, decisions: same.decisions.map((d) => ({ ...d, mine: isDeath.has(d.id) ? wrongDeath : (mineOf.get(d.id) ?? 0) })), questions: same.questions,
  };
}
export { people as peopleText };

// ---------- the conversion of one patient, record by record ----------

export const FATE_TEXT: Record<Fate, string> = { same: "Same code", changed: "New standard code", visit: "Loaded as a visit of its kind", aside: "Kept aside: no match" };
const quote = (v: string | number) => {
  const s = String(v);
  const safe = /^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export function storyCsv(t: TracedPatient, c: RawStoryFile, label: string, flagged: (f: RawFile, i: number) => string = () => ""): string {
  const out: (string | number)[][] = [
    ["Synthetic patient (made with Synthea). First converted to OMOP with ETL-Synthea, not with BC Unify.", label],
    ["File", "Date as written", "Raw code", "Raw name", "Value", "Unit", "Given or done for", "Visit", "Result", "OMOP table", "Concept", "Vocabulary", "Standard code", "Standard name", "Flagged by a check"],
  ];
  for (const f of RAW_FILES)
    t.rows[f].forEach((r, i) => {
      const tr = t.traces[f][i];
      const to = tr.concept ? t.concepts[tr.concept] : null;
      const v = visitOf(f, r);
      const e = f === "encounters" ? r : v === null ? null : t.rows.encounters[v];
      out.push([c.files[f], rawWhen(f, r), rawCode(f, r), rawName(f, r), f === "observations" ? cell(f, r, "VALUE") : valueText(f, r), f === "observations" ? cell(f, r, "UNITS") : "", RAW_COLUMNS[f].includes("REASONDESCRIPTION") ? cell(f, r, "REASONDESCRIPTION") : "", e ? `${visitKind(cell("encounters", e, "ENCOUNTERCLASS"))} ${rawDay("encounters", e)}` : "", tr.shared ? "Loaded as one with another visit" : FATE_TEXT[tr.fate], tr.kind ? OMOP_TABLE[tr.kind] : "", tr.concept ?? "", to ? vocab(to.vocabulary) : "", to?.code ?? "", to?.name ?? "", flagged(f, i)]);
    });
  return `\uFEFF${out.map((l) => l.map(quote).join(",")).join("\r\n")}\r\n`;
}
