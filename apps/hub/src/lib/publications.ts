import "server-only";
import { readFile } from "node:fs/promises";
import { epiFile, getJson } from "./epi-fetch";
import { confirmRorMatch } from "./hospital-match-model";
import { EUTILS, inTurn, ncbiQuery } from "./ncbi";
import { openalexGet } from "./openalex";
import { addressNames, addressParts, countryName, inCityOf, INDEXED_READ, isUnitOnly, kindOf, meshFor, nameOptions, orgRows, PAPERS_READ, parsePapers, publicationsTerm, type MeshRecord, type NameOption, type Org, type OrgRow, type Paper, type PaperGroup, type PaperOrgs } from "./publications-model";
import { pubmedSearchUrl, titleNames } from "./pubmed-model";
import { countryCode, type SiteQuery } from "./site-intel-model";
import { shared } from "./shared";
import { pause } from "./snapshot-io";

/**
 * The publications of a registry search: papers in PubMed that name the condition, in two lists (with a registered trial;
 * real-world studies without a trial number), and the organisations their authors work at (OpenAlex, by PubMed number). Read only when the Publications view is opened. With CTGOV_FIXTURE set,
 * the fixture's `publications` part answers and nothing leaves the server.
 */

const FETCH_BATCH = 100;
const WORKS_BATCH = 50;
const KEEP_MS = 12 * 60 * 60 * 1000;
/** Searches kept in memory (titles and organisation rows only, about 0.3 MB each at most). */
const KEEP_MAX = 12;

export interface Publications {
  options: NameOption[];
  /** The names searched. */
  names: string[];
  /** The heading PubMed's dictionary has for the condition, when it knows it. */
  heading?: string;
  /** The two lists; no paper is in both. */
  lists: Record<PaperGroup, { papers: Paper[]; total: number; url: string }>;
  /** Both lists together. */
  papers: Paper[];
  /** Every paper of both lists was read: only then are organisations ranked and counted. */
  complete: boolean;
  /** Study papers in neither list: counted by PubMed, not read. */
  rest: { total: number; url: string };
  /** Papers filed under the heading that do not name the condition: listed apart, never counted. */
  indexed: { papers: Paper[]; total: number; url: string };
  rows: OrgRow[];
  /** Papers for which OpenAlex gave no organisation at all. */
  withoutOrg: number;
  /** Why the organisations are missing, when OpenAlex failed; the papers stay. */
  orgsFailed?: string;
  readAt: string;
  fixture: boolean;
}
export class PublicationsError extends Error {}

interface Work {
  ids?: { pmid?: string };
  authorships?: { institutions?: { id: string; country_code?: string | null; type?: string | null }[]; affiliations?: { raw_affiliation_string?: string; institution_ids?: string[] }[] }[];
}
interface OaOrg {
  id: string;
  ror?: string | null;
  display_name: string;
  display_name_alternatives?: string[] | null;
  display_name_acronyms?: string[] | null;
  geo?: { city?: string | null } | null;
  country_code?: string | null;
  type?: string | null;
  associated_institutions?: { display_name: string; relationship: string; ror?: string | null }[] | null;
}
interface Fixture {
  mesh?: MeshRecord[];
  /** PubMed's XML per search (the condition, folded to lower case), and its counts. */
  searches?: Record<string, { rest: number; realworldTotal?: number; xml: string; indexedTotal?: number; indexedXml?: string }>;
  works?: Work[];
  orgs?: OaOrg[];
  failOrgs?: string[];
}
async function fixture(): Promise<Fixture | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  return (JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { publications?: Fixture }).publications ?? {};
}

// ---------- PubMed ----------

const numbers = (l: string[] | undefined) => (l ?? []).filter((x) => /^\d+$/.test(x));
async function search(term: string, max: number): Promise<{ total: number; ids: string[] }> {
  const j = await inTurn(() => getJson<{ esearchresult?: { count?: string; idlist?: string[] } }>("pubmed", `${EUTILS}/esearch.fcgi?${ncbiQuery("pubmed")}&retmode=json&sort=relevance&retmax=${max}&term=${encodeURIComponent(term)}`));
  return { total: Number(j.esearchresult?.count ?? 0) || 0, ids: numbers(j.esearchresult?.idlist) };
}
/** Titles of papers by number, a batch after the other (about 2 MB of XML each, dropped at once). */
export async function papersById(ids: string[]): Promise<Paper[]> {
  const fx = await fixture();
  if (fx) {
    const all = Object.values(fx.searches ?? {}).flatMap((s) => parsePapers(s.xml + (s.indexedXml ?? "")));
    return ids.flatMap((id) => all.find((p) => p.pmid === id) ?? []);
  }
  const out: Paper[] = [];
  for (let i = 0; i < ids.length; i += FETCH_BATCH)
    // `view=papers` is ignored by PubMed: it keeps these answers apart from the published studies mode's in the cache.
    out.push(...(await inTurn(() => getJson<Paper[]>("pubmed", `${EUTILS}/efetch.fcgi?${ncbiQuery("pubmed")}&retmode=xml&view=papers&id=${ids.slice(i, i + FETCH_BATCH).join(",")}`, "application/xml", async (res) => parsePapers(await res.text())))));
  const order = new Map(ids.map((id, k) => [id, k]));
  return out.sort((a, b) => (order.get(a.pmid) ?? 0) - (order.get(b.pmid) ?? 0));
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

// ---------- OpenAlex ----------

const orgCache = shared("publications.orgCache", () => new Map<string, { at: number; org: Org }>());
const short = (id: string) => id.replace("https://openalex.org/", "");
const toOrg = (o: OaOrg): Org => ({
  id: short(o.id),
  ror: o.ror ?? "",
  name: o.display_name,
  names: o.display_name_alternatives ?? [],
  acronyms: o.display_name_acronyms ?? [],
  city: o.geo?.city ?? "",
  cc: (o.country_code ?? "").toUpperCase(),
  kind: kindOf(o.type, [o.display_name, ...(o.display_name_alternatives ?? [])]),
  ...(() => {
    const parents = (o.associated_institutions ?? []).filter((x) => x.relationship === "parent");
    return parents.length ? { parent: parents.map((p) => p.display_name).join("; "), parentRors: parents.flatMap((p) => p.ror ?? []) } : {};
  })(),
});

async function inBatches<T, R>(list: T[], size: number, at: number, ask: (batch: T[]) => Promise<R[]>): Promise<R[]> {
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

/** The organisations of each paper in the chosen countries, with the addresses tied to each. Author names are dropped as the answer is read. */
function toPaperOrgs(works: Work[], codes: Set<string>): { papers: PaperOrgs[]; withOrg: Set<string>; ids: Set<string> } {
  const papers: PaperOrgs[] = [];
  const withOrg = new Set<string>();
  const ids = new Set<string>();
  for (const w of works) {
    const pmid = /(\d+)$/.exec(w.ids?.pmid ?? "")?.[1];
    if (!pmid) continue;
    const orgs = new Map<string, Set<string>>();
    for (const a of w.authorships ?? []) {
      for (const i of a.institutions ?? []) {
        withOrg.add(pmid);
        if (codes.size && !codes.has((i.country_code ?? "").toUpperCase())) continue;
        if (!orgs.has(i.id)) orgs.set(i.id, new Set());
      }
      for (const f of a.affiliations ?? []) for (const id of f.institution_ids ?? []) if (f.raw_affiliation_string) orgs.get(id)?.add(f.raw_affiliation_string);
    }
    for (const id of orgs.keys()) ids.add(id);
    papers.push({ pmid, orgs: [...orgs].map(([id, x]) => ({ id: short(id), addresses: [...x] })) });
  }
  return { papers, withOrg, ids };
}

/** The authors' organisations per batch: OpenAlex's answers (about 20 KB a paper) are cut to them at once. */
async function organisations(pmids: string[], countries: string[], complete: boolean, fx: Fixture | null): Promise<{ rows: OrgRow[]; withoutOrg: number }> {
  const codes = new Set(countries.map(countryCode));
  const parts = fx
    ? [toPaperOrgs((fx.works ?? []).filter((w) => pmids.some((p) => w.ids?.pmid?.endsWith(`/${p}`))), codes)]
    : await inBatches(pmids, WORKS_BATCH, 3, async (b) => [toPaperOrgs((await openalexGet<{ results: Work[] }>(`/works?per_page=${WORKS_BATCH}&select=ids,authorships&filter=pmid:${b.join("|")}`)).results, codes)]);
  const papers = parts.flatMap((x) => x.papers);
  const withOrg = new Set(parts.flatMap((x) => [...x.withOrg]));
  const ids = new Set(parts.flatMap((x) => [...x.ids]));
  const known = new Map<string, Org>();
  const ask: string[] = [];
  for (const id of ids) {
    const hit = orgCache.get(short(id));
    if (hit && Date.now() - hit.at < 14 * KEEP_MS) known.set(short(id), hit.org);
    else ask.push(short(id));
  }
  const got = fx
    ? (fx.orgs ?? [])
    : await inBatches(
        ask,
        100,
        3,
        async (b) =>
          (await openalexGet<{ results: OaOrg[] }>(`/institutions?per_page=100&select=id,ror,display_name,display_name_alternatives,display_name_acronyms,geo,country_code,type,associated_institutions&filter=id:${b.join("|")}`)).results,
      );
  for (const o of got) {
    const org = toOrg(o);
    known.set(org.id, org);
    if (!fx) orgCache.set(org.id, { at: Date.now(), org });
  }
  if (orgCache.size > 4000) for (const k of [...orgCache.keys()].slice(0, 1000)) orgCache.delete(k);
  // A hospital's name can be written another way round ("The Second Hospital of Lanzhou University"): one part of the
  // address then has to name it by the rules that check ROR's proposals for trial sites.
  const named = (address: string, org: Org) =>
    addressNames(address, org) ||
    (org.kind === "hospital" &&
      inCityOf(address, org.city) &&
      addressParts(address).some((name) => !isUnitOnly(name) && confirmRorMatch({ name, city: org.city, country: countryName(org.cc) }, { id: org.ror, name: org.name, city: org.city, score: 1, names: [org.name, ...org.names] })));
  // Every address is checked here in short turns, so the server keeps answering; the rows then only look the answers up.
  const yes = new Set<string>();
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
  return { rows, withoutOrg: pmids.filter((p) => !withOrg.has(p)).length };
}

// ---------- the whole ----------

const kept = shared("publications.kept", () => new Map<string, { at: number; value: Promise<Publications> }>());

/** The publications for a registry search and the names ticked (none: the default ones). Asked again within 12 hours, the same answer. */
export function runPublications(q: SiteQuery, ticked: string[] | null): Promise<Publications> {
  const key = JSON.stringify([q.condition.toLowerCase(), q.terms, [...q.countries].sort(), ticked && [...ticked].sort()]);
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS)
    // The page and its lists are bundled apart: a failure passed from one to the other gets this bundle's error class.
    return hit.value.catch((e: unknown) => {
      throw e instanceof PublicationsError ? e : new PublicationsError(e instanceof Error ? e.message : String(e));
    });
  const value = read(q, ticked);
  if (!process.env.CTGOV_FIXTURE) {
    kept.set(key, { at: Date.now(), value });
    // An answer without its organisations, or none at all, is not kept.
    value.then(
      (v) => v.orgsFailed && kept.delete(key),
      () => kept.delete(key),
    );
    while (kept.size > KEEP_MAX) kept.delete(kept.keys().next().value!);
  }
  return value;
}

async function read(q: SiteQuery, ticked: string[] | null): Promise<Publications> {
  const fx = await fixture();
  const group = titleNames(q.condition, epiFile().title_names);
  const mesh = await dictionary([...new Set([q.condition, ...group])], fx);
  const options = nameOptions(q.condition, group, mesh);
  const names = ticked ?? options.filter((o) => o.byDefault).map((o) => o.name);
  // A ticked name that is not on offer (an edited address) is searched and shown like the others.
  for (const n of names) if (!options.some((o) => o.name.toLowerCase() === n.toLowerCase())) options.push({ name: n, byDefault: false, origin: "typed" });
  const base = { names, countries: q.countries, terms: q.terms, thisYear: new Date().getUTCFullYear() };
  const heading = mesh?.terms[0];
  const indexedTerm = heading ? publicationsTerm(base, "either", heading) : "";

  const lists: Publications["lists"] = {
    trial: { papers: [], total: 0, url: pubmedSearchUrl(publicationsTerm(base, "trial")) },
    realworld: { papers: [], total: 0, url: pubmedSearchUrl(publicationsTerm(base, "realworld")) },
  };
  const rest = { total: 0, url: pubmedSearchUrl(publicationsTerm(base, "rest")) };
  let indexed: Publications["indexed"] = { papers: [], total: 0, url: indexedTerm ? pubmedSearchUrl(indexedTerm) : "" };
  if (fx) {
    const f = fx.searches?.[q.condition.toLowerCase()];
    const found = parsePapers(f?.xml ?? "");
    // The numbers are sorted out below, as for PubMed's own answers.
    lists.realworld = { ...lists.realworld, papers: found, total: f?.realworldTotal ?? found.length };
    rest.total = f?.rest ?? 0;
    indexed = { ...indexed, papers: parsePapers(f?.indexedXml ?? ""), total: f?.indexedTotal ?? 0 };
  } else {
    try {
      const trial = await search(publicationsTerm(base, "trial"), PAPERS_READ);
      const realworld = await search(publicationsTerm(base, "realworld"), PAPERS_READ);
      rest.total = (await search(publicationsTerm(base, "rest"), 0)).total;
      const more = indexedTerm ? await search(indexedTerm, INDEXED_READ) : { total: 0, ids: [] };
      // One fetch for all, so the papers listed apart cost no request of their own.
      const all = new Map((await papersById([...new Set([...trial.ids, ...realworld.ids, ...more.ids])])).map((p) => [p.pmid, p]));
      const pick = (ids: string[]) => ids.flatMap((id) => all.get(id) ?? []);
      lists.trial = { ...lists.trial, papers: pick(trial.ids), total: trial.total };
      lists.realworld = { ...lists.realworld, papers: pick(realworld.ids), total: realworld.total };
      indexed = { ...indexed, papers: pick(more.ids), total: more.total };
    } catch (e) {
      throw new PublicationsError(e instanceof Error ? e.message : String(e));
    }
  }
  // PubMed's search can miss a number its record gives: the record decides, so no paper with one is called unregistered.
  const numbered = lists.realworld.papers.filter((p) => p.trials.length);
  if (numbered.length) {
    lists.trial = { ...lists.trial, papers: [...lists.trial.papers, ...numbered], total: lists.trial.total + numbered.length };
    lists.realworld = { ...lists.realworld, papers: lists.realworld.papers.filter((p) => !p.trials.length), total: lists.realworld.total - numbered.length };
  }
  const papers = [...lists.trial.papers, ...lists.realworld.papers];
  const complete = lists.trial.total <= PAPERS_READ && lists.realworld.total <= PAPERS_READ;
  let rows: OrgRow[] = [];
  let withoutOrg = 0;
  let orgsFailed: string | undefined;
  try {
    if (fx?.failOrgs?.includes(q.condition.toLowerCase())) throw new Error("OpenAlex answered 503.");
    if (papers.length) ({ rows, withoutOrg } = await organisations(papers.map((p) => p.pmid), q.countries, complete, fx));
  } catch (e) {
    orgsFailed = e instanceof Error ? e.message : String(e);
  }
  return { options, names, heading, lists, papers, complete, rest, indexed, rows, withoutOrg, orgsFailed, readAt: new Date().toISOString(), fixture: !!fx };
}

/** The credit lines for the page and the CSV. */
export function publicationSources(p: Publications): string[] {
  const read = p.readAt.replace("T", " ").slice(0, 16) + " UTC";
  const test = p.fixture ? " (test fixture, not live data)" : "";
  return [
    `PubMed (pubmed.ncbi.nlm.nih.gov), U.S. National Library of Medicine: titles, journals and trial numbers. Read: ${read}${test}. No endorsement by NLM implied; PubMed may have newer data than shown here.`,
    `Data from OpenAlex (openalex.org), CC0: the organisations of the papers' authors, with ROR identifiers. Read: ${read}${test}.`,
  ];
}
