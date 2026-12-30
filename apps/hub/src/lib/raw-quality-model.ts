/**
 * Data quality checks on the raw files (steps 5 to 7 of the BC Unify walkthrough): which records a check flags, counted over
 * everybody, and what setting them aside changes. The checks are in content/unify/raw-story.yaml. Pure (unit-tested). They run
 * in the hub, not in BC Unify, and never change a record.
 */
import type { QualityCheck, RawStoryFile } from "@demo-hub/content";
import { cell, RAW_COLUMNS, RAW_FILES, type RawFile, type RawRow } from "./raw-pack";
import { rawDay, rawName, type RawAccount, type TracedPatient } from "./raw-trace-model";
import { lineOf, readable, valueText } from "./raw-story-model";

export interface Flag {
  file: RawFile;
  i: number;
}
type Found = Map<string, Flag[]>;

const EXAMPLES = 8;
const patterns = new Map<string, RegExp>();
const re = (s: string) => {
  let had = patterns.get(s);
  if (!had) patterns.set(s, (had = new RegExp(s, "i")));
  return had;
};
/** Whether a name fits, asked once per name: a long history repeats a few hundred names thousands of times. */
const fitted = new Map<string, boolean>();
function fits(pattern: string, name: string): boolean {
  const key = `${pattern}\n${name}`;
  let had = fitted.get(key);
  if (had === undefined) {
    if (fitted.size > 20_000) fitted.clear();
    fitted.set(key, (had = re(pattern).test(name)));
  }
  return had;
}
const number = (f: RawFile, r: RawRow) => {
  const v = f === "observations" ? cell(f, r, "VALUE") : "";
  return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null;
};
/** Only the year of birth is known, so an age can be one too high. */
const ageAt = (t: TracedPatient, f: RawFile, r: RawRow) => Number(rawDay(f, r).slice(0, 4)) - t.born;
const diagnoses = (t: TracedPatient, pattern: string) => t.rows.conditions.flatMap((r, i) => (fits(pattern, rawName("conditions", r)) ? [i] : []));

/** What the checks flag in one patient, by check. A check of units is counted by the account, not here. */
export function flagsOf(t: TracedPatient, checks: QualityCheck[]): Found {
  const out: Found = new Map();
  for (const q of checks) {
    const hit: Flag[] = [];
    if (q.kind === "range")
      t.rows.observations.forEach((r, i) => {
        if (!fits(q.match!, rawName("observations", r))) return;
        const v = number("observations", r);
        if (v !== null && ((q.below !== undefined && v < q.below) || (q.above !== undefined && v > q.above))) hit.push({ file: "observations", i });
      });
    if (q.kind === "sex" && t.sex === q.sex) for (const file of q.files!) t.rows[file].forEach((r, i) => void (fits(q.match!, rawName(file, r)) && hit.push({ file, i })));
    if (q.kind === "without") {
      const own = diagnoses(t, q.match!);
      if (own.length && !diagnoses(t, q.needs!).length) hit.push(...own.map((i) => ({ file: "conditions" as const, i })));
    }
    if (q.kind === "age") hit.push(...diagnoses(t, q.match!).filter((i) => ageAt(t, "conditions", t.rows.conditions[i]) < q.under!).map((i) => ({ file: "conditions" as const, i })));
    if (q.kind === "twice")
      for (const file of q.files!) {
        const seen = new Set<string>();
        t.rows[file].forEach((r, i) => {
          const key = JSON.stringify(r);
          if (seen.has(key)) hit.push({ file, i });
          else seen.add(key);
        });
      }
    if (q.kind === "time")
      for (const file of RAW_FILES)
        t.rows[file].forEach((r, i) => {
          if (q.except && fits(q.except, rawName(file, r))) return;
          const day = rawDay(file, r);
          const stop = RAW_COLUMNS[file].includes("STOP") ? cell(file, r, "STOP") : "";
          // Two dates are compared only when both have a time or both have none.
          const start = RAW_COLUMNS[file].includes("START") ? cell(file, r, "START") : "";
          if (q.when === "before_birth" ? Number(day.slice(0, 4)) < t.born : q.when === "after_death" ? !!t.died && day > t.died : !!stop && start.length === stop.length && stop < start) hit.push({ file, i });
        });
    if (hit.length) out.set(q.id, hit);
  }
  return out;
}

export interface FlagExample {
  no: number;
  file: RawFile;
  day: string;
  name: string;
  value: string;
  /** Years, for a check of ages. */
  age?: number;
  line: string;
}
function exampleOf(t: TracedPatient, q: QualityCheck, x: Flag): FlagExample {
  const r = t.rows[x.file][x.i];
  return { no: t.no, file: x.file, day: rawDay(x.file, r), name: readable(x.file, rawName(x.file, r)), value: valueText(x.file, r), ...(q.kind === "age" ? { age: Math.max(0, ageAt(t, x.file, r)) } : {}), line: lineOf(x.file, r).join(",").replace(/,+$/, "") };
}
/** The most telling flag of a patient first: the value furthest out, else the latest. */
function telling(t: TracedPatient, q: QualityCheck, list: Flag[]): Flag[] {
  const by = (x: Flag) => number(x.file, t.rows[x.file][x.i]) ?? 0;
  const day = (x: Flag) => rawDay(x.file, t.rows[x.file][x.i]);
  return [...list].sort((a, b) => (q.kind === "range" ? (q.below !== undefined ? by(a) - by(b) : by(b) - by(a)) : 0) || day(b).localeCompare(day(a)) || a.i - b.i);
}

/** What was counted over everybody; kept beside the account of the raw files. */
export interface QualityReport {
  patients: number;
  records: number;
  issues: { id: string; n: number; people: [no: number, n: number][]; examples: FlagExample[]; explained?: number }[];
  answers: { id: string; before: number | null; after: number | null; peopleBefore: number; peopleAfter: number }[];
}
/** The parts of the checks that decide the numbers: when they change, everybody is counted again; a new wording changes nothing. */
export const qualityKey = (c: RawStoryFile) =>
  JSON.stringify([2, c.quality.checks.map(({ title: _t, why: _w, suggest: _s, aside: _a, decision: _d, explained_name: _e, ...logic }) => logic), c.quality.questions.map(({ id, kind, check }) => [id, kind, check])]);

export class QualityBook {
  private issues = new Map<string, { n: number; people: [number, number][]; examples: { rank: number; x: FlagExample }[]; explained: number }>();
  private sums = new Map<string, { before: number[]; after: number[] }>();
  private patients = 0;
  private records = 0;
  constructor(private c: RawStoryFile) {}

  add(t: TracedPatient) {
    const { checks, questions } = this.c.quality;
    this.patients++;
    for (const f of RAW_FILES) this.records += t.rows[f].length;
    const found = flagsOf(t, checks);
    for (const q of checks) {
      const hit = found.get(q.id);
      if (!hit) continue;
      let e = this.issues.get(q.id);
      if (!e) this.issues.set(q.id, (e = { n: 0, people: [], examples: [], explained: 0 }));
      e.n += hit.length;
      e.people.push([t.no, hit.length]);
      if (q.explained_by && diagnoses(t, q.explained_by).length) e.explained++;
      const top = telling(t, q, hit)[0];
      const v = number(top.file, t.rows[top.file][top.i]) ?? 0;
      e.examples.push({ rank: q.kind === "range" ? (q.below !== undefined ? v : -v) : q.kind === "age" ? ageAt(t, top.file, t.rows[top.file][top.i]) : t.no, x: exampleOf(t, q, top) });
      e.examples.sort((a, b) => a.rank - b.rank || a.x.no - b.x.no);
      e.examples.length = Math.min(e.examples.length, EXAMPLES);
    }
    for (const a of questions) {
      const q = checks.find((x) => x.id === a.check)!;
      const out = new Set((found.get(q.id) ?? []).map((x) => x.i));
      let s = this.sums.get(a.id);
      if (!s) this.sums.set(a.id, (s = { before: [], after: [] }));
      const value = (ok: (i: number) => boolean): number | null => {
        if (a.kind === "youngest") {
          const ages = diagnoses(t, q.match!).filter(ok).map((i) => Math.max(0, ageAt(t, "conditions", t.rows.conditions[i])));
          return ages.length ? Math.min(...ages) : null;
        }
        let best: { when: string; v: number } | null = null;
        t.rows.observations.forEach((r, i) => {
          if (!ok(i) || !fits(q.match!, rawName("observations", r))) return;
          const v = number("observations", r);
          const when = cell("observations", r, "DATE");
          if (v !== null && (!best || when >= best.when)) best = { when, v };
        });
        return best ? (best as { v: number }).v : null;
      };
      const before = value(() => true);
      const after = value((i) => !out.has(i));
      if (before !== null) s.before.push(before);
      if (after !== null) s.after.push(after);
    }
  }

  report(): QualityReport {
    const sum = (a: RawStoryFile["quality"]["questions"][number], xs: number[]) => (!xs.length ? null : a.kind === "youngest" ? Math.min(...xs) : xs.reduce((n, x) => n + x, 0) / xs.length);
    return {
      patients: this.patients,
      records: this.records,
      issues: this.c.quality.checks.flatMap((q) => {
        const e = this.issues.get(q.id);
        return e ? [{ id: q.id, n: e.n, people: e.people.sort((a, b) => b[1] - a[1] || a[0] - b[0]), examples: e.examples.map((x) => x.x), ...(q.explained_by ? { explained: e.explained } : {}) }] : [];
      }),
      answers: this.c.quality.questions.map((a) => {
        const s = this.sums.get(a.id) ?? { before: [], after: [] };
        return { id: a.id, before: sum(a, s.before), after: sum(a, s.after), peopleBefore: s.before.length, peopleAfter: s.after.length };
      }),
    };
  }
}

// ---------- what the page shows ----------

export type Answer = "aside" | "ask" | "keep";

export interface QualityIssue {
  id: string;
  kind: QualityCheck["kind"];
  title: string;
  why: string;
  n: number;
  unit: string;
  people: { no: number; n: number; key: string | null; who: string }[];
  examples: (FlagExample & { key: string | null; who: string })[];
  mine: number;
  mineExamples: FlagExample[];
  explained: { n: number; by: string } | null;
  parts: [string, number][];
  suggest: Answer | null;
  aside: string;
  /** Decided among the decisions of the conversion instead of here. */
  decision: string | null;
}
export interface QualityQuestion {
  id: string;
  check: string;
  question: string;
  why: string;
  before: string;
  after: string;
  peopleBefore: number;
  peopleAfter: number;
}
export interface QualityView {
  about: string;
  stages: { validate: Words; review: Words };
  /** Null while everybody is being counted. */
  counted: { patients: number; records: number; flagged: number; people: number; issues: QualityIssue[]; clean: string[]; questions: QualityQuestion[] } | null;
}
type Words = RawStoryFile["quality"]["validate"];
export type Mine = Record<string, { n: number; examples: FlagExample[] }>;

/** This patient's own flags, for the page and the CSV. */
export function mineOf(t: TracedPatient, c: RawStoryFile): Mine {
  const found = flagsOf(t, c.quality.checks);
  return Object.fromEntries(c.quality.checks.flatMap((q) => (found.has(q.id) ? [[q.id, { n: found.get(q.id)!.length, examples: telling(t, q, found.get(q.id)!).slice(0, 4).map((x) => exampleOf(t, q, x)) }]] : [])));
}

export function qualityView(r: QualityReport | null, a: RawAccount, c: RawStoryFile, mine: Mine, no: number, who: (no: number) => { key: string | null; who: string }): QualityView {
  const base = { about: c.quality.about, stages: { validate: c.quality.validate, review: c.quality.review } };
  if (!r) return { ...base, counted: null };
  const issues: QualityIssue[] = c.quality.checks.flatMap((q): QualityIssue[] => {
    const words = { id: q.id, kind: q.kind, title: q.title, why: q.why, suggest: q.suggest ?? null, aside: q.aside ?? "", decision: q.decision ?? null };
    if (q.kind === "unit") {
      const u = a.units.find((x) => x.code === q.code);
      if (!u?.both.length) return [];
      return [{ ...words, n: u.both.length, unit: "people", people: u.both.map((x) => ({ no: x, n: 1, ...who(x) })), examples: [], mine: u.both.includes(no) ? 1 : 0, mineExamples: [], explained: null, parts: u.units }];
    }
    const e = r.issues.find((x) => x.id === q.id);
    if (!e) return [];
    return [
      {
        ...words, n: e.n, unit: q.kind === "range" ? "results" : q.kind === "without" || q.kind === "age" ? "diagnoses" : q.kind === "twice" ? "lines" : "records",
        people: e.people.map(([x, n]) => ({ no: x, n, ...who(x) })), examples: e.examples.map((x) => ({ ...x, ...who(x.no) })),
        mine: mine[q.id]?.n ?? 0, mineExamples: mine[q.id]?.examples ?? [], explained: e.explained !== undefined ? { n: e.explained, by: q.explained_name! } : null, parts: [],
      },
    ];
  });
  const found = new Set(issues.map((i) => i.id));
  const own = issues.filter((i) => i.kind !== "unit");
  return {
    ...base,
    counted: {
      patients: r.patients,
      records: r.records,
      flagged: own.reduce((n, i) => n + i.n, 0),
      people: new Set(issues.flatMap((i) => i.people.map((p) => p.no))).size,
      issues,
      clean: c.quality.checks.filter((q) => !found.has(q.id)).map((q) => q.title),
      questions: c.quality.questions.flatMap((q): QualityQuestion[] => {
        const x = r.answers.find((y) => y.id === q.id);
        if (!x || x.before === null || !found.has(q.check)) return [];
        const say = (v: number | null) => (v === null ? "–" : `${v.toLocaleString("en-GB", { minimumFractionDigits: q.decimals, maximumFractionDigits: q.decimals })}${q.unit === "%" ? "%" : q.unit === "years" && v === 1 ? " year" : ` ${q.unit}`}`);
        return [{ id: q.id, check: q.check, question: q.question, why: q.why, before: say(x.before), after: say(x.after), peopleBefore: x.peopleBefore, peopleAfter: x.peopleAfter }];
      }),
    },
  };
}
