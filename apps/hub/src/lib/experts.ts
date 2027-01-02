import "server-only";
import { readFile } from "node:fs/promises";
import { STUDY_CAP } from "./ctgov";
import { nameGroups, resolved } from "./learned-names";
import { AuthorBook, expertsFrom, guidelinesOf, guidelineTerm, LEAD_FIELDS, leadsIn, leadsOf, type Authorship, type Expert, type ExpertRow, type Lead } from "./experts-model";
import { openalexGet } from "./openalex";
import { nf, plan, say, sharedWork, step, type Track } from "./progress";
import { databaseOf } from "./publications-model";
import { fixture, inBatches, namesOrg, orgsByNumber, runPublications, search, short, type Publications, type Work } from "./publications";
import { pubmedSearchUrl, titleNames } from "./pubmed-model";
import { breather, MANY_PAPERS, quietRoom, roomForPapers, shared, trimByPapers } from "./shared";
import { allNames } from "./site-intel";
import { countryCode, ctgovParams, type SiteQuery } from "./site-intel-model";

/**
 * The key opinion leaders of a search: who wrote its papers (OpenAlex), which guidelines they co-wrote (PubMed, matched by
 * OpenAlex's number or ORCID iD) and which registered studies they lead (ClinicalTrials.gov, by name and place). Read with every
 * search since 2 January 2027 (they stand above the map and on the Results page), but always after the papers and one search at a
 * time: a search with the United States already takes nearly all of the server's memory, and reading the authors along with the
 * papers stopped it (1 January 2027). Kept in memory for twelve hours at
 * most; never written to the database, and never on a saved search, a shared link, a report or a slide.
 */
export interface Experts {
  rows: ExpertRow[];
  guidelines: { total: number; read: number; url: string; failed?: string };
  /** How many study leaders are no expert here (no two papers of this search), or could not be told apart. */
  leads: { studies: number; others: number; failed?: string };
  /** Why there are no authors: OpenAlex failed. */
  failed?: string;
}
type Found = { p: Publications; x: Experts };
const GUIDELINES_READ = 200;
const KEEP_MS = 12 * 60 * 60 * 1000;
const KEEP_MAX = 4;
const kept = shared("experts.kept", () => new Map<string, { at: number; value: Promise<Found>; track: Track }>());
const weigh = trimByPapers("experts", kept);
const pmidOf = (w: Work) => /(\d+)$/.exec(w.ids?.pmid ?? "")?.[1];

/** The authors of a work who work in the chosen countries, each with the addresses given. */
function authorsIn(w: Work, paper: string, codes: Set<string>): Authorship[] {
  return (w.authorships ?? []).flatMap((a): Authorship[] => {
    const here = new Set((a.institutions ?? []).filter((i) => !codes.size || codes.has((i.country_code ?? "").toUpperCase())).map((i) => i.id));
    if (!here.size || !a.author?.display_name) return [];
    return [
      {
        paper,
        author: short(a.author.id ?? ""),
        name: a.author.display_name,
        orcid: (a.author.orcid ?? "").replace("https://orcid.org/", ""),
        lead: a.author_position === "first" || a.author_position === "last",
        at: (a.affiliations ?? []).flatMap((f) => (f.raw_affiliation_string ? (f.institution_ids ?? []).filter((id) => here.has(id)).map((id) => ({ org: short(id), address: f.raw_affiliation_string! })) : [])),
      },
    ];
  });
}
/** OpenAlex's records of papers by PubMed number, a batch after the other, each cut to what is wanted as it is read. */
async function works<R>(ids: string[], take: (w: Work, paper: string) => R[], read?: (n: number) => void): Promise<R[]> {
  const fx = await fixture();
  const cut = (l: Work[]) => l.flatMap((w) => { const id = pmidOf(w); return id ? take(w, id) : []; });
  if (fx) return cut((fx.works ?? []).filter((w) => ids.includes(pmidOf(w) ?? "")));
  let n = 0;
  // A large search leaves the server little room: smaller answers, and a pause while somebody searches the data sources.
  const large = ids.length > MANY_PAPERS;
  const room = quietRoom(large ? 180_000 : 0, () => say("authors", "waiting while the real-world data sources are searched", n, ids.length));
  return inBatches(ids, large ? 25 : 50, 2, async (b) => {
    if (large) await room();
    const got = cut((await openalexGet<{ results: Work[] }>(`/works?per_page=50&select=ids,authorships&filter=pmid:${b.join("|")}`, { patient: true })).results);
    read?.((n += b.length));
    return got;
  });
}

async function authors(q: SiteQuery, p: Publications): Promise<Expert[]> {
  const codes = new Set(q.countries.map(countryCode));
  const ids = p.papers.filter((x) => databaseOf(x.id) === "pubmed").map((x) => x.id);
  const book = new AuthorBook();
  await works(ids, (w, paper) => (authorsIn(w, paper, codes).forEach((a) => book.add(a)), []), (n) => say("authors", `${nf(n)} of ${nf(ids.length)} papers`, n, ids.length));
  const list = book.repeated(() => true);
  const known = await orgsByNumber(new Set(list.flatMap((a) => a.at.map((x) => x.org))), await fixture());
  const named = namesOrg(known);
  const yes = new Map<string, boolean>();
  const breathe = breather();
  for (const a of list)
    for (const { org, address } of a.at) {
      const key = `${org} ${address}`;
      if (!yes.has(key)) yes.set(key, known.has(org) && named(address, known.get(org)!));
      await breathe();
    }
  const years = new Map(p.papers.map((x) => [x.id, Number(x.year) || 0]));
  return expertsFrom(list, (id) => years.get(id) ?? 0, known, new Date().getUTCFullYear(), (org, address) => !!yes.get(`${org} ${address}`));
}

async function guidelines(q: SiteQuery): Promise<{ wrote: Pick<Authorship, "paper" | "author" | "orcid">[]; total: number; read: number; url: string }> {
  const fx = await fixture();
  const term = guidelineTerm([...new Set([q.condition, ...titleNames(resolved(q.condition), nameGroups())])], new Date().getUTCFullYear());
  const set = fx?.guidelines?.[q.condition.toLowerCase()] ?? [];
  const { total, ids } = fx ? { total: set.length, ids: set } : await search(term, GUIDELINES_READ);
  // Any country: a guideline's authors are matched to the experts by their number, whatever address they gave there.
  const wrote = await works(ids, (w, paper) => (w.authorships ?? []).map((a) => ({ paper, author: short(a.author?.id ?? ""), orcid: (a.author?.orcid ?? "").replace("https://orcid.org/", "") })));
  return { wrote, total, read: ids.length, url: pubmedSearchUrl(term) };
}

async function studyLeads(typed: SiteQuery): Promise<{ leads: Lead[]; studies: number }> {
  type Page = { studies?: Parameters<typeof leadsIn>[0]; nextPageToken?: string };
  if (process.env.CTGOV_FIXTURE) {
    const { studies = [] } = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as Page;
    return { leads: leadsIn(studies, typed.countries), studies: studies.length };
  }
  const params = ctgovParams(allNames(typed));
  params.set("fields", LEAD_FIELDS.join(","));
  params.set("pageSize", "100");
  params.set("format", "json");
  const leads: Lead[] = [];
  let studies = 0;
  for (let token: string | undefined = ""; token !== undefined && studies < STUDY_CAP; ) {
    if (token) params.set("pageToken", token);
    const res = await fetch(`https://clinicaltrials.gov/api/v2/studies?${params}`, { signal: AbortSignal.timeout(30_000), headers: { accept: "application/json" }, cache: "no-store" });
    if (!res.ok) throw new Error(`ClinicalTrials.gov answered ${res.status}`);
    const page = (await res.json()) as Page;
    leads.push(...leadsIn(page.studies ?? [], typed.countries));
    studies += page.studies?.length ?? 0;
    say("leads", `${nf(studies)} studies read`);
    token = page.nextPageToken;
  }
  return { leads, studies };
}

/** One search after the other reads its people. */
const line = shared("experts.line", () => ({ last: Promise.resolve() as Promise<unknown> }));
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = line.last.then(work);
  line.last = mine.then(() => {}, () => {});
  return mine;
}

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** One source failing costs only its own column. */
const orSaid = <T,>(work: Promise<T>): Promise<T | string> => work.catch(said);

async function read(q: SiteQuery, ticked: string[] | null): Promise<Found> {
  plan([
    { id: "papers", label: "The papers on the disease", weight: 4 },
    { id: "authors", label: "Who wrote them (OpenAlex)", weight: 3 },
    { id: "guidelines", label: "Who co-wrote guidelines (PubMed)" },
    { id: "leads", label: "Who leads registered studies (ClinicalTrials.gov)" },
  ]);
  const note = (v: unknown, ok: () => string) => (typeof v === "string" ? { state: "failed" as const, note: v } : ok());
  const p = await step("papers", "waiting for the publications", () => runPublications(q, ticked), (v) => `${nf(v.papers.length)} papers`);
  return inTurn(() => peopleOf(q, p, note));
}
async function peopleOf(q: SiteQuery, p: Publications, note: (v: unknown, ok: () => string) => string | { state: "failed"; note: string }): Promise<Found> {
  roomForPapers(p.papers.length, p.complete);
  // One after the other, for the server's memory.
  const people = await step("authors", "asking who wrote them", () => orSaid(authors(q, p)), (v) => note(v, () => `${nf(v.length)} people with two papers or more`));
  const g = await step("guidelines", "asking for guidelines and consensus papers", () => orSaid(guidelines(q)), (v) => note(v, () => `${nf((v as { read: number }).read)} read`));
  const l = await step("leads", "asking whom the studies name", () => orSaid(studyLeads(q)), (v) => note(v, () => `${nf((v as { leads: Lead[] }).leads.length)} names`));
  const experts = typeof people === "string" ? [] : people;
  const wrote = typeof g === "string" ? new Map<string, string[]>() : guidelinesOf(experts, g.wrote);
  const led = typeof l === "string" ? { by: new Map<string, Lead[]>(), others: 0 } : leadsOf(experts, l.leads);
  return {
    p,
    x: {
      rows: experts.map((e) => ({ ...e, guidelines: wrote.get(e.id) ?? [], leads: led.by.get(e.id) ?? [] })),
      guidelines: typeof g === "string" ? { total: 0, read: 0, url: "", failed: g } : { total: g.total, read: g.read, url: g.url },
      leads: typeof l === "string" ? { studies: 0, others: 0, failed: l } : { studies: l.studies, others: led.others },
      ...(typeof people === "string" ? { failed: people } : {}),
    },
  };
}

const keyOf = (q: SiteQuery, ticked: string[] | null) => JSON.stringify([q.condition.toLowerCase(), q.terms, [...q.countries].sort(), [...q.types].sort(), q.status, q.since, ticked && [...ticked].sort()]);
/** How far the reading is, for the screen that waits for it. */
export const expertsTrack = (q: SiteQuery, ticked: string[] | null) => kept.get(keyOf(q, ticked))?.track;

/** The experts of a search and the publications they come from. */
export function runExperts(q: SiteQuery, ticked: string[] | null): Promise<Found> {
  const key = keyOf(q, ticked);
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.value;
  const { value, track } = sharedWork(() => read(q, ticked));
  const mine = { at: Date.now(), value, track };
  kept.delete(key);
  kept.set(key, mine);
  while (kept.size > KEEP_MAX) kept.delete(kept.keys().next().value!);
  // What failed is asked for again after a minute, so that those waiting for the same answer all hear of it.
  const soon = () => void (mine.at = Date.now() - KEEP_MS + 60_000);
  value.then(({ p }) => weigh(value, p.papers.length), () => {});
  value.then(({ x }) => (x.failed || x.guidelines.failed || x.leads.failed) && soon(), soon);
  return value;
}

/** The credit lines for the view and its file. */
export function expertSources(p: Publications, x: Experts): string[] {
  const on = p.readAt.slice(0, 10);
  return [
    `Data from OpenAlex (openalex.org), CC0: the authors of the papers, their ORCID iDs and organisations. Read: ${on}.`,
    `PubMed (pubmed.ncbi.nlm.nih.gov), U.S. National Library of Medicine: the papers and guidelines. Read: ${on}. No endorsement by NLM implied.`,
    ...(x.leads.failed ? [] : [`ClinicalTrials.gov, U.S. National Library of Medicine: the people the studies name as principal investigator or study chair. Read: ${on}.`]),
  ];
}
