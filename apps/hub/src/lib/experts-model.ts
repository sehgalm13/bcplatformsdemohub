/**
 * The key opinion leaders (KOLs) of a disease in the chosen countries (pure, unit-tested): who writes its study papers, leads its
 * registered studies and co-writes its guidelines, each with the sources behind it. Real people, from public records only
 * (OpenAlex, PubMed, ClinicalTrials.gov): their name, workplace and work, never an email address, telephone number or photo.
 *
 * Tested before it was built (1 January 2027): people were ordered by their papers up to 2021 in four diseases and countries, and
 * compared with those who wrote a guideline on the disease from 2022. Of the first ten, 30 of 40 did, with "papers of the last
 * five years plus papers as first or last author"; all papers counted alike, last author only, and earlier guidelines did no better.
 */
import type { Org } from "./publications-model";
import { foldText } from "./pubmed-model";
import { csvCell } from "./site-intel-model";

/** One author of one paper, as OpenAlex gives it. */
export interface Authorship {
  paper: string;
  /** OpenAlex's number for the person. */
  author: string;
  name: string;
  orcid: string;
  /** First or last author: the one who did the work, or who led it. */
  lead: boolean;
  /** Where the person says to work: organisations in the chosen countries with the address given for each. */
  at: { org: string; address: string }[];
}
export interface ExpertOrg {
  ror: string;
  name: string;
  city: string;
  cc: string;
  /** Papers of the last five years (else of all years) signed there. */
  n: number;
}
export interface Expert {
  /** Stable within a search: the ORCID iD, else OpenAlex's number. */
  id: string;
  name: string;
  /** OpenAlex's numbers for the person. */
  authors: string[];
  orcid: string;
  /** All ORCID iDs, when somebody registered more than one. */
  orcids: string[];
  /** Papers of the search, newest first. */
  papers: string[];
  /** Those of the last five years, and those as first or last author. */
  recent: string[];
  lead: string[];
  /** Where they work, by their own addresses, the main place first. */
  orgs: ExpertOrg[];
  /** Another entry of this search has exactly the same name (two people, or one with two ORCID iDs): said, never joined by guess. */
  twin?: { papers: number; at: string };
}

/** How many years count as recent, this one included. */
export const RECENT_YEARS = 5;
/** People kept of a search; each needs two papers on the disease. */
export const EXPERTS_KEPT = 500;
export const score = (e: Pick<Expert, "recent" | "lead">) => e.recent.length + e.lead.length;

/**
 * The authorships of a large search, kept small: five thousand papers have fifty thousand, and most of their people wrote one
 * paper only. Every text is kept once; only those with two papers are given out again.
 */
export class AuthorBook {
  private readonly texts: string[] = [];
  private readonly at = new Map<string, number>();
  /** Seven numbers per workplace of an authorship: paper, author, name, ORCID iD, lead, organisation, address. */
  private readonly rows: number[] = [];
  private id(text: string): number {
    let i = this.at.get(text);
    if (i === undefined) {
      i = this.texts.length;
      this.texts.push(text);
      this.at.set(text, i);
    }
    return i;
  }
  add(a: Authorship): void {
    const head = [this.id(a.paper), this.id(a.author), this.id(a.name), this.id(a.orcid), a.lead ? 1 : 0];
    for (const x of a.at.length ? a.at : [{ org: "", address: "" }]) this.rows.push(...head, this.id(x.org), this.id(x.address));
  }
  /** Those of everybody with at least two papers, each paper's workplaces together again. */
  repeated(wanted: (paper: string) => boolean): Authorship[] {
    const papers = new Map<number, number | Set<number>>();
    const who = (i: number) => (this.texts[this.rows[i + 3]] ? this.rows[i + 3] : this.rows[i + 1]);
    for (let i = 0; i < this.rows.length; i += 7) {
      const [p, k] = [this.rows[i], who(i)];
      const has = papers.get(k);
      if (has === undefined) papers.set(k, p);
      else if (typeof has === "number") has !== p && papers.set(k, new Set([has, p]));
      else has.add(p);
    }
    const out: Authorship[] = [];
    let last: Authorship | null = null;
    let lastAt = "";
    for (let i = 0; i < this.rows.length; i += 7) {
      const r = this.rows;
      if (typeof papers.get(who(i)) !== "object" || !wanted(this.texts[r[i]])) continue;
      const key = `${r[i]}|${r[i + 1]}|${r[i + 2]}|${r[i + 3]}`;
      if (key !== lastAt || !last) out.push((last = { paper: this.texts[r[i]], author: this.texts[r[i + 1]], name: this.texts[r[i + 2]], orcid: this.texts[r[i + 3]], lead: r[i + 4] === 1, at: [] }));
      lastAt = key;
      if (this.texts[r[i + 5]]) last.at.push({ org: this.texts[r[i + 5]], address: this.texts[r[i + 6]] });
    }
    return out;
  }
}

const words = (name: string) => foldText(name.replace(/ß/g, "ss").replace(/ø/gi, "o").replace(/ł/gi, "l").replace(/æ/gi, "ae").replace(/[-‐‑'’.]/g, " ")).split(/\s+/).filter(Boolean);
/** A name evened out: "Silvio Danese" and "DANESE, Silvio" are not (their order differs), "José García" and "Jose Garcia" are. */
export const nameKey = (name: string) => words(name).join(" ");

/**
 * One entry per person. OpenAlex tells people of one name apart, but sometimes gives one person two numbers: those with the same
 * ORCID iD are one, and those with the same full name who sign at the same organisation and never appear on one paper together:
 * two people on the same disease in one hospital sooner or later do. (Some people have two ORCID iDs: Stefan Schreiber in Kiel,
 * Laura Rosiñol in Barcelona.)
 */
export function expertsFrom(list: Authorship[], yearOf: (paper: string) => number, orgs: Map<string, Org>, thisYear: number, confirmed: (org: string, address: string) => boolean): Expert[] {
  interface Acc { names: Map<string, number>; authors: Set<string>; orcids: Set<string>; papers: Map<string, boolean>; at: Map<string, Set<string>> }
  const byId = new Map<string, Acc>();
  for (const a of list) {
    const id = a.orcid || a.author;
    if (!id || !a.name) continue;
    const e: Acc = byId.get(id) ?? { names: new Map(), authors: new Set(), orcids: new Set(a.orcid ? [a.orcid] : []), papers: new Map(), at: new Map() };
    byId.set(id, e);
    e.names.set(a.name, (e.names.get(a.name) ?? 0) + 1);
    if (a.author) e.authors.add(a.author);
    e.papers.set(a.paper, a.lead || !!e.papers.get(a.paper));
    for (const { org, address } of a.at) if (orgs.has(org) && confirmed(org, address)) e.at.set(org, (e.at.get(org) ?? new Set()).add(a.paper));
  }
  // The same OpenAlex number with and without the ORCID iD, then the same full name at the same place.
  const merge = (to: string, from: string) => {
    const [a, b] = [byId.get(to)!, byId.get(from)!];
    for (const [n, k] of b.names) a.names.set(n, (a.names.get(n) ?? 0) + k);
    for (const x of b.authors) a.authors.add(x);
    for (const x of b.orcids) a.orcids.add(x);
    for (const [p, l] of b.papers) a.papers.set(p, l || !!a.papers.get(p));
    for (const [o, ps] of b.at) a.at.set(o, new Set([...(a.at.get(o) ?? []), ...ps]));
    byId.delete(from);
  };
  const owner = new Map<string, string>();
  for (const [id, e] of byId) if (e.orcids.size) for (const x of e.authors) if (!owner.has(x)) owner.set(x, id);
  for (const id of [...byId.keys()]) {
    const to = owner.get(id);
    if (to && to !== id && byId.has(to)) merge(to, id);
  }
  const best = (e: Acc) => [...e.names].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0]))[0][0];
  const full = (key: string) => key.split(" ").filter((w) => w.length > 1).length >= 2;
  const places = new Map<string, string[]>();
  for (const [id, e] of byId) {
    const key = nameKey(best(e));
    if (full(key)) places.set(key, [...(places.get(key) ?? []), id]);
  }
  for (const ids of places.values())
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const [a, b] = [byId.get(ids[i]), byId.get(ids[j])];
        if (!a || !b || ![...a.at.keys()].some((o) => b.at.has(o)) || [...b.papers.keys()].some((p) => a.papers.has(p))) continue;
        // The entry with more papers keeps its number, and its ORCID iD stands first.
        if (b.papers.size > a.papers.size) [ids[i], ids[j]] = [ids[j], ids[i]];
        merge(ids[i], ids[j]);
      }
  const from = thisYear - RECENT_YEARS + 1;
  const out: Expert[] = [];
  for (const [id, e] of byId) {
    if (e.papers.size < 2 || !e.at.size) continue;
    const papers = [...e.papers.keys()].sort((a, b) => yearOf(b) - yearOf(a) || a.localeCompare(b));
    const isRecent = new Set(papers.filter((p) => yearOf(p) >= from));
    const count = (ps: Set<string>) => (isRecent.size ? [...ps].filter((p) => isRecent.has(p)).length : ps.size);
    const at = [...e.at].map(([o, ps]) => ({ org: orgs.get(o)!, n: count(ps), all: ps.size })).sort((a, b) => b.n - a.n || b.all - a.all || a.org.name.localeCompare(b.org.name));
    // Someone who signs for a hospital and its university works, for a study, at the hospital.
    const main = at.find((x) => x.org.kind === "hospital" && x.n > 0 && x.n * 2 >= at[0].n) ?? at[0];
    // Somebody at a company is not an independent opinion leader.
    if (main.org.kind === "company") continue;
    const name = best(e);
    out.push({
      id,
      name,
      authors: [...e.authors],
      orcid: [...e.orcids][0] ?? "",
      orcids: [...e.orcids],
      papers,
      recent: papers.filter((p) => isRecent.has(p)),
      lead: papers.filter((p) => e.papers.get(p)),
      orgs: [main, ...at.filter((x) => x !== main)].map(({ org, n }) => ({ ror: org.ror, name: org.name, city: org.city, cc: org.cc, n })),
    });
  }
  const named = new Map<string, Expert[]>();
  for (const e of out) named.set(nameKey(e.name), [...(named.get(nameKey(e.name)) ?? []), e]);
  for (const l of named.values())
    for (const e of l) {
      const other = l.filter((x) => x !== e).sort(byScore)[0];
      if (other) e.twin = { papers: other.papers.length, at: other.orgs[0].name };
    }
  return out.sort(byScore).slice(0, EXPERTS_KEPT);
}
export const byScore = (a: Expert, b: Expert) => score(b) - score(a) || b.papers.length - a.papers.length || a.name.localeCompare(b.name);

// ---------- who leads registered studies ----------

/** Someone a study names as its leader, as ClinicalTrials.gov gives it. */
export interface Lead {
  study: string;
  title: string;
  name: string;
  /** Their organisation as the record writes it. */
  at: string;
}
interface CtOfficials {
  protocolSection: {
    identificationModule: { nctId: string; briefTitle?: string };
    contactsLocationsModule?: {
      overallOfficials?: { name?: string; affiliation?: string; role?: string }[];
      locations?: { facility?: string; city?: string; country?: string; contacts?: { name?: string; role?: string }[] }[];
    };
  };
}
/** What is asked for: names, roles and organisations; never the email addresses and telephone numbers beside them. */
export const LEAD_FIELDS = ["NCTId", "BriefTitle", "OverallOfficialName", "OverallOfficialAffiliation", "OverallOfficialRole", "LocationFacility", "LocationCity", "LocationCountry", "LocationContactName", "LocationContactRole"];
/** "Prof. Dr. med. Ana Beispiel, MD, PhD" is "Ana Beispiel"; "" for what is no person ("Clinical Trials", "Medical Director"). */
export function personIn(s: string | undefined): string {
  const name = (s ?? "")
    .replace(/,.*$/, "")
    .replace(/\b(?:prof(?:essor)?|dott(?:\.ssa)?|dr|priv|doz|pd|med|univ|habil|sir|mr|mrs|ms|md|phd|msc|frcp|dm|mph|mbbs|pharmd)\b\.?(?:-)?/gi, " ")
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /\b(?:clinical|trials?|stud(?:y|ies)|medical|director|cent(?:er|re)|call|disclosure|transparency|information|contact|investigator|team|department|global|lead|monitor|inc|gmbh|pharma\w*)\b/i.test(name) || name.split(" ").length < 2 || /\d|@/.test(name) ? "" : name;
}
/** The leaders of each study: its principal investigators and study chairs, and the principal investigators of its sites in the chosen countries. */
export function leadsIn(studies: CtOfficials[], countries: string[]): Lead[] {
  return studies.flatMap(({ protocolSection: p }) => {
    const c = p.contactsLocationsModule;
    const found = [
      ...(c?.overallOfficials ?? []).filter((x) => x.role === "PRINCIPAL_INVESTIGATOR" || x.role === "STUDY_CHAIR").map((x) => ({ name: personIn(x.name), at: x.affiliation ?? "" })),
      ...(c?.locations ?? []).filter((l) => !countries.length || countries.includes(l.country ?? "")).flatMap((l) => (l.contacts ?? []).filter((x) => x.role === "PRINCIPAL_INVESTIGATOR").map((x) => ({ name: personIn(x.name), at: [l.facility, l.city].filter(Boolean).join(", ") }))),
    ].filter((x) => x.name);
    return [...new Map(found.map((x) => [nameKey(x.name), x])).values()].map((x) => ({ study: p.identificationModule.nctId, title: p.identificationModule.briefTitle ?? "", ...x }));
  });
}
/** Whether two names can be one person's: the same family name, and first names that agree ("S. Danese", "Silvio Danese"). Either way round. */
export function samePerson(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)];
  if (x.length < 2 || y.length < 2) return false;
  const first = (p: string, q: string) => p === q || (p.length === 1 && q.startsWith(p)) || (q.length === 1 && p.startsWith(q));
  const straight = (m: string[], n: string[]) => m[m.length - 1] === n[n.length - 1] && m[m.length - 1].length > 1 && first(m[0], n[0]);
  return straight(x, y) || (x.every((w) => w.length > 1) && straight([...x.slice(1), x[0]], y)) || (y.every((w) => w.length > 1) && straight(x, [...y.slice(1), y[0]]));
}
/**
 * The studies each expert leads. A record names a person but no number, so a name two experts could have is given to the one whose
 * organisation or city the record names, and to nobody when that does not decide. Returned with the leaders who are no expert here.
 */
export function leadsOf(experts: Expert[], leads: Lead[]): { by: Map<string, Lead[]>; others: number } {
  const family = new Map<string, Expert[]>();
  for (const e of experts) {
    const w = words(e.name);
    for (const k of new Set([w[0], w[w.length - 1]])) family.set(k, [...(family.get(k) ?? []), e]);
  }
  const by = new Map<string, Lead[]>();
  const others = new Set<string>();
  for (const l of leads) {
    const w = words(l.name);
    const could = [...new Set([...(family.get(w[w.length - 1]) ?? []), ...(family.get(w[0]) ?? [])])].filter((e) => samePerson(e.name, l.name));
    const at = ` ${words(l.at).join(" ")} `;
    const there = could.filter((e) => e.orgs.some((o) => at.includes(` ${words(o.city).join(" ")} `) || at.includes(` ${words(o.name).join(" ")} `)));
    // An initial only proves little: the place must agree too.
    const whole = w[0].length > 1;
    const mine = there.length === 1 ? there : !there.length && could.length === 1 && whole && !could[0].twin ? could : [];
    if (!mine.length) others.add(nameKey(l.name));
    else if (!by.get(mine[0].id)?.some((x) => x.study === l.study)) by.set(mine[0].id, [...(by.get(mine[0].id) ?? []), l]);
  }
  return { by, others: others.size };
}

// ---------- guidelines ----------

/** PubMed's search for guidelines and consensus papers on a disease, of the last ten years, by authors anywhere. */
export const guidelineTerm = (names: string[], thisYear: number) =>
  `(${names.map((n) => `"${n.replace(/["[\]()]/g, " ").trim()}"[ti]`).join(" OR ")}) AND (guideline[pt] OR "practice guideline"[pt] OR "consensus development conference"[pt] OR guideline*[ti] OR consensus[ti] OR recommendation*[ti] OR "position statement"[ti] OR "position paper"[ti]) AND ${thisYear - 10}:${thisYear + 1}[dp] NOT (comment[pt] OR letter[pt] OR editorial[pt])`;
/** The guidelines each expert co-wrote: by OpenAlex's number or ORCID iD only, never by name. */
export function guidelinesOf(experts: Expert[], list: Pick<Authorship, "paper" | "author" | "orcid">[]): Map<string, string[]> {
  const who = new Map<string, string>();
  for (const e of experts) for (const k of [...e.orcids, ...e.authors]) if (k) who.set(k, e.id);
  const by = new Map<string, Set<string>>();
  for (const a of list) {
    const id = who.get(a.orcid) ?? who.get(a.author);
    if (id) by.set(id, (by.get(id) ?? new Set()).add(a.paper));
  }
  return new Map([...by].map(([k, v]) => [k, [...v]]));
}

// ---------- the view ----------

export interface ExpertRow extends Expert {
  guidelines: string[];
  leads: Lead[];
}
export const EXPERT_SORTS = { active: "Most active", papers: "Most papers", guidelines: "Most guidelines", leads: "Most studies led" } as const;
export type ExpertSort = keyof typeof EXPERT_SORTS;
export interface ExpertFilter {
  who: string;
  country: string;
  /** One hospital, by its ROR identifier without the address ("02jet3w32"). */
  ror: string;
  sort: ExpertSort;
}
export function parseExpertFilter(sp: Record<string, string | string[] | undefined>): ExpertFilter {
  const one = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined)) ?? "";
  const sort = one("esort");
  return { who: one("who").trim().slice(0, 80), country: one("ecountry"), ror: /^0[a-z0-9]{6,11}$/.test(one("eror")) ? one("eror") : "", sort: Object.hasOwn(EXPERT_SORTS, sort) ? (sort as ExpertSort) : "active" };
}
/** `country`: the hub's name for a country code. */
export function filterExperts(rows: ExpertRow[], f: ExpertFilter, country: (cc: string) => string): ExpertRow[] {
  const ask = words(f.who);
  const by: Record<ExpertSort, (e: ExpertRow) => number> = { active: () => 0, papers: (e) => e.papers.length, guidelines: (e) => e.guidelines.length, leads: (e) => e.leads.length };
  return rows
    .filter((e) => {
      const text = words([e.name, ...e.orgs.flatMap((o) => [o.name, o.city])].join(" ")).join(" ");
      return (!f.ror || e.orgs.some((o) => o.ror.endsWith(`/${f.ror}`))) && (!f.country || country(e.orgs[0].cc) === f.country) && ask.every((w) => text.includes(w));
    })
    .sort((a, b) => by[f.sort](b) - by[f.sort](a) || byScore(a, b));
}

export function expertsCsv(rows: ExpertRow[], country: (cc: string) => string, meta: { query: string; sources: string[]; partial: string; thisYear: number }): string {
  const lines: (string | number)[][] = [
    ...meta.sources.map((x) => [`# Source: ${x}`]),
    ["# Real people's data from public sources, for internal use only: not for customers, slides or reports. No contact details."],
    ["# Papers show who is active on the disease, not who has patients or wants to take part. \"Same name\" is another entry with exactly this name: check whether it is the same person."],
    [`# Search: ${meta.query}`],
    ...(meta.partial ? [[`# ${meta.partial}.`]] : []),
    ["Person", "ORCID iD", "Workplace", "City", "Country", "ROR ID", "Other workplaces", "Papers", `Papers since ${meta.thisYear - RECENT_YEARS + 1}`, "As first or last author", "Guidelines and consensus papers", "Studies led", "Same name", "PubMed numbers", "Guidelines (PubMed)", "Studies led (numbers)"],
    ...rows.map((e) => [
      e.name,
      e.orcids.join(" "),
      e.orgs[0].name,
      e.orgs[0].city,
      country(e.orgs[0].cc),
      e.orgs[0].ror,
      e.orgs.slice(1, 4).map((o) => o.name).join("; "),
      e.papers.length,
      e.recent.length,
      e.lead.length,
      e.guidelines.length,
      e.leads.length,
      e.twin ? `${e.twin.papers} papers at ${e.twin.at}` : "",
      e.papers.join(" "),
      e.guidelines.join(" "),
      e.leads.map((l) => l.study).join(" "),
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
