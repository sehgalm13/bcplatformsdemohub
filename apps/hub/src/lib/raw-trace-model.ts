/**
 * What each raw record became in OMOP. The raw files of the detailed patients (`raw-pack.ts`) are paired with the uploaded OMOP
 * patients, then every raw record is looked up in OMOP by its day and its original code, which OMOP keeps beside the standard
 * one. Nothing is inferred from names. Pure (unit-tested).
 */
import { plain, type DpConcept, type DpEntry, type DpKind, type DpPatient, type DpRecord } from "./detailed-patients-model";
import { cell, isSocial, RAW_COLUMNS, RAW_FILES, RAW_FORMAT, rawWhen, RawFilesError, visitOf, type RawFile, type RawHead, type RawPatient, type RawRow } from "./raw-pack";

/** "same": the code was kept; "changed": OMOP has another standard code for it; "visit": a visit, which OMOP keeps by its kind and not by its code; "aside": there is no record in OMOP. */
export const FATES = ["same", "changed", "visit", "aside"] as const;
export type Fate = (typeof FATES)[number];

/** Where a raw record went. `day` is OMOP's day, `value` 0 when the value differs, 1 when it is the same. */
export interface Trace {
  fate: Fate;
  kind?: DpKind;
  concept?: string;
  value?: 0 | 1;
  /** A visit loaded as one with another visit of that day or stay. */
  shared?: true;
}
export interface TracedPatient {
  no: number;
  sex: "F" | "M";
  born: number;
  /** The date of death as recorded, and OMOP's. */
  died: string | null;
  diedOmop: string | null;
  rows: Record<RawFile, RawRow[]>;
  traces: Record<RawFile, Trace[]>;
  left: Partial<Record<RawFile, number>>;
  /** Records in OMOP without a raw record: must be none. */
  unexplained: number;
  /** The standard concepts the traces name. */
  concepts: Record<string, DpConcept>;
}

const KINDS: readonly DpKind[] = ["condition", "drug", "measurement", "observation", "procedure", "device"];
/** The OMOP table a file mostly goes to: asked first when a code stands in two tables on one day. */
const HOME: Partial<Record<RawFile, DpKind>> = { conditions: "condition", medications: "drug", observations: "measurement", procedures: "procedure", allergies: "observation", devices: "device", supplies: "device" };
/** The code a record is looked up by. An imaging study has its procedure's. */
export const rawCode = (f: RawFile, r: RawRow) => cell(f, r, f === "imaging_studies" ? "PROCEDURE_CODE" : "CODE");
export const rawName = (f: RawFile, r: RawRow) => (f === "imaging_studies" ? `${cell(f, r, "MODALITY_DESCRIPTION")}, ${cell(f, r, "BODYSITE_DESCRIPTION")}` : cell(f, r, "DESCRIPTION"));
export const rawDay = (f: RawFile, r: RawRow) => rawWhen(f, r).slice(0, 10);

/** One line of the packed file as a patient; a line that is not what the hub's own page sends is refused. */
export function readRawPatient(line: string, no: number): RawPatient {
  const bad = (why: string): never => {
    throw new RawFilesError(`Patient ${no} in the raw files cannot be read: ${why}.`);
  };
  const p = JSON.parse(line) as RawPatient;
  if ((p.sex !== "F" && p.sex !== "M") || !Number.isInteger(p.born) || !p.rows || (p.died && !/^\d{4}-\d{2}-\d{2}$/.test(p.died))) bad("sex, year of birth or date of death");
  for (const f of RAW_FILES) {
    if (!Array.isArray(p.rows[f])) bad(`${f} is missing`);
    for (const r of p.rows[f]) {
      if (!Array.isArray(r) || r.length > RAW_COLUMNS[f].length || r.some((c) => typeof c !== "string" && typeof c !== "number")) bad(`a line of ${f}`);
      if (!/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/.test(rawWhen(f, r))) bad(`a date in ${f}`);
      if (f !== "encounters" && f !== "imaging_studies" && isSocial(`${cell(f, r, "DESCRIPTION")} ${cell(f, r, "CODE")}`)) bad(`a social answer in ${f}, which should have been left out`);
    }
  }
  return { sex: p.sex, born: p.born, died: p.died ?? null, rows: p.rows, left: p.left ?? {} };
}
export function readRawHead(line: string): RawHead {
  let h: RawHead | null = null;
  try {
    h = JSON.parse(line) as RawHead;
  } catch {}
  if (!h || h.format !== RAW_FORMAT || !(h.patients > 0) || !h.read) throw new RawFilesError("This is not a set of raw files made ready by the hub's own page. Choose the csv folder again.");
  return h;
}

// ---------- which raw patient is which OMOP patient ----------

/** A short number for a day and a code (FNV-1a). */
function mark(day: string, code: string): number {
  let h = 2166136261;
  const s = `${day}|${code}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const sourceCode = (p: DpPatient, r: DpRecord) => p.concepts[r.source ?? r.concept]?.code ?? "";
/** Every day and original code of an OMOP patient. */
export function marksOf(p: DpPatient): Set<number> {
  const out = new Set<number>();
  for (const k of KINDS) for (const r of p.records[k]) out.add(mark(r.start, sourceCode(p, r)));
  return out;
}
/** Enough of an OMOP patient's days and codes must be in the raw files: all but a rounding of time zones. */
const ENOUGH = 0.95;
/**
 * The OMOP patient a raw patient is: same sex and year of birth, and nearly all OMOP records are in the raw files. Null when
 * nobody fits, or when two fit, which would be a guess.
 */
export function pairWith(raw: RawPatient, entries: Pick<DpEntry, "no" | "sex" | "born">[], marks: Map<number, Set<number>>): number | null {
  const own = new Set<number>();
  for (const f of RAW_FILES) if (f !== "encounters") for (const r of raw.rows[f]) own.add(mark(rawDay(f, r), rawCode(f, r)));
  const fits = entries.filter((e) => {
    if (e.sex !== raw.sex || e.born !== raw.born) return false;
    const m = marks.get(e.no);
    if (!m?.size) return false;
    let hit = 0;
    for (const x of m) if (own.has(x)) hit++;
    return hit / m.size >= ENOUGH;
  });
  return fits.length === 1 ? fits[0].no : null;
}

// ---------- every record ----------

const words = (s: string) => plain(s).toLowerCase().replace(/[^a-z0-9.%]+/g, " ").trim();
/** Whether OMOP holds the value the raw line has: the number to three decimals, or the same words. */
export function sameValue(p: Pick<DpPatient, "concepts">, r: DpRecord, value: string): boolean {
  if (/^-?\d+(\.\d+)?$/.test(value)) {
    const n = r.num ?? (r.text !== undefined && /^-?\d+(\.\d+)?$/.test(r.text) ? Number(r.text) : null);
    return n !== null && Math.abs(n - Number(value)) < 0.00051;
  }
  const w = words(value);
  // OMOP cuts a long answer off after about 50 characters.
  const cut = !!r.text && r.text.length >= 40 && value.replace(/[,;|\s]+/g, " ").startsWith(r.text);
  return cut || (!!r.text && words(r.text) === w) || (!!r.value && words(p.concepts[r.value]?.name ?? "") === w);
}

/**
 * The kinds of visit OMOP can have for a class of encounter, its own first: an outpatient or emergency visit during a hospital
 * stay is loaded with the stay. The other classes (home, video, hospice, nursing) have no kind of their own.
 */
const VISIT_KINDS: Record<string, string[]> = { ambulatory: ["9202", "9201"], wellness: ["9202", "9201"], outpatient: ["9202", "9201"], emergency: ["9203", "9201"], urgentcare: ["9203", "9201"], inpatient: ["9201"] };

export function traceRaw(raw: RawPatient, p: DpPatient): TracedPatient {
  const by = new Map<string, { kind: DpKind; r: DpRecord; used: boolean }[]>();
  for (const kind of KINDS)
    for (const r of p.records[kind]) {
      const key = `${r.start}|${sourceCode(p, r)}`;
      const had = by.get(key);
      if (had) had.push({ kind, r, used: false });
      else by.set(key, [{ kind, r, used: false }]);
    }
  const concepts: Record<string, DpConcept> = {};
  const traces = {} as Record<RawFile, Trace[]>;
  for (const f of RAW_FILES) {
    if (f === "encounters") continue;
    traces[f] = raw.rows[f].map((r): Trace => {
      const code = rawCode(f, r);
      const free = (code && by.get(`${rawDay(f, r)}|${code}`)?.filter((x) => !x.used)) || [];
      const value = f === "observations" ? cell(f, r, "VALUE") : "";
      const hit = (value && free.find((x) => sameValue(p, x.r, value))) || free.find((x) => x.kind === HOME[f]) || free[0];
      if (!hit) return { fate: "aside" };
      hit.used = true;
      concepts[hit.r.concept] = p.concepts[hit.r.concept];
      return { fate: p.concepts[hit.r.concept].code === code ? "same" : "changed", kind: hit.kind, concept: hit.r.concept, ...(value ? { value: sameValue(p, hit.r, value) ? 1 : 0 } : {}) };
    });
  }
  // Visits: the one of its kind that began that day, or the visit or stay it lies in; several of one day are loaded as one. A
  // class without a kind of its own counts as loaded only when that day has a visit nobody else accounts for.
  const taken = new Set<DpRecord>();
  const visits: Trace[] = raw.rows.encounters.map(() => ({ fate: "aside" }));
  const known = (r: RawRow) => VISIT_KINDS[cell("encounters", r, "ENCOUNTERCLASS").toLowerCase()];
  for (const own of [true, false])
    raw.rows.encounters.forEach((r, i) => {
      const kinds = known(r);
      if (!!kinds !== own) return;
      const day = rawDay("encounters", r);
      const open = p.records.visit.filter((v) => v.start <= day && (v.end ?? v.start) >= day);
      const v = kinds ? (open.find((x) => x.start === day && x.concept === kinds[0] && !taken.has(x)) ?? open.find((x) => x.start === day && x.concept === kinds[0]) ?? kinds.map((k) => open.find((x) => x.concept === k)).find(Boolean)) : open.find((x) => x.start === day && !taken.has(x));
      if (!v) return;
      concepts[v.concept] = p.concepts[v.concept];
      visits[i] = { fate: "visit", kind: "visit", concept: v.concept, ...(taken.has(v) ? { shared: true as const } : {}) };
      taken.add(v);
    });
  traces.encounters = visits;
  let unexplained = p.records.visit.filter((v) => !taken.has(v)).length;
  for (const list of by.values()) for (const x of list) if (!x.used) unexplained++;
  return { no: p.no, sex: p.sex, born: p.born, died: raw.died, diedOmop: p.died, rows: raw.rows, traces, left: raw.left, unexplained, concepts };
}

// ---------- everybody together ----------

/** One code of one file and what became of it, with the patients who have it (their numbers). */
export interface CodeAccount {
  file: RawFile;
  code: string;
  name: string;
  fate: Fate;
  n: number;
  people: number[];
  to?: { kind: DpKind; id: string; vocabulary: string; code: string; name: string };
}
export interface FileAccount {
  file: RawFile;
  /** Records in the file, the left out ones included. An imaging study is one record. */
  rows: number;
  fates: Record<Fate, number>;
  left: number;
  /** Visits loaded as one with another. */
  shared: number;
  tables: Partial<Record<DpKind, number>>;
}
export interface RawAccount {
  /** The OMOP upload these files belong to. */
  batch: string;
  patients: number;
  files: FileAccount[];
  codes: CodeAccount[];
  unexplained: number;
  omop: number;
  values: { checked: number; same: number };
  /** Tests written in more than one unit: how often each, and who has several. */
  units: { code: string; name: string; units: [string, number][]; people: number[]; both: number[] }[];
  /** Diagnoses dated against their visit. */
  days: { checked: number; nextDay: number };
  deaths: { no: number; raw: string; omop: string }[];
  /** Medicines without an end. */
  openEnd: { medicines: number; checked: number };
  /** Files whose lines do not say which code system they use; and those that say "Unknown". */
  systems: Partial<Record<RawFile, boolean | "unknown">>;
}

const DAY = 86_400_000;
export class AccountBook {
  private files = new Map<RawFile, FileAccount>();
  private codes = new Map<string, CodeAccount & { who: Set<number> }>();
  private units = new Map<string, { name: string; units: Map<string, number>; who: Map<number, Set<string>> }>();
  private sum = { patients: 0, unexplained: 0, omop: 0, checked: 0, same: 0, days: 0, next: 0, open: 0, meds: 0, unknown: 0 };
  private deaths: RawAccount["deaths"] = [];
  constructor(private head: RawHead) {
    for (const f of RAW_FILES) this.files.set(f, { file: f, rows: 0, fates: { same: 0, changed: 0, visit: 0, aside: 0 }, left: 0, shared: 0, tables: {} });
  }

  add(t: TracedPatient, omopRows: number) {
    this.sum.patients++;
    this.sum.unexplained += t.unexplained;
    this.sum.omop += omopRows;
    if (t.died && t.diedOmop) this.deaths.push({ no: t.no, raw: t.died, omop: t.diedOmop });
    for (const f of RAW_FILES) {
      const a = this.files.get(f)!;
      a.left += t.left[f] ?? 0;
      a.rows += t.rows[f].length + (t.left[f] ?? 0);
      t.rows[f].forEach((r, i) => {
        const tr = t.traces[f][i];
        a.fates[tr.fate]++;
        if (tr.shared) a.shared++;
        else if (tr.kind) a.tables[tr.kind] = (a.tables[tr.kind] ?? 0) + 1;
        if (tr.value !== undefined) {
          this.sum.checked++;
          this.sum.same += tr.value;
        }
        this.code(f, r, tr, t);
        if (f === "observations" && cell(f, r, "TYPE") === "numeric" && cell(f, r, "UNITS")) this.unit(r, t.no);
        if (f === "medications") {
          this.sum.meds++;
          if (!cell(f, r, "STOP")) this.sum.open++;
        }
        if (f === "allergies" && /unknown/i.test(cell(f, r, "SYSTEM"))) this.sum.unknown++;
        if (f === "conditions") {
          const v = visitOf(f, r);
          const visit = v === null ? undefined : t.rows.encounters[v];
          if (visit) {
            this.sum.days++;
            if (Date.parse(rawDay(f, r)) - Date.parse(rawDay("encounters", visit)) === DAY) this.sum.next++;
          }
        }
      });
    }
  }
  private code(f: RawFile, r: RawRow, tr: Trace, t: TracedPatient) {
    const code = rawCode(f, r);
    const key = `${f}|${code}|${tr.fate}|${tr.concept ?? ""}`;
    let c = this.codes.get(key);
    if (!c) {
      const to = tr.concept ? t.concepts[tr.concept] : undefined;
      this.codes.set(key, (c = { file: f, code, name: rawName(f, r), fate: tr.fate, n: 0, people: [], who: new Set(), ...(to ? { to: { kind: tr.kind!, id: tr.concept!, vocabulary: to.vocabulary, code: to.code, name: to.name } } : {}) }));
    }
    c.n++;
    c.who.add(t.no);
  }
  private unit(r: RawRow, no: number) {
    const code = cell("observations", r, "CODE");
    const u = cell("observations", r, "UNITS");
    let e = this.units.get(code);
    if (!e) this.units.set(code, (e = { name: cell("observations", r, "DESCRIPTION"), units: new Map(), who: new Map() }));
    e.units.set(u, (e.units.get(u) ?? 0) + 1);
    const mine = e.who.get(no);
    if (mine) mine.add(u);
    else e.who.set(no, new Set([u]));
  }

  account(batch: string): RawAccount {
    const s = this.sum;
    return {
      batch,
      patients: s.patients,
      files: [...this.files.values()],
      codes: [...this.codes.values()].map(({ who, ...c }) => ({ ...c, people: [...who].sort((a, b) => a - b) })).sort((a, b) => b.n - a.n || a.code.localeCompare(b.code)),
      unexplained: s.unexplained,
      omop: s.omop,
      values: { checked: s.checked, same: s.same },
      units: [...this.units]
        .filter(([, e]) => e.units.size > 1)
        .map(([code, e]) => ({ code, name: e.name, units: [...e.units].sort((a, b) => b[1] - a[1]), people: [...e.who.keys()], both: [...e.who].filter(([, u]) => u.size > 1).map(([no]) => no) }))
        .sort((a, b) => b.units[1][1] - a.units[1][1]),
      days: { checked: s.days, nextDay: s.next },
      deaths: this.deaths,
      openEnd: { medicines: s.open, checked: s.meds },
      systems: { ...this.head.systems, ...(s.unknown ? { allergies: "unknown" as const } : {}) },
    };
  }
}
