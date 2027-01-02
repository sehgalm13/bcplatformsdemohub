import "server-only";
import { keepAnswers, keepSearch, keptSearch, knownAnswers } from "./search-store";
import { readFile } from "node:fs/promises";
import { getJson } from "./epi-fetch";
import { nameGroups, resolved } from "./learned-names";
import { confirmRorMatch } from "./hospital-match-model";
import { doiKey, epmcQuery, epmcSearchUrl, MORE_READ, newPapers, parseEpmcPapers, parsePmcPapers, pmcTerm, type EpmcRecord, type MorePaper } from "./more-papers-model";
import { EUTILS, inTurn, ncbiQuery } from "./ncbi";
import { openalexGet } from "./openalex";
import { addressNames, addressParts, countryName, databaseOf, inCityOf, INDEXED_READ, isUnitOnly, kindOf, meshFor, namesakeElsewhere, nameOptions, orgRows, PAPERS_READ, parsePapers, publicationsTerm, townsOf, type Database, type MeshRecord, type NameOption, type Org, type OrgRow, type Paper, type PaperOrgs } from "./publications-model";
import { pubmedSearchUrl, titleNames } from "./pubmed-model";
import { countryCode, type SiteQuery } from "./site-intel-model";
import { nf, over, plan, say, sharedWork, step, testPause, type Planned, type Track } from "./progress";
import { shared, releaseCopies, roomForPapers, trimByPapers } from "./shared";
import { pause } from "./snapshot-io";

/**
 * The publications of a search: study papers of every design that name the condition, each with its study type, and the
 * organisations their authors work at (OpenAlex). Every search asks PubMed, PubMed Central and Europe PMC: PubMed holds
 * nearly all papers, the other two add what it does not have. With CTGOV_FIXTURE set, the fixture's `publications` part
 * answers and nothing leaves the server.
 */

const FETCH_BATCH = 200;
const WORKS_BATCH = 50;
const KEEP_MS = 12 * 60 * 60 * 1000;
/** Searches kept in memory (titles and organisation rows only, about 3 MB each at most). */
const KEEP_MAX = 6;

export interface Publications {
  options: NameOption[];
  /** The names searched. */
  names: string[];
  /** The heading PubMed's dictionary has for the condition, when it knows it. */
  heading?: string;
  papers: Paper[];
  /** The databases asked: how many of the papers each gave (a paper counts for one only), and why one is missing. */
  databases: DatabaseRead[];
  /** Papers found that name only the opposite of the disease ("non-small cell"): left out. */
  setAside: number;
  total: number;
  /** Every paper found was read: only then are organisations ranked and counted. */
  complete: boolean;
  /** Papers filed under the heading that do not name the condition: listed apart, never counted. */
  indexed: { papers: Paper[]; total: number; url: string };
  rows: OrgRow[];
  /** Papers for which OpenAlex gave no organisation at all. */
  withoutOrg: number;
  /** Why the organisations are missing, when OpenAlex failed; the papers stay. */
  orgsFailed?: string;
  url: string;
  readAt: string;
  fixture: boolean;
}
export interface DatabaseRead {
  id: Database;
  papers: number;
  /** The same search on the database's own website. */
  url: string;
  /** It found more than are read. */
  capped?: number;
  failed?: string;
}
export class PublicationsError extends Error {}

export interface Work {
  ids?: { pmid?: string; pmcid?: string; doi?: string };
  locations?: { landing_page_url?: string | null }[];
  authorships?: { author?: { id?: string | null; display_name?: string | null; orcid?: string | null }; author_position?: string; institutions?: { id: string; country_code?: string | null; type?: string | null }[]; affiliations?: { raw_affiliation_string?: string; institution_ids?: string[] }[] }[];
}
interface OaOrg {
  id: string;
  ror?: string | null;
  display_name: string;
  display_name_alternatives?: string[] | null;
  display_name_acronyms?: string[] | null;
  geo?: { city?: string | null; latitude?: number | null; longitude?: number | null } | null;
  country_code?: string | null;
  type?: string | null;
  associated_institutions?: { display_name: string; relationship: string; ror?: string | null }[] | null;
}
export interface Fixture {
  /** PubMed numbers of guidelines per search. */
  guidelines?: Record<string, string[]>;
  mesh?: MeshRecord[];
  /** PubMed's XML per search (the condition, folded to lower case), and its counts. */
  searches?: Record<string, { total: number; xml: string; indexedTotal?: number; indexedXml?: string; pmcXml?: string; epmc?: EpmcRecord[] }>;
  works?: Work[];
  orgs?: OaOrg[];
  failOrgs?: string[];
  /** Conditions for which PubMed Central, or Europe PMC, fails. */
  failPmc?: string[];
  failEpmc?: string[];
}
export async function fixture(): Promise<Fixture | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  return (JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { publications?: Fixture }).publications ?? {};
}

// ---------- PubMed ----------

const numbers = (l: string[] | undefined) => (l ?? []).filter((x) => /^\d+$/.test(x));
export async function search(term: string, max: number): Promise<{ total: number; ids: string[] }> {
  const j = await inTurn(() => getJson<{ esearchresult?: { count?: string; idlist?: string[] } }>("pubmed", `${EUTILS}/esearch.fcgi?${ncbiQuery("pubmed")}&retmode=json&sort=relevance&retmax=${max}&term=${encodeURIComponent(term)}`));
  return { total: Number(j.esearchresult?.count ?? 0) || 0, ids: numbers(j.esearchresult?.idlist) };
}
/** Titles of papers by number, a batch after the other (about 5 MB of XML each, dropped at once). */
export async function papersById(ids: string[], names: string[] = []): Promise<Paper[]> {
  const fx = await fixture();
  if (fx) {
    const all = Object.values(fx.searches ?? {}).flatMap((s) => parsePapers(s.xml + (s.indexedXml ?? "")));
    return ids.flatMap((id) => all.find((p) => p.id === id) ?? []);
  }
  const out: Paper[] = [];
  for (let i = 0; i < ids.length; i += FETCH_BATCH) {
    say("pubmed", `${nf(i)} of ${nf(ids.length)} papers read`, i, ids.length);
    // `view=papers` is ignored by PubMed: it keeps these answers apart from the published studies mode's in the cache.
    out.push(...(await inTurn(() => getJson<Paper[]>("pubmed", `${EUTILS}/efetch.fcgi?${ncbiQuery("pubmed")}&retmode=xml&view=papers${names.length ? `&about=${encodeURIComponent(names.join("|"))}` : ""}&id=${ids.slice(i, i + FETCH_BATCH).join(",")}`, "application/xml", async (res) => parsePapers(await res.text(), names), ids.length <= FETCH_BATCH))));
  }
  const order = new Map(ids.map((id, k) => [id, k]));
  return out.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

/** The heading of PubMed's dictionary that carries one of the names; a dictionary that does not answer only costs its suggestions. */
async function dictionary(names: string[], fx: Fixture | null): Promise<MeshRecord | null> {
  if (fx) return meshFor(names, fx.mesh ?? []);
  try {
    const term = names.map((n) => `"${n.replace(/["[\]]/g, " ")}"[mh]`).join(" OR ");
    const found = await inTurn(() => getJson<{ esearchresult?: { idlist?: string[] } }>("pubmed", `${EUTILS}/esearch.fcgi?${ncbiQuery("mesh")}&retmode=json&retmax=20&term=${encodeURIComponent(term)}`));
    const ids = numbers(found.esearchresult?.idlist);
    if (!ids.length) return null;
    const j = await inTurn(() =>
      getJson<{ result?: Record<string, { ds_recordtype?: string; ds_meshui?: string; ds_meshterms?: string[] }> }>("pubmed", `${EUTILS}/esummary.fcgi?${ncbiQuery("mesh")}&retmode=json&id=${ids.join(",")}`),
    );
    return meshFor(
      names,
      ids.flatMap((id) => {
        const r = j.result?.[id];
        return r?.ds_recordtype === "descriptor" && r.ds_meshterms?.length ? [{ ui: r.ds_meshui ?? "", terms: r.ds_meshterms }] : [];
      }),
    );
  } catch (e) {
    console.warn("[publications] dictionary:", e instanceof Error ? e.message : e);
    return null;
  }
}

// ---------- PubMed Central and Europe PMC ----------

/** Articles per request: PubMed Central sends their full text (about 0.1 MB each), of which only the head is kept. */
const PMC_BATCH = 20;
const EPMC_PAGE = 100;
type More = { papers: MorePaper[]; total: number; failed?: string };

async function fromPmc(term: string, names: string[]): Promise<More> {
  const j = await inTurn(() => getJson<{ esearchresult?: { count?: string; idlist?: string[] } }>("pmc", `${EUTILS}/esearch.fcgi?${ncbiQuery("pmc")}&retmode=json&sort=relevance&retmax=${MORE_READ}&term=${encodeURIComponent(term)}`));
  const ids = numbers(j.esearchresult?.idlist);
  const papers: MorePaper[] = [];
  for (let i = 0; i < ids.length; i += PMC_BATCH) {
    say("pmc", `${nf(i)} of ${nf(ids.length)} records read`, i, ids.length);
    papers.push(
      // `view` and `about` are ignored by PubMed Central: they keep these answers apart in the cache.
      ...(await inTurn(() => getJson<MorePaper[]>("pmc", `${EUTILS}/efetch.fcgi?${ncbiQuery("pmc")}&retmode=xml&view=heads&about=${encodeURIComponent(names.join("|"))}&id=${ids.slice(i, i + PMC_BATCH).join(",")}`, "application/xml", async (res) => parsePmcPapers(await res.text(), names)))),
    );
  }
  return { papers, total: Number(j.esearchresult?.count ?? 0) || 0 };
}

async function fromEpmc(query: string, names: string[]): Promise<More> {
  const papers: MorePaper[] = [];
  let total = 0;
  let cursor = "*";
  for (let read = 0; read < MORE_READ; read += EPMC_PAGE) {
    const page = await getJson<{ papers: MorePaper[]; total: number; next: string }>(
      "epmc",
      `https://www.ebi.ac.uk/europepmc/webservices/rest/searchPOST?format=json&resultType=core&pageSize=${EPMC_PAGE}&cursorMark=${encodeURIComponent(cursor)}&query=${encodeURIComponent(query)}`,
      "application/json",
      async (res) => {
        const j = (await res.json()) as { hitCount?: number; nextCursorMark?: string; resultList?: { result?: EpmcRecord[] } };
        // An answer without a count is an error page, never "no papers".
        if (typeof j.hitCount !== "number") throw new Error("the source did not answer the search");
        return { papers: parseEpmcPapers(j.resultList?.result ?? [], names), total: j.hitCount, next: j.nextCursorMark ?? "" };
      },
    );
    papers.push(...page.papers);
    total = page.total;
    say("epmc", `${nf(Math.min(read + EPMC_PAGE, total, MORE_READ))} of ${nf(Math.min(total, MORE_READ))} records read`, read + EPMC_PAGE, Math.min(total, MORE_READ));
    if (read + EPMC_PAGE >= total || !page.next || page.next === cursor) break;
    cursor = page.next;
  }
  return { papers, total };
}
/** One database failing costs only its own papers. */
const orFailed = (ask: Promise<More>): Promise<More> => ask.catch((e: unknown) => ({ papers: [], total: 0, failed: e instanceof Error ? e.message : String(e) }));

// ---------- OpenAlex ----------

const orgCache = shared("publications.orgCache", () => new Map<string, { at: number; org: Org }>());
export const short = (id: string) => id.replace("https://openalex.org/", "");
const toOrg = (o: OaOrg): Org => ({
  id: short(o.id),
  ror: o.ror ?? "",
  name: o.display_name,
  names: o.display_name_alternatives ?? [],
  acronyms: o.display_name_acronyms ?? [],
  city: o.geo?.city ?? "",
  ...(typeof o.geo?.latitude === "number" && typeof o.geo.longitude === "number" ? { geo: { lat: o.geo.latitude, lon: o.geo.longitude } } : {}),
  cc: (o.country_code ?? "").toUpperCase(),
  kind: kindOf(o.type, [o.display_name, ...(o.display_name_alternatives ?? [])]),
  ...(() => {
    const parents = (o.associated_institutions ?? []).filter((x) => x.relationship === "parent");
    return parents.length ? { parent: parents.map((p) => p.display_name).join("; "), parentRors: parents.flatMap((p) => p.ror ?? []) } : {};
  })(),
});

export async function inBatches<T, R>(list: T[], size: number, at: number, ask: (batch: T[]) => Promise<R[]>): Promise<R[]> {
  const batches: T[][] = [];
  for (let i = 0; i < list.length; i += size) batches.push(list.slice(i, i + size));
  const out: R[][] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(at, batches.length) }, async () => {
      while (next < batches.length) {
        const k = next++;
        out[k] = await ask(batches[k]);
      }
    }),
  );
  return out.flat();
}

const pubmedNumber = (w: Work) => /(\d+)$/.exec(w.ids?.pmid ?? "")?.[1];
/** The organisations of each paper in the chosen countries, with the addresses tied to each. Author names are dropped as the answer is read. */
function toPaperOrgs(works: Work[], codes: Set<string>, idOf = pubmedNumber): { papers: PaperOrgs[]; withOrg: Set<string>; ids: Set<string> } {
  const papers: PaperOrgs[] = [];
  const withOrg = new Set<string>();
  const ids = new Set<string>();
  for (const w of works) {
    const paper = idOf(w);
    if (!paper) continue;
    const orgs = new Map<string, Set<string>>();
    for (const a of w.authorships ?? []) {
      for (const i of a.institutions ?? []) {
        withOrg.add(paper);
        if (codes.size && !codes.has((i.country_code ?? "").toUpperCase())) continue;
        if (!orgs.has(i.id)) orgs.set(i.id, new Set());
      }
      for (const f of a.affiliations ?? []) for (const id of f.institution_ids ?? []) if (f.raw_affiliation_string) orgs.get(id)?.add(f.raw_affiliation_string);
    }
    for (const id of orgs.keys()) ids.add(id);
    papers.push({ id: paper, orgs: [...orgs].map(([id, x]) => ({ id: short(id), addresses: [...x] })) });
  }
  return { papers, withOrg, ids };
}

/**
 * OpenAlex's records of the papers PubMed does not have, by DOI, else by PubMed Central number. A preprint whose record
 * carries a PubMed number has been published since: PubMed's search decides about that article, so the preprint is dropped.
 */
async function moreWorks(more: MorePaper[], codes: Set<string>, fx: Fixture | null): Promise<{ parts: ReturnType<typeof toPaperOrgs>[]; published: Set<string> }> {
  const byDoi = new Map(more.flatMap((p) => (p.doi && !/[|,]/.test(p.doi) ? [[doiKey(p.doi), p.id] as const] : [])));
  const byPmc = new Map(more.filter((p) => p.id.startsWith("PMC")).map((p) => [p.id.slice(3), p.id]));
  const idOf = (w: Work) =>
    byPmc.get(/(\d+)\/?$/.exec(w.ids?.pmcid ?? "")?.[1] ?? "") ?? [w.ids?.doi, ...(w.locations ?? []).map((l) => l.landing_page_url)].flatMap((x) => (x ? (byDoi.get(doiKey(x)) ?? []) : []))[0];
  const cut = (works: Work[]) => ({ part: toPaperOrgs(works.filter((w) => !w.ids?.pmid), codes, idOf), published: works.flatMap((w) => (w.ids?.pmid ? (idOf(w) ?? []) : [])) });
  const withDoi = more.filter((p) => p.doi && byDoi.get(doiKey(p.doi)) === p.id).map((p) => `doi:${p.doi}`);
  const rest = more.filter((p) => p.id.startsWith("PMC") && !withDoi.includes(`doi:${p.doi}`)).map((p) => `pmcid:${p.id}`);
  const ask = async (b: string[]) => [cut((await openalexGet<{ results: Work[] }>(`/works?per_page=100&select=ids,authorships,locations&filter=${b[0].slice(0, b[0].indexOf(":"))}:${b.map((x) => encodeURIComponent(x.slice(x.indexOf(":") + 1))).join("|")}`, { patient: true })).results)];
  const got = fx ? [cut((fx.works ?? []).filter((w) => idOf(w)))] : [...(await inBatches(withDoi, WORKS_BATCH, 2, ask)), ...(await inBatches(rest, WORKS_BATCH, 2, ask))];
  return { parts: got.map((x) => x.part), published: new Set(got.flatMap((x) => x.published)) };
}

/** Whether an author's address names an organisation, by the rules that decide what counts as confirmed. */
export function namesOrg(known: Map<string, Org>): (address: string, org: Org) => boolean {
  // A hospital's name can be written another way round ("The Second Hospital of Lanzhou University"): one part of the
  // address then has to name it by the rules that check ROR's proposals for trial sites.
  const towns = new Map<string, ReturnType<typeof townsOf>>();
  const townsIn = (cc: string) => {
    if (!towns.has(cc)) towns.set(cc, townsOf(known.values(), cc));
    return towns.get(cc)!;
  };
  return (address, org) =>
    (addressNames(address, org) && !namesakeElsewhere(address, org, townsIn(org.cc))) ||
    (org.kind === "hospital" &&
      inCityOf(address, org.city) &&
      addressParts(address).some((name) => !isUnitOnly(name) && confirmRorMatch({ name, city: org.city, country: countryName(org.cc) }, { id: org.ror, name: org.name, city: org.city, score: 1, names: [org.name, ...org.names] })));
}
/** The organisations of these OpenAlex numbers, from memory where they were read in the last week. */
export async function orgsByNumber(ids: Iterable<string>, fx: Fixture | null): Promise<Map<string, Org>> {
  const known = new Map<string, Org>();
  const ask: string[] = [];
  const wanted = [...new Set(ids)];
  if (!fx) for (const [id, x] of await knownAnswers<Org>("openalex-org", wanted.filter((id) => Date.now() - (orgCache.get(id)?.at ?? 0) >= 14 * KEEP_MS), 14 * KEEP_MS)) if (x.v) orgCache.set(id, { at: x.at, org: x.v });
  for (const id of wanted) {
    const hit = orgCache.get(id);
    if (hit && Date.now() - hit.at < 14 * KEEP_MS) known.set(id, hit.org);
    else ask.push(id);
  }
  const got = fx
    ? (fx.orgs ?? [])
    : await inBatches(
        ask,
        100,
        3,
        async (b) =>
          (await openalexGet<{ results: OaOrg[] }>(`/institutions?per_page=100&select=id,ror,display_name,display_name_alternatives,display_name_acronyms,geo,country_code,type,associated_institutions&filter=id:${b.join("|")}`, { patient: true })).results,
      );
  for (const o of got) {
    const org = toOrg(o);
    known.set(org.id, org);
    if (!fx) orgCache.set(org.id, { at: Date.now(), org });
  }
  if (!fx) void keepAnswers("openalex-org", got.map((o) => [short(o.id), known.get(short(o.id))]));
  if (orgCache.size > 4000) for (const k of [...orgCache.keys()].slice(0, 1000)) orgCache.delete(k);
  return known;
}

/** The authors' organisations per batch: OpenAlex's answers (about 20 KB a paper) are cut to them at once. */
async function organisations(pmids: string[], read: Promise<Paper[]>, others: Promise<MorePaper[]>, countries: string[], complete: boolean, fx: Fixture | null): Promise<{ rows: OrgRow[]; withoutOrg: number; published: Set<string> }> {
  const codes = new Set(countries.map(countryCode));
  let asked = 0;
  const parts = fx
    ? [toPaperOrgs((fx.works ?? []).filter((w) => pmids.some((p) => w.ids?.pmid?.endsWith(`/${p}`))), codes)]
    : await inBatches(pmids, WORKS_BATCH, 3, async (b) => (say("orgs", `asking about the authors of ${nf((asked += b.length))} of ${nf(pmids.length)} papers`, asked, pmids.length * 1.5), [toPaperOrgs((await openalexGet<{ results: Work[] }>(`/works?per_page=${WORKS_BATCH}&select=ids,authorships&filter=pmid:${b.join("|")}`, { patient: true })).results, codes)]));
  const more = await others;
  const { parts: moreParts, published } = await moreWorks(more, codes, fx);
  parts.push(...moreParts);
  // Only papers that were read count, so every number opens as many papers as it says.
  const inHand = new Set([...(await read), ...more.filter((p) => !published.has(p.id))].map((p) => p.id));
  // OpenAlex can hold a paper twice; `orgRows` counts it once per organisation.
  const papers = parts.flatMap((x) => x.papers).filter((p) => inHand.has(p.id));
  const withOrg = new Set(parts.flatMap((x) => [...x.withOrg]));
  const ids = new Set(parts.flatMap((x) => [...x.ids]));
  const known = await orgsByNumber([...ids].map(short), fx);
  const named = namesOrg(known);
  // Every address is checked here in short turns, so the server keeps answering; the rows then only look the answers up.
  const yes = new Set<string>();
  say("orgs", `checking that each author's address names one of ${nf(known.size)} organisations`, 5, 6);
  let turn = Date.now();
  for (const p of papers)
    for (const { id, addresses } of p.orgs) {
      const org = known.get(id);
      if (org) for (const a of addresses) if (!yes.has(`${id} ${a}`) && named(a, org)) yes.add(`${id} ${a}`);
      if (Date.now() - turn > 20) {
        await pause();
        turn = Date.now();
      }
    }
  const rows = orgRows(papers, known, countries, complete, (address, org) => yes.has(`${org.id} ${address}`));
  return { rows, withoutOrg: [...inHand].filter((p) => !withOrg.has(p)).length, published };
}

// ---------- the whole ----------

const kept = shared("publications.kept", () => new Map<string, { at: number; value: Promise<Publications> }>());
const weigh = trimByPapers("publications", kept);
/** The steps of each read, by the same key (also of the offline test data, which is not kept). */
const tracks = shared("publications.tracks", () => new Map<string, Track>());
const keyOf = (q: SiteQuery, ticked: string[] | null) => JSON.stringify([q.condition.toLowerCase(), q.terms, [...q.countries].sort(), ticked && [...ticked].sort()]);
/** How far a search's papers are, for the screen that waits for them. */
export const publicationsTrack = (q: SiteQuery, ticked: string[] | null) => tracks.get(keyOf(q, ticked));
/** An answer that lacks one of the databases is asked again sooner. */
const KEEP_PART_MS = 5 * 60 * 1000;
/** A failure is kept for a minute, so that those waiting for the same read all hear of it instead of each starting it again. */
const KEEP_FAILED_MS = 60 * 1000;

/** The publications for a registry search and the names ticked (none: the default ones). Asked again within 12 hours, the same answer. */
export function runPublications(q: SiteQuery, ticked: string[] | null): Promise<Publications> {
  const key = keyOf(q, ticked);
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS)
    // The page and its lists are bundled apart: a failure passed from one to the other gets this bundle's error class.
    return hit.value.catch((e: unknown) => {
      throw e instanceof PublicationsError ? e : new PublicationsError(e instanceof Error ? e.message : String(e));
    });
  let before: number | null = null;
  const { value, track } = sharedWork(async () => {
    const was = await keptSearch("papers", key);
    const p = was && unpackPapers(was.items);
    if (!p) return read(q, ticked);
    before = was.at;
    plan(STEPS);
    for (const s of STEPS) over(s.id, `read at ${p.readAt.slice(11, 16)} UTC, still current`);
    return p;
  });
  tracks.delete(key);
  tracks.set(key, track);
  while (tracks.size > KEEP_MAX) tracks.delete(tracks.keys().next().value!);
  if (!process.env.CTGOV_FIXTURE) {
    kept.set(key, { at: Date.now(), value });
    const failed = () => void kept.set(key, { at: Date.now() - KEEP_MS + KEEP_FAILED_MS, value });
    // An answer without its organisations, or none at all, is asked for again after a minute.
    value.then(
      (v) => {
        weigh(value, v.papers.length);
        if (before) kept.set(key, { at: before, value });
        else if (!v.orgsFailed && !v.databases.some((d) => d.failed)) void keepSearch("papers", key, Date.now(), () => packPapers(v));
        if (v.orgsFailed) failed();
        else if (v.databases.some((d) => d.failed)) kept.set(key, { at: Date.now() - KEEP_MS + KEEP_PART_MS, value });
      },
      failed,
    );
    while (kept.size > KEEP_MAX) kept.delete(kept.keys().next().value!);
  }
  return value;
}

const STEPS: Planned[] = [
  { id: "mesh", label: "Finding the disease's names in PubMed's dictionary" },
  { id: "pubmed", label: "PubMed", weight: 4 },
  { id: "pmc", label: "PubMed Central" },
  { id: "epmc", label: "Europe PMC" },
  { id: "orgs", label: "Finding the authors' hospitals (OpenAlex)", weight: 4 },
];
/** The papers and their organisations in small parts, to be kept: never an author's name or address (they are not part of them). */
function* packPapers({ papers, rows, ...head }: Publications): Generator<object> {
  yield { head };
  for (const paper of papers) yield { paper };
  for (const row of rows) yield { row };
}
function unpackPapers(items: unknown[]): Publications | null {
  const head = (items[0] as { head?: Omit<Publications, "papers" | "rows"> } | undefined)?.head;
  if (!head) return null;
  const papers: Paper[] = [];
  const rows: OrgRow[] = [];
  for (const x of items.slice(1) as ({ paper: Paper } | { row: OrgRow })[]) "paper" in x ? papers.push(x.paper) : rows.push(x.row);
  return { ...head, papers, rows };
}

async function read(q: SiteQuery, ticked: string[] | null): Promise<Publications> {
  releaseCopies();
  const fx = await fixture();
  const group = titleNames(resolved(q.condition), nameGroups());
  plan(STEPS);
  const mesh = await step("mesh", "asking the dictionary", () => dictionary([...new Set([q.condition, ...group])], fx), (m) => (m ? `filed under "${m.terms[0]}"` : "no entry of its own"));
  const options = nameOptions(q.condition, group, mesh);
  const names = ticked ?? options.filter((o) => o.byDefault).map((o) => o.name);
  // A ticked name that is not on offer (an edited address) is searched and shown like the others.
  for (const n of names) if (!options.some((o) => o.name.toLowerCase() === n.toLowerCase())) options.push({ name: n, byDefault: false, origin: "typed" });
  const base = { names, countries: q.countries, terms: q.terms, thisYear: new Date().getUTCFullYear() };
  const heading = mesh?.terms[0];
  const indexedTerm = heading ? publicationsTerm(base, heading) : "";

  const term = publicationsTerm(base);
  let papers: Paper[] = [];
  let total = 0;
  let setAside = 0;
  let complete = false;
  let indexed: Publications["indexed"] = { papers: [], total: 0, url: indexedTerm ? pubmedSearchUrl(indexedTerm) : "" };
  if (fx) {
    const f = fx.searches?.[q.condition.toLowerCase()];
    papers = parsePapers(f?.xml ?? "");
    total = f?.total ?? 0;
    complete = total <= PAPERS_READ && papers.length >= total * 0.98;
    indexed = { ...indexed, papers: parsePapers(f?.indexedXml ?? ""), total: f?.indexedTotal ?? 0 };
  }
  const none = q.condition.toLowerCase();
  const pmc = pmcTerm(base);
  const epmc = epmcQuery(base);
  /** A database that fails costs its own papers only, and says so. */
  const told = (id: string, ask: Promise<More>) => step(id, "asking for papers PubMed does not have", () => orFailed(ask), (m) => (m.failed ? { state: "failed", note: m.failed } : `${nf(m.papers.length)} more papers`));
  if (!fx) say("pubmed", "asking for study papers that name the disease");
  const asked = {
    pmc: told("pmc", fx ? (fx.failPmc?.includes(none) ? Promise.reject(new Error("PubMed Central answered 503")) : Promise.resolve(((l) => ({ papers: l, total: l.length }))(parsePmcPapers(fx.searches?.[none]?.pmcXml ?? "", names)))) : fromPmc(pmc, names)),
    epmc: told("epmc", fx ? (fx.failEpmc?.includes(none) ? Promise.reject(new Error("Europe PMC answered 503")) : Promise.resolve(((l) => ({ papers: l, total: l.length }))(parseEpmcPapers(fx.searches?.[none]?.epmc ?? [], names)))) : fromEpmc(epmc, names)),
  };
  let more: MorePaper[] = [];
  let rows: OrgRow[] = [];
  let withoutOrg = 0;
  let orgsFailed: string | undefined;
  /** The organisations, asked while PubMed is still being read: a failure only costs the hospitals. */
  const askOrgs = async (ids: string[], read: Promise<Paper[]>) => {
    say("orgs", "asking who wrote them");
    const others = Promise.all([read, asked.pmc, asked.epmc]).then(([l, a, b]) => newPapers(l, [...a.papers, ...b.papers]));
    others.catch(() => {});
    try {
      if (fx?.failOrgs?.includes(none)) throw new Error("OpenAlex answered 503.");
      const found = await organisations(ids, read, others, q.countries, total <= PAPERS_READ, fx);
      ({ rows, withoutOrg } = found);
      more = (await others).filter((p) => !found.published.has(p.id));
      over("orgs", `${nf(rows.length)} organisations`);
    } catch (e) {
      orgsFailed = e instanceof Error ? e.message : String(e);
      over("orgs", orgsFailed, "failed");
      more = await others;
    }
  };
  if (fx) await testPause(q.condition);
  if (fx) over("pubmed", `${nf(papers.length)} study papers`);
  if (fx) await askOrgs(papers.map((p) => p.id), Promise.resolve(papers));
  else
    try {
      const found = await search(term, PAPERS_READ);
      total = found.total;
      roomForPapers(found.ids.length, total <= PAPERS_READ);
      const later = indexedTerm ? await search(indexedTerm, INDEXED_READ) : { total: 0, ids: [] };
      // One fetch for both, so the papers listed apart cost no request of their own.
      const all = papersById([...found.ids, ...later.ids], names).then((l) => new Map(l.map((p) => [p.id, p])));
      const pick = (from: Map<string, Paper>, ids: string[]) => ids.flatMap((id) => from.get(id) ?? []).filter((p) => !p.other);
      const read = all.then((m) => pick(m, found.ids));
      const orgs = askOrgs(found.ids, read);
      // A failure of PubMed is reported once, by the lines below.
      orgs.catch(() => {});
      papers = await read;
      over("pubmed", `${nf(papers.length)} study papers${total > PAPERS_READ ? ` of ${nf(total)}` : ""}`);
      const got = await all;
      const readable = found.ids.filter((id) => got.has(id)).length;
      complete = total <= PAPERS_READ && readable >= total * 0.98;
      setAside = readable - papers.length;
      // The papers left out are no part of a complete total.
      if (complete) total -= setAside;
      indexed = { ...indexed, papers: pick(got, later.ids), total: later.total };
      await orgs;
    } catch (e) {
      over("pubmed", e instanceof Error ? e.message : String(e), "failed");
      throw new PublicationsError(e instanceof Error ? e.message : String(e));
    }
  const [a, b] = await Promise.all([asked.pmc, asked.epmc]);
  const pubmedUrl = pubmedSearchUrl(term);
  const from = (id: Database, x: More, url: string): DatabaseRead => ({ id, papers: more.filter((p) => databaseOf(p.id) === id).length, url, ...(x.total > MORE_READ ? { capped: x.total } : {}), ...(x.failed ? { failed: x.failed } : {}) });
  const databases: DatabaseRead[] = [{ id: "pubmed", papers: papers.length, url: pubmedUrl }, from("pmc", a, `https://pmc.ncbi.nlm.nih.gov/search/?term=${encodeURIComponent(pmc)}`), from("epmc", b, epmcSearchUrl(epmc))];
  const extra = more.map(({ doi: _doi, pmid: _pmid, ...p }): Paper => p);
  return { options, names, heading, papers: [...papers, ...extra], databases, setAside, total: total + extra.length, complete, indexed, rows, withoutOrg, orgsFailed, url: pubmedUrl, readAt: new Date().toISOString(), fixture: !!fx };
}

/** The credit lines for the page and the CSV. */
export function publicationSources(p: Publications): string[] {
  const read = p.readAt.replace("T", " ").slice(0, 16) + " UTC";
  const test = p.fixture ? " (test fixture, not live data)" : "";
  return [
    `PubMed (pubmed.ncbi.nlm.nih.gov), U.S. National Library of Medicine: titles, journals and trial numbers. Read: ${read}${test}. No endorsement by NLM implied; PubMed may have newer data than shown here.`,
    ...(p.databases.some((d) => d.id === "pmc" && !d.failed) ? [`PubMed Central (pmc.ncbi.nlm.nih.gov), U.S. National Library of Medicine: titles and journals of articles PubMed does not have, and links to free full articles. Read: ${read}${test}.`] : []),
    ...(p.databases.some((d) => d.id === "epmc" && !d.failed) ? [`Europe PMC (europepmc.org), EMBL-EBI: titles and servers of preprints, and articles PubMed does not have. Read: ${read}${test}.`] : []),
    `Data from OpenAlex (openalex.org), CC0: the organisations of the papers' authors, with ROR identifiers. Read: ${read}${test}.`,
  ];
}
