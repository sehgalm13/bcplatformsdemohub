import { isFormerPage } from "./search-steps";
import { inWords } from "./disease-figures-model";
import type { DiseaseOverviewAnswer } from "./disease-overview";
import { forIt, type AgencyEntry } from "./disease-overview-model";
import { findQuote } from "./protocol-check";
import { answersFor, cellText, fold, grounding, kindOf, paramsOf, tablesForClaude, type Pair, type SearchSnapshot } from "./saved-search-model";

/**
 * The project background of a saved search (the user's request, 29 December 2026: "the most important section"): what the disease
 * is, what the customer wants, what our research in trial registries, papers and real-world data sources says about it. Claude
 * writes it from the customer's name, the comments, the disease overview with its treatments, and the results; every number and
 * name must stand there, and every need in a comment's own words. Pure; unit-tested.
 */
export const RESEARCH_HEADINGS = ["Trials", "Study papers", "Real-world data sources", "BC Platforms partners"] as const;
export const NEED_STATUS = ["answered", "partly", "open"] as const;
export type NeedStatus = (typeof NEED_STATUS)[number];
export const STATUS_WORDS: Record<NeedStatus, string> = { answered: "Answered", partly: "Partly answered", open: "Still open" };

export interface RawPoint {
  text: string;
  names: string[];
}
export interface RawBackground {
  headline: RawPoint;
  disease: RawPoint[];
  customer: RawPoint[];
  needs: { need: string; quote: string; status: NeedStatus; found: RawPoint[]; open: string }[];
  research: { heading: string; points: RawPoint[] }[];
  clarify: string[];
}
export interface Need {
  need: string;
  /** The comment's own words. */
  quote: string;
  status: NeedStatus;
  found: string[];
  open: string;
}
export interface BackgroundText {
  headline: string;
  disease: string[];
  customer: string[];
  needs: Need[];
  research: { heading: string; points: string[] }[];
  clarify: string[];
  /** Left out by the checks. */
  dropped: number;
  /** Until the second reading: sentences whose number may belong to another row than the one they name. */
  doubts?: string[];
}
/** A search the section was written from. */
export interface ReadSearch {
  where: string;
  at: string;
  /** False: run beside the saved search, for this section only. */
  saved: boolean;
  figures: Pair[];
  gaps: string[];
  sources: string[];
}
export interface Background extends BackgroundText {
  at: string;
  /** When the newest comment it was written from was made ("" without comments). */
  commentsUntil: string;
  read: ReadSearch[];
  notSearched: string[];
  model: string;
  promptVersion: string;
}

/**
 * The searches run beside a saved one, so that the section covers trials, papers and real-world data whichever was searched.
 * Without a chosen country the registries are not asked worldwide, which would take the small server many minutes.
 */
export function besideQueries(query: string): { queries: string[]; not: string[] } {
  const p = paramsOf(query);
  const kind = kindOf(p);
  const condition = p.condition?.[0]?.trim();
  if (!condition) return { queries: [], not: [] };
  const countries = p.countries ?? [];
  const with_ = (more: Record<string, string>) => {
    const q = new URLSearchParams({ ...more, condition });
    for (const c of countries) q.append("countries", c);
    return q.toString();
  };
  const queries: string[] = [];
  const not: string[] = [];
  if (kind !== "sites") {
    if (countries.length) queries.push(with_({}));
    else not.push("Trial registries and study papers were not searched, because the saved search names no country.");
  }
  if (kind === "sites" || isFormerPage(kind)) queries.push(with_({ mode: "rwd", cat: "all", go: "1" }));
  return { queries, not };
}

export interface CommentGiven {
  at: string;
  body: string;
}
export interface GivenInput {
  customer: string;
  comments: CommentGiven[];
  overview: DiseaseOverviewAnswer | null;
  results: { snapshot: SearchSnapshot; saved: boolean }[];
  notSearched: string[];
}
const ROWS: Record<string, number> = { hospitals: 40, institutions: 40, studies: 40 };
const brandsOf = (e?: AgencyEntry) => (forIt(e) ? e!.brands.map((b) => b.name).slice(0, 4) : null);

/** Rows in which the customer is a sponsor, and medicines it develops: found by its name, whole words, legal forms left aside. */
export function customerIn(customer: string, results: SearchSnapshot[], overview: DiseaseOverviewAnswer | null): { rows: Record<string, string>[]; medicines: string[] } {
  const LEGAL = /\b(?:inc|ltd|limited|llc|plc|gmbh|ag|sa|nv|bv|ab|as|oy|co|corp|corporation|company|kg|kgaa|spa|srl|group|holding|holdings|international|pharma|pharmaceuticals?|the)\b/g;
  const core = (s: string) => fold(s).replace(LEGAL, " ").replace(/\s+/g, " ").trim();
  const me = core(customer);
  if (me.length < 3) return { rows: [], medicines: [] };
  const is = (s: string) => ` ${core(s)} `.includes(` ${me} `);
  const rows = results.flatMap((s) =>
    s.tables.flatMap((t) => {
      const at = t.columns.findIndex((c) => /sponsor/i.test(c.label));
      if (at < 0) return [];
      return t.rows.filter((r) => is(cellText(r[at] ?? ""))).slice(0, 15).map((r) => ({ list: t.title, ...Object.fromEntries(t.columns.map((c, i) => [c.label, cellText(r[i] ?? "")])) }));
    }),
  );
  const care = overview?.care?.state === "ready" ? overview.care.data : null;
  return { rows, medicines: (care?.pipeline ?? []).filter((p) => p.company && is(p.company)).map((p) => `${p.name}${p.stopped ? " (stopped)" : p.stage ? ` (${p.stage})` : ""}`) };
}

/** What Claude reads, as one text. */
export function backgroundGiven(i: GivenInput): string {
  const text = i.overview?.text.state === "ready" ? i.overview.text.data : null;
  const meds = i.overview?.medicines.state === "ready" ? i.overview.medicines.data : null;
  const care = i.overview?.care?.state === "ready" ? i.overview.care.data : null;
  const parts = (l: { heading: string; points: { text: string }[] }[]) => Object.fromEntries(l.map((p) => [p.heading, p.points.map((s) => s.text)]));
  return JSON.stringify({
    customer: i.customer,
    comments: i.comments.map((c) => ({ date: c.at.slice(0, 10), text: c.body })),
    ...(text ? { disease: { plain: text.plain.map((s) => s.text), clinical: parts(text.clinical), treatment: parts(text.treatment) } } : {}),
    ...(i.overview?.figures?.state === "ready" && i.overview.figures.data.figures.length ? { how_common: inWords(i.overview.figures.data) } : {}),
    ...(meds || care
      ? {
          treatments: {
            ...(meds ? { approved: meds.treats.length ? meds.treats.map((m) => ({ name: m.name, kind: m.kind, eu: brandsOf(m.eu), us: brandsOf(m.us) })) : "none on EMA's or the FDA's list" } : {}),
            ...(care
              ? {
                  said: care.specific.map((s) => s.text),
                  in_practice: care.practice.map((p) => ({ treatment: p.treatment, setting: p.setting, approval: p.standing, facts: p.facts.map((f) => f.text) })),
                  in_development: care.pipeline.map((p) => ({ name: p.name, company: p.company, kind: p.what, stage: p.stage, stopped: p.stopped, trials: p.trials.map((t) => `${t.id}: ${[t.phase, t.status, t.ends && `end ${t.ends}`].filter(Boolean).join(", ")}`), facts: p.facts.map((f) => f.text) })),
                }
              : {}),
          },
        }
      : {}),
    results: i.results.map(({ snapshot: s, saved }) => ({ searched: s.where, saved, date: s.at.slice(0, 10), settings: s.settings, figures: s.figures, gaps: s.gaps, how_to_read: s.notes, tables: tablesForClaude(s, (id) => ROWS[id] ?? 25) })),
    ...(i.results.some((r) => /real-world data sources/i.test(r.snapshot.where)) ? { not_by_disease: "European Reference Networks, EHDEN data partners, and claims and administrative data are lists of places or databases: they are not specific to this disease and were not searched for it." } : {}),
    customer_in_results: customerIn(i.customer, i.results.map((r) => r.snapshot), i.overview),
    not_searched: i.notSearched,
  });
}
type Given = { comments: { text: string }[]; results: { tables: { total: number; rows: string[][] }[] }[] } & Record<string, unknown>;
function ground(given: string) {
  const g = JSON.parse(given) as Given;
  return { g, ...grounding(given, g.results.flatMap((r) => r.tables), { ...g, customer_in_results: 0, results: g.results.map((r) => ({ ...r, tables: r.tables.map((t) => ({ ...t, rows: 0 })) })) }) };
}

/** Claude's text with only what stands in what it was given; null when no useful section is left. */
export function checkBackground(raw: RawBackground, given: string, leftOut?: (text: string) => void): BackgroundText | null {
  const { g, right, somewhere, known } = ground(given);
  const doubts: string[] = [];
  let dropped = 0;
  const no = (t: string) => {
    leftOut?.(t);
    dropped++;
    return [];
  };
  const point = (p: RawPoint): string[] => {
    const t = p.text.replace(/\s+/g, " ").trim();
    if (!t) return [];
    if (!somewhere(t) || !known(p.names)) return no(t);
    // Two hospitals and a study in one sentence can each have their own number: the second reading looks them up.
    if (!right(t)) doubts.push(t);
    return [t];
  };
  const plain = (t: string): string => point({ text: t, names: [] })[0] ?? "";
  const quoteOf = (q: string) => {
    for (const c of g.comments) {
      const at = findQuote(c.text, q);
      if (at) return c.text.slice(...at).replace(/\s+/g, " ").trim();
    }
    return g.comments.map((c) => c.text.trim()).find((t) => t && t.toLowerCase() === q.trim().toLowerCase()) ?? "";
  };
  const needs = raw.needs.slice(0, 6).flatMap((n): Need[] => {
    const quote = quoteOf(n.quote);
    if (!quote || !n.need.trim() || !right(n.need)) return no(n.need);
    return [settled({ need: n.need.trim(), quote, status: n.status, found: n.found.flatMap(point), open: plain(n.open) })];
  });
  return whole({
    headline: point(raw.headline)[0] ?? "",
    disease: raw.disease.flatMap(point),
    // Without a comment nobody has said what the customer wants.
    customer: raw.customer.flatMap(point),
    needs,
    research: RESEARCH_HEADINGS.flatMap((heading) => {
      const points = raw.research.filter((r) => r.heading === heading).flatMap((r) => r.points).flatMap(point);
      return points.length ? [{ heading, points }] : [];
    }),
    clarify: raw.clarify.map(plain).filter(Boolean).slice(0, 4),
    dropped,
    doubts,
  });
}
/** A need without evidence is open, whatever was said of it. */
const settled = (n: Need): Need => ({ ...n, status: !n.found.length ? "open" : n.status === "open" ? "partly" : n.status });
const whole = (b: BackgroundText): BackgroundText | null => (b.disease.length + b.needs.length + b.research.length > 0 ? b : null);

/** The statements of the section in a fixed order, for the second reading. */
export function backgroundStatements(b: BackgroundText): { n: number; part: string; text: string; look?: string }[] {
  const out: { part: string; text: string }[] = [
    { part: "headline", text: b.headline },
    ...b.disease.map((text) => ({ part: "the disease", text })),
    ...b.customer.map((text) => ({ part: "the customer", text })),
    ...b.needs.flatMap((x) => [{ part: "need", text: x.need }, ...x.found.map((text) => ({ part: `found for "${x.need}" (${STATUS_WORDS[x.status].toLowerCase()})`, text })), { part: `open for "${x.need}"`, text: x.open }]),
    ...b.research.flatMap((r) => r.points.map((text) => ({ part: `research: ${r.heading}`, text }))),
    ...b.clarify.map((text) => ({ part: "question for the customer", text })),
  ];
  const doubts = new Set(b.doubts);
  return out.filter((x) => x.text).map((x, n) => ({ n, ...x, ...(doubts.has(x.text) ? { look: "A number in it may belong to another row than the one it names: look up each one." } : {}) }));
}
/** After the second reading: "" keeps a statement, "-" leaves it out, anything else replaces it when it passes the same checks. Unanswered: left out. */
export function afterBackgroundReading(b: BackgroundText, given: string, fixes: { n: number; start: string; fix: string }[]): BackgroundText | null {
  const { somewhere } = ground(given);
  const by = answersFor(backgroundStatements(b), fixes);
  let n = 0;
  let dropped = b.dropped;
  const read = (text: string): string => {
    if (!text) return "";
    const fix = by.get(n++)?.fix.trim();
    if (fix === "") return text;
    if (fix && fix !== "-" && somewhere(fix)) return fix;
    dropped++;
    return "";
  };
  const all = (l: string[]) => l.map(read).filter(Boolean);
  const headline = read(b.headline);
  const disease = all(b.disease);
  const customer = all(b.customer);
  const needs = b.needs.flatMap((x) => {
    const need = read(x.need);
    const found = all(x.found);
    const open = read(x.open);
    return need ? [settled({ ...x, need, found, open })] : [];
  });
  const research = b.research.map((r) => ({ ...r, points: all(r.points) })).filter((r) => r.points.length);
  const clarify = all(b.clarify);
  return whole({ headline, disease, customer, needs, research, clarify, dropped });
}

// ---------- which one is shown ----------

/** The newest one; for a link, the newest written only from comments its reader sees too. */
export function backgroundFor(list: Background[] | null | undefined, sharedAt?: string): Background | null {
  return [...(list ?? [])].reverse().find((b) => !sharedAt || !b.commentsUntil || b.commentsUntil <= sharedAt) ?? null;
}
