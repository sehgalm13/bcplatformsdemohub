/**
 * A feasibility study's search in Site Intelligence (pure, unit-tested). The study uses the search itself (`/sites?study=<id>&…`),
 * never a copy; this decides which search is the study's own, says it in words, and turns what was ticked into candidates.
 */
import { candidateFromInstitution, candidateFromRecord, type CandidateData, type PublicSnapshot, type SnapInstitution, type SnapRecord } from "./feasibility-public-model";
import { ALL_COUNTRIES, parseSiteQuery, STATUS_SETS, type SiteQuery } from "./site-intel-model";

export type Params = Record<string, string | string[] | undefined>;
export const paramsIn = (query: string): Params => {
  const p = new URLSearchParams(query.replace(/^\?/, ""));
  return Object.fromEntries([...new Set(p.keys())].map((k) => [k, p.getAll(k)]));
};

/** The address of a registry search with only what decides what it finds, in one order: two equal searches give the same text. */
export function searchOf(q: Pick<SiteQuery, "condition" | "terms" | "countries" | "types" | "status" | "since" | "topic">): string {
  const p = new URLSearchParams({ condition: q.condition.trim() });
  if (q.terms.trim()) p.set("terms", q.terms.trim());
  for (const c of ALL_COUNTRIES) if (q.countries.includes(c)) p.append("countries", c);
  // Both types is every type, as the search itself reads it.
  if (q.types.length === 1) p.set("types", q.types[0]);
  if (q.status !== "any") p.set("status", q.status);
  if (q.since) p.set("since", String(q.since));
  if (q.topic) p.set("topic", q.topic);
  return p.toString();
}
/** The search of an address, or "" when it names none (or one that cannot be read). */
export function searchIn(params: Params): string {
  try {
    const q = parseSiteQuery(params);
    return q ? searchOf(q) : "";
  } catch {
    return "";
  }
}
const evened = (s: string) => searchIn(paramsIn(s)).toLowerCase();
export const sameSearch = (a: string, b: string) => !!a && evened(a) === evened(b);
export const queryIn = (search: string): SiteQuery | null => {
  try {
    return parseSiteQuery(paramsIn(search));
  } catch {
    return null;
  }
};

/** Whether a real-world data search looks for what the study's search does: the same disease and countries (it has nothing else to choose from). */
export function sameScope(search: string, condition: string, countries: string[]): boolean {
  const q = queryIn(search);
  return !!q && q.condition.toLowerCase() === condition.trim().toLowerCase() && [...q.countries].sort().join() === [...countries].sort().join();
}

/** What narrows the registered studies of a search, in words, for the report ("only observational studies"). */
export function narrowedBy(q: SiteQuery, topicLabel: (id: string) => string | undefined): string[] {
  return [
    q.terms.trim() ? `with the words "${q.terms.trim()}"` : "",
    q.types.length === 1 ? `only ${q.types[0].toLowerCase()} studies` : "",
    q.status !== "any" ? `status: ${STATUS_SETS[q.status].label.toLowerCase()}` : "",
    q.since ? `started in ${q.since} or later` : "",
    q.topic ? `with the topic ${topicLabel(q.topic) ?? q.topic} in the title` : "",
  ].filter(Boolean);
}

/** The search a study starts from: its own, else the one of its last run, else the saved search it was planned from, else the protocol's disease and countries. No start year: a hospital's older trials are experience too. */
export function firstSearch(s: { search: string; startSearch?: string; condition: string; countries: string[] }, last: PublicSnapshot["params"] | null): string {
  if (s.search) return s.search;
  if (!last && s.startSearch) return s.startSearch;
  const condition = (last?.condition ?? s.condition).trim();
  if (condition.length < 3) return "";
  return searchOf({ condition, terms: "", countries: last?.countries ?? s.countries, types: [], status: "any", since: null, topic: null });
}

/** The settings of a saved search a study planned from it starts with: a search of the registries whole, of any other kind its disease and countries. */
export function plannedFrom(query: string): string {
  const p = paramsIn(query);
  return searchIn(p.mode?.[0] ? { condition: p.condition, countries: p.countries } : p);
}

export interface ProtocolScope {
  condition: string;
  countries: string[];
}
/**
 * What the protocol names and a search planned before it does not, or the other way round: then the same results would be ranked
 * for another question. Null when they agree, or the protocol names neither. `sameDisease` knows every name of a disease.
 */
export function otherScope(search: string, protocol: ProtocolScope, sameDisease: (a: string, b: string) => boolean): { disease: boolean; missing: string[]; extra: string[]; search: string } | null {
  const q = queryIn(search);
  if (!q) return null;
  const condition = protocol.condition.trim();
  const disease = condition.length >= 3 && !sameDisease(condition, q.condition);
  const named = protocol.countries.filter((c) => ALL_COUNTRIES.includes(c));
  // No country ticked is every country: it covers what the protocol names.
  const missing = q.countries.length ? named.filter((c) => !q.countries.includes(c)) : [];
  const extra = named.length ? q.countries.filter((c) => !named.includes(c)) : [];
  if (!disease && !missing.length && !extra.length) return null;
  return { disease, missing, extra, search: searchOf({ ...q, condition: disease ? condition : q.condition, countries: named.length ? named : q.countries }) };
}

// ---------- keeping ----------

/** The key a candidate is stored under: the same for an institution whichever search found it, when ROR knows it. */
export const institutionKey = (key: string) => `inst:${key}`;

/** An institution of the real-world data search, as a candidate. */
export interface RwdFound {
  key: string;
  name: string;
  ror: string | null;
  city: string;
  countries: string[];
  /** "2 data sources (EMA data sources)" */
  evidence: string[];
}
export const candidateFromHolder = (i: RwdFound, sourceLine: string): CandidateData => ({
  kind: "institution",
  title: i.name,
  holder: [i.city, i.countries.join(", ")].filter(Boolean).join(", "),
  url: i.ror ?? "",
  size: "",
  sourceLabel: "Real-world data catalogues",
  matchLabel: "Holds or studies real-world data",
  meta: null,
  evidence: i.evidence,
  sourceLine,
});

/** What was found about an institution already kept, added to what is there; its own words, ratings and notes stay. */
export function joined(old: CandidateData, more: CandidateData): CandidateData {
  const add = <T,>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.includes(x))];
  const line = (a: string, b: string) => (!b || a.includes(b) ? a : `${a} ${b}`.trim());
  return {
    ...old,
    url: old.url || more.url,
    evidence: add(old.evidence, more.evidence),
    sourceLabel: add(old.sourceLabel.split(", ").filter(Boolean), more.sourceLabel.split(", ").filter(Boolean)).join(", "),
    matchLabel: add(old.matchLabel.split("; ").filter(Boolean), more.matchLabel.split("; ").filter(Boolean)).join("; "),
    sourceLine: line(old.sourceLine, more.sourceLine),
    ...(more.rank ? { rank: more.rank } : {}),
  };
}

export interface Keep {
  key: string;
  name: string;
  source: string;
  country: string;
  data: CandidateData;
}
export const keepSite = (i: SnapInstitution, lines: string[]): Keep => ({ key: institutionKey(i.key), name: i.name, source: "Trial registries", country: i.country, data: candidateFromInstitution(i, lines) });
export const keepHolder = (i: RwdFound, line: string): Keep => ({ key: institutionKey(i.key), name: i.name, source: "Real-world data catalogues", country: i.countries.join(", "), data: candidateFromHolder(i, line) });
export const keepRecord = (r: SnapRecord, lines: string[]): Keep => ({ key: r.key, name: r.title, source: r.sourceLabel, country: r.meta.countries.join(", "), data: candidateFromRecord(r, lines) });

/** "3 kept. 1 was already there. 12 candidates in all." */
export function keptWords(added: number, known: number, total: number): string {
  return [
    added ? `${added} kept.` : "",
    known ? `${known} ${known === 1 ? "was" : "were"} already kept${added ? "" : ": nothing new"}.` : "",
    `${total} candidate${total === 1 ? "" : "s"} in all.`,
  ]
    .filter(Boolean)
    .join(" ");
}
