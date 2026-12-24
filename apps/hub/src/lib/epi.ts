import "server-only";
import { getDefaultAutoSelectFamilyAttemptTimeout, setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { readFile } from "node:fs/promises";
import { loadSiteEpidemiology, type EpiCondition } from "@demo-hub/content";
import { articlesToRead, parsePmcXml, PMC_BATCH, withArticles, type FullTextStudies, type PmcArticle } from "./pmc-model";
import { parsePubmedXml, PUBMED_MAX, pubmedSearchUrl, pubmedStudies, pubmedTerm, titleNames } from "./pubmed-model";
import { RETRY_SMALL_MS } from "./snapshot-io";
import {
  EPI_SOURCES,
  eurostatGeo,
  foldText,
  fromEurostat,
  fromGho,
  fromOrpha,
  ISO3,
  matchCondition,
  orphaCodeOf,
  type EpiFigure,
  type EpiQuery,
  type EpiSource,
  type GhoRow,
  type JsonStat,
  type OrphaRecord,
  type OrphaRow,
} from "./epi-model";

/**
 * Disease epidemiology: four open public APIs asked live (no key), for prevalence and incidence only (death
 * figures and OECD were removed in December 2026: they do not help size a study population).
 *  - Eurostat (ec.europa.eu, dissemination API, JSON-stat): self-reported chronic conditions from the European
 *    Health Interview Survey.
 *  - WHO Global Health Observatory (ghoapi.azureedge.net, OData): the indicators the mapping names.
 *  - Orphadata (api.orphadata.com, CC BY 4.0): Orphanet's prevalence and incidence of a rare disease.
 *  - PubMed (eutils.ncbi.nlm.nih.gov, E-utilities, no key needed: at most 3 requests a second): studies of a condition's
 *    prevalence or incidence, with the abstract's own sentences that state a figure. Where the abstract states none,
 *    the full article in PubMed Central (the same service) is read, when it is there.
 * Answers are kept in memory for a day; after a failure a source is not asked again for 30 minutes.
 * With CTGOV_FIXTURE set, the fixture's `epi` part (fictional figures) answers and nothing leaves the server.
 */

const UA = "site-intelligence-tool/1.0 (internal research tool)";
const KEEP_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 25_000;

// Node gives each of a host's addresses 250 ms to connect before trying the next, and fails with ETIMEDOUT when
// none made it: on the free instance's small CPU share, Eurostat and Orphadata failed so (December 2026). Two
// seconds per address is still well inside the request's own timeout.
if (getDefaultAutoSelectFamilyAttemptTimeout() < 2000) setDefaultAutoSelectFamilyAttemptTimeout(2000);

const epiFile = () => loadSiteEpidemiology(undefined, process.env.SITE_EPI_FILE || undefined);
export const epiConditions = (): EpiCondition[] => epiFile().conditions;

// ---------- fetching ----------

const cache = new Map<string, { at: number; data: unknown }>();
/** PubMed Central fails apart from PubMed, so the abstracts stay when the full articles cannot be read. */
type Asked = EpiSource | "pmc";
const failed = new Map<Asked, { at: number; message: string; wait: number }>();
/** After a server error a source is asked again sooner than after a timeout (which would slow every page). */
const RETRY_SERVER_ERROR_MS = 5 * 60 * 1000;
/** PubMed counts requests per internet address, which other users of the host share: a refusal passes quickly. */
const BUSY_WAITS_MS = [1200, 2500, 5000];
const RETRY_BUSY_MS = 60 * 1000;

class NotFound extends Error {}

async function getJson<T>(source: Asked, url: string, accept = "application/json", read: (res: Response) => Promise<unknown> = (res) => res.json()): Promise<T> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.data as T;
  const f = failed.get(source);
  if (f && Date.now() - f.at < f.wait) throw new Error(`${f.message} (not asked again until ${new Date(f.at + f.wait).toISOString().slice(11, 16)} UTC)`);
  try {
    const ask = () => fetch(url, { headers: { "user-agent": UA, accept }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    let res = await ask();
    // One more try after a short pause when the source has a passing server error.
    if (res.status >= 500) {
      await new Promise((r) => setTimeout(r, 2500));
      res = await ask();
    }
    const ncbi = source === "pubmed" || source === "pmc";
    if (ncbi)
      for (const wait of BUSY_WAITS_MS) {
        if (res.status !== 429) break;
        await new Promise((r) => setTimeout(r, wait + Math.random() * 500));
        res = await ask();
      }
    if (res.status === 404) throw new NotFound("not found");
    if (res.status === 429) throw new Error("the source's request limit is reached for now");
    if (!res.ok) {
      const h = ["retry-after", "server", "cf-ray", "x-server-node", "content-type"].map((k) => `${k}=${res.headers.get(k) ?? ""}`).join(" ");
      console.warn(`[epi] ${source} answered ${res.status} for ${new URL(url).pathname.slice(0, 120)} (${h}): ${(await res.text().catch(() => "")).slice(0, 160).replace(/\s+/g, " ")}`);
      throw new Error(`the source answered ${res.status}`);
    }
    const data = (await read(res)) as T;
    cache.set(url, { at: Date.now(), data });
    // Keep memory in check: old answers go first.
    if (cache.size > 400) for (const k of [...cache.keys()].slice(0, 100)) cache.delete(k);
    return data;
  } catch (e) {
    if (e instanceof NotFound) throw e;
    // Node's fetch says only "fetch failed"; the reason (DNS, connection, TLS) is in its cause.
    const cause = e instanceof Error && e.cause instanceof Error ? ((e.cause as { code?: string }).code ?? e.cause.message) : "";
    const message = e instanceof Error ? (e.name === "TimeoutError" ? "the source did not answer in time" : e.message + (cause ? ` (${cause})` : "")) : String(e);
    if (!/answered/.test(message)) console.warn(`[epi] ${source}: ${message}`);
    failed.set(source, { at: Date.now(), message, wait: (source === "pubmed" || source === "pmc") && /request limit/.test(message) ? RETRY_BUSY_MS : /answered 5\d\d/.test(message) ? RETRY_SERVER_ERROR_MS : RETRY_SMALL_MS });
    throw new Error(message);
  }
}

interface EpiFixture {
  read?: string;
  gho?: Record<string, GhoRow[]>;
  eurostat?: Record<string, JsonStat>;
  orpha?: { names?: Record<string, { ORPHAcode: number; "Preferred term": string }>; epi?: Record<string, OrphaRecord> };
  /** PubMed's XML answer and count per search (the first name, folded). */
  pubmed?: Record<string, { count: number; xml: string }>;
  /** PubMed Central's XML answer per search, the same key. */
  pmc?: Record<string, string>;
  /** Sources that fail, per condition (folded), so the tests can show a failure. */
  failFor?: Record<string, Asked[]>;
  fail?: Asked[];
}
async function fixture(): Promise<EpiFixture | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { epi?: EpiFixture };
  return data.epi ?? {};
}

// ---------- per source ----------

export interface EpiSourceResult {
  source: EpiSource;
  status: "ok" | "none" | "failed" | "skipped";
  /** Why nothing is shown (no statistic in the mapping, a failure). */
  message?: string;
  figs: EpiFigure[];
  /** The tables or indicators asked, with a link to each on the source's site. */
  datasets: { name: string; url: string }[];
  /** When the answer was read (the source's own update date where it gives one). */
  read: string;
  updated?: string;
}

const EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data";
const eurostatPage = (code: string) => `https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=en`;
export const EUROSTAT_TABLES = {
  ehis: { code: "hlth_ehis_cd1e", name: "Persons reporting a chronic disease (hlth_ehis_cd1e)", label: "People aged 15+ reporting the condition (%, self-reported)", unit: "%" },
} as const;

async function eurostat(c: EpiCondition | null, countries: string[], fx: EpiFixture | null): Promise<EpiSourceResult> {
  const read = new Date().toISOString();
  const asks: { t: (typeof EUROSTAT_TABLES)[keyof typeof EUROSTAT_TABLES]; params: string }[] = [];
  const geo = [...countries.map(eurostatGeo).filter((g): g is string => !!g), "EU27_2020"].map((g) => `geo=${g}`).join("&");
  if (c?.eurostat?.ehis) asks.push({ t: EUROSTAT_TABLES.ehis, params: `${geo}&hlth_pb=${c.eurostat.ehis}&sex=T&age=TOTAL&isced11=TOTAL&unit=PC` });
  const datasets = asks.map((a) => ({ name: a.t.name, url: eurostatPage(a.t.code) }));
  if (!asks.length) return { source: "eurostat", status: "none", message: "No question of Eurostat's health survey is mapped to this condition.", figs: [], datasets, read };
  try {
    const answers = await Promise.all(
      asks.map(async (a) => {
        if (fx) {
          if (fx.fail?.includes("eurostat")) throw new Error("the source answered 503");
          return fx.eurostat?.[a.t.code] ?? null;
        }
        return getJson<JsonStat>("eurostat", `${EUROSTAT}/${a.t.code}?${a.params}`).catch((e) => {
          if (e instanceof NotFound) return null;
          throw e;
        });
      }),
    );
    const figs = answers.flatMap((js, i) => (js ? fromEurostat(js, { series: asks[i].t.code, label: asks[i].t.label, unit: asks[i].t.unit }, countries) : []));
    const updated = answers.map((js) => js?.updated).filter((u): u is string => !!u).sort().at(-1);
    return { source: "eurostat", status: figs.length ? "ok" : "none", ...(figs.length ? {} : { message: "Eurostat has no figure for the chosen countries." }), figs, datasets, read: fx?.read ?? read, ...(updated ? { updated } : {}) };
  } catch (e) {
    return { source: "eurostat", status: "failed", message: e instanceof Error ? e.message : String(e), figs: [], datasets, read };
  }
}

const GHO = "https://ghoapi.azureedge.net/api";
export const WHO_PAGE = "https://www.who.int/data/gho";

async function who(c: EpiCondition | null, countries: string[], fx: EpiFixture | null): Promise<EpiSourceResult> {
  const read = new Date().toISOString();
  const inds = c?.who ?? [];
  const datasets = inds.map((i) => ({ name: `${i.name} (${i.code})`, url: WHO_PAGE }));
  if (!inds.length) return { source: "who", status: "none", message: "The WHO Global Health Observatory has no prevalence or incidence indicator for this condition in the mapping.", figs: [], datasets, read };
  const areas = [...countries.map((x) => ISO3[x]).filter(Boolean), "GLOBAL", "EUR"].map((a) => `'${a}'`).join(",");
  try {
    const answers = await Promise.all(
      inds.map(async (i) => {
        if (fx) {
          if (fx.fail?.includes("who")) throw new Error("the source answered 503");
          return fx.gho?.[i.code] ?? [];
        }
        const url = `${GHO}/${i.code}?$filter=${encodeURIComponent(`SpatialDim in (${areas})`)}&$select=SpatialDimType,SpatialDim,TimeDim,Dim1Type,Dim1,Dim2Type,Dim2,Dim3Type,Dim3,NumericValue,Low,High`;
        const d = await getJson<{ value?: GhoRow[] }>("who", url).catch((e) => {
          if (e instanceof NotFound) return { value: [] };
          throw e;
        });
        return d.value ?? [];
      }),
    );
    const figs = answers.flatMap((rows, k) => fromGho(inds[k], rows, countries));
    return { source: "who", status: figs.length ? "ok" : "none", ...(figs.length ? {} : { message: "WHO has no figure for the chosen countries." }), figs, datasets, read: fx?.read ?? read };
  } catch (e) {
    return { source: "who", status: "failed", message: e instanceof Error ? e.message : String(e), figs: [], datasets, read };
  }
}

const ORPHA = "https://api.orphadata.com";
export interface OrphaResult {
  status: "ok" | "none" | "failed" | "skipped";
  message?: string;
  /** The Orphanet disease the figures are for. */
  disease?: { code: number; term: string; url: string };
  /** Orphanet's closest term when the typed condition is not an Orphanet term: offered, never used. */
  closest?: { code: number; term: string };
  rows: OrphaRow[];
  elsewhere: number;
  /** The date Orphanet gives its record. */
  version?: string;
  read: string;
}

async function orpha(typed: string, c: EpiCondition | null, countries: string[], fx: EpiFixture | null): Promise<OrphaResult> {
  const read = new Date().toISOString();
  try {
    if (fx?.fail?.includes("orpha")) throw new Error("the source answered 503");
    let code: number | null = orphaCodeOf(typed) ?? c?.orpha[0] ?? null;
    let closest: OrphaResult["closest"];
    if (code === null) {
      // Orphanet's name search answers its closest term: used only when it is exactly what was typed.
      const hit = fx
        ? fx.orpha?.names?.[foldText(typed)] ?? null
        : await getJson<{ data?: { results?: { ORPHAcode: number; "Preferred term": string } } }>("orpha", `${ORPHA}/rd-cross-referencing/orphacodes/names/${encodeURIComponent(typed)}?lang=en`)
            .then((d) => d.data?.results ?? null)
            .catch((e) => {
              if (e instanceof NotFound) return null;
              throw e;
            });
      if (hit && foldText(hit["Preferred term"]) === foldText(typed)) code = hit.ORPHAcode;
      else if (hit) closest = { code: hit.ORPHAcode, term: hit["Preferred term"] };
    }
    if (code === null) return { status: "none", message: "Not a rare disease name in Orphanet.", ...(closest ? { closest } : {}), rows: [], elsewhere: 0, read };
    const rec = fx
      ? fx.orpha?.epi?.[String(code)] ?? null
      : await getJson<{ data?: { results?: OrphaRecord & { Date?: string } } }>("orpha", `${ORPHA}/rd-epidemiology/orphacodes/${code}?lang=en`)
          .then((d) => d.data?.results ?? null)
          .catch((e) => {
            if (e instanceof NotFound) return null;
            throw e;
          });
    if (!rec) return { status: "none", message: `Orphanet holds no epidemiological data for ORPHA:${code}.`, rows: [], elsewhere: 0, read };
    const { rows, elsewhere } = fromOrpha(rec, countries);
    const disease = { code: rec.ORPHAcode, term: rec["Preferred term"], url: rec.OrphanetURL || `https://www.orpha.net/en/disease/detail/${rec.ORPHAcode}` };
    const version = (rec as { Date?: string }).Date;
    return { status: rows.length ? "ok" : "none", ...(rows.length ? {} : { message: "Orphanet gives no figure for the chosen countries, Europe or worldwide." }), disease, rows, elsewhere, read: fx?.read ?? read, ...(version ? { version } : {}) };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e), rows: [], elsewhere: 0, read };
  }
}

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
export interface PubmedResult extends FullTextStudies {
  status: "ok" | "none" | "failed" | "skipped";
  message?: string;
  /** The names searched in titles. */
  names: string[];
  /** Studies PubMed found, and how many of them were read (its most relevant first). */
  total: number;
  readCount: number;
  /** Full articles read in PubMed Central, and why none could be when it failed. */
  articlesRead: number;
  articlesFailed?: string;
  /** The same search on PubMed's own site. */
  url: string;
  read: string;
}

// PubMed allows three requests a second without a key: ours leave one after the other, 400 ms apart.
let pubmedTurn: Promise<unknown> = Promise.resolve();
function inTurn<T>(ask: () => Promise<T>): Promise<T> {
  const mine = pubmedTurn.then(ask, ask);
  pubmedTurn = mine.then(
    () => new Promise((r) => setTimeout(r, 400)),
    () => new Promise((r) => setTimeout(r, 400)),
  );
  return mine;
}

/** The query every NCBI request starts with. Only the tool's generic name goes along: no email address or project name. */
function ncbiQuery(db: "pubmed" | "pmc"): string {
  // An NCBI key (optional, a server secret) gives the hub its own allowance instead of one shared per address.
  const key = process.env.NCBI_API_KEY ? `&api_key=${encodeURIComponent(process.env.NCBI_API_KEY)}` : "";
  return `db=${db}&tool=site-intelligence-tool${key}`;
}

/** Full articles from PubMed Central, a batch after the other (about 2.5 MB each): only their Results paragraphs and licence are kept. */
async function pmcArticles(ids: string[], names: string[], fx: EpiFixture | null): Promise<PmcArticle[]> {
  if (!ids.length) return [];
  if (fx) {
    if (fx.fail?.includes("pmc")) throw new Error("the source answered 503");
    return parsePmcXml(fx.pmc?.[foldText(names[0])] ?? "");
  }
  const out: PmcArticle[] = [];
  for (let i = 0; i < ids.length; i += PMC_BATCH)
    out.push(...(await inTurn(() => getJson<PmcArticle[]>("pmc", `${EUTILS}/efetch.fcgi?${ncbiQuery("pmc")}&retmode=xml&id=${ids.slice(i, i + PMC_BATCH).join(",")}`, "application/xml", async (res) => parsePmcXml(await res.text())))));
  return out;
}

const NO_STUDIES = { main: [], among: [], toOpen: [], noFigure: 0, elsewhere: 0, total: 0, readCount: 0, articlesRead: 0 };

async function pubmed(names: string[], countries: string[], fx: EpiFixture | null): Promise<PubmedResult> {
  const read = new Date().toISOString();
  const term = pubmedTerm(names, countries, new Date().getUTCFullYear());
  const base = { names, url: pubmedSearchUrl(term), read, ...NO_STUDIES };
  try {
    let total: number;
    let records: ReturnType<typeof parsePubmedXml>;
    if (fx) {
      if (fx.fail?.includes("pubmed")) throw new Error("the source answered 503");
      const f = fx.pubmed?.[foldText(names[0])];
      total = f?.count ?? 0;
      records = f ? parsePubmedXml(f.xml) : [];
    } else {
      const common = ncbiQuery("pubmed");
      const found = await inTurn(() => getJson<{ esearchresult?: { count?: string; idlist?: string[] } }>("pubmed", `${EUTILS}/esearch.fcgi?${common}&retmode=json&sort=relevance&retmax=${PUBMED_MAX}&term=${encodeURIComponent(term)}`));
      const ids = (found.esearchresult?.idlist ?? []).filter((x) => /^\d+$/.test(x));
      total = Number(found.esearchresult?.count ?? 0) || 0;
      // The answer is about 2 MB of XML: only the few fields read from it are kept in memory.
      records = ids.length ? await inTurn(() => getJson<typeof records>("pubmed", `${EUTILS}/efetch.fcgi?${common}&retmode=xml&id=${ids.join(",")}`, "application/xml", async (res) => parsePubmedXml(await res.text()))) : [];
    }
    const fromAbstracts = pubmedStudies(records, names, countries);
    let articles: PmcArticle[] = [];
    let articlesFailed: string | undefined;
    try {
      articles = await pmcArticles(articlesToRead(fromAbstracts), names, fx);
    } catch (e) {
      articlesFailed = e instanceof Error ? e.message : String(e);
    }
    const studies = withArticles(fromAbstracts, articles, new Map(records.map((r) => [r.pmid, r.abstract.map((p) => p.text).join(" ")])), names, countries);
    const any = studies.main.length + studies.among.length + studies.toOpen.length > 0;
    return {
      ...base,
      ...studies,
      status: any ? "ok" : "none",
      ...(any ? {} : { message: total ? `PubMed has ${total} ${total === 1 ? "study" : "studies"} on this from the last ten years, but none states a figure for the chosen countries.` : "PubMed has no study on this from the last ten years for the chosen countries." }),
      total,
      readCount: records.length,
      articlesRead: articles.length,
      articlesFailed,
      read: fx?.read ?? read,
    };
  } catch (e) {
    return { ...base, status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

// ---------- the search ----------

export interface EpiResult {
  q: EpiQuery;
  condition: EpiCondition | null;
  sources: Record<Exclude<EpiSource, "orpha" | "pubmed">, EpiSourceResult>;
  orpha: OrphaResult;
  pubmed: PubmedResult;
  fixture: boolean;
}

const skipped = (source: EpiSource): EpiSourceResult => ({ source, status: "skipped", figs: [], datasets: [], read: new Date().toISOString() });

export async function runEpiSearch(q: EpiQuery): Promise<EpiResult> {
  const fixed = await fixture();
  const fx = fixed ? { ...fixed, fail: fixed.failFor?.[foldText(q.condition)] ?? [] } : null;
  const condition = matchCondition(q.condition, epiConditions());
  const on = (s: EpiSource) => q.sources.includes(s);
  const orphaAsk = on("orpha") ? orpha(q.condition, condition, q.countries, fx) : Promise.resolve({ status: "skipped", rows: [], elsewhere: 0, read: new Date().toISOString() } as OrphaResult);
  // PubMed is searched by name; a typed ORPHAcode takes the disease name Orphanet gives.
  const pubmedAsk = async (): Promise<PubmedResult> => {
    const none = { names: [], url: "https://pubmed.ncbi.nlm.nih.gov/", read: new Date().toISOString(), ...NO_STUDIES };
    if (!on("pubmed")) return { ...none, status: "skipped" };
    const name = orphaCodeOf(q.condition) === null ? q.condition : (await orphaAsk).disease?.term;
    if (!name) return { ...none, status: "none", message: "PubMed is searched by the disease's name: type the name instead of the code." };
    return pubmed(titleNames(name, epiFile().title_names), q.countries, fx);
  };
  const [e, w, r, p] = await Promise.all([
    on("eurostat") ? eurostat(condition, q.countries, fx) : skipped("eurostat"),
    on("who") ? who(condition, q.countries, fx) : skipped("who"),
    orphaAsk,
    pubmedAsk(),
  ]);
  return { q, condition, sources: { eurostat: e, who: w }, orpha: r, pubmed: p, fixture: !!fx };
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The source lines for the page and the CSV: each source credited as its terms ask, with the date read. */
export function epiSourceLines(r: EpiResult): string[] {
  const lines: string[] = [];
  const e = r.sources.eurostat;
  if (e.status === "ok")
    lines.push(
      `Eurostat, ${e.datasets.map((d) => d.name).join("; ")} (ec.europa.eu/eurostat), read ${day(e.read)}${e.updated ? `, updated by Eurostat ${day(e.updated)}` : ""}. Reuse authorised with the source acknowledged; selected figures, regrouped (changes made); Eurostat is not responsible for this use.`,
    );
  const w = r.sources.who;
  if (w.status === "ok") lines.push(`World Health Organization, Global Health Observatory (who.int/data/gho): ${w.datasets.map((d) => d.name).join("; ")}; read ${day(w.read)}. Figures as published by WHO for the countries; selected figures (changes made); no endorsement by WHO implied.`);
  if (r.orpha.status === "ok" && r.orpha.disease)
    lines.push(`Orphadata (orphadata.com), Orphanet epidemiological data for ${r.orpha.disease.term} (ORPHA:${r.orpha.disease.code})${r.orpha.version ? `, record of ${r.orpha.version.slice(0, 10)}` : ""}; read ${day(r.orpha.read)}. CC BY 4.0, © INSERM; selected fields (changes made).`);
  if (r.pubmed.status === "ok")
    lines.push(
      `PubMed (pubmed.ncbi.nlm.nih.gov)${r.pubmed.articlesRead ? " and PubMed Central (pmc.ncbi.nlm.nih.gov)" : ""}, U.S. National Library of Medicine; searched ${day(r.pubmed.read)}. Short quotes from abstracts, whose copyright may belong to their publishers or authors${r.pubmed.articlesRead ? ", and from full articles under licences that allow commercial reuse (CC BY and similar, or public domain; the authors are named in each linked article)" : ""}; no endorsement by NLM implied. PubMed may have newer data than shown here.`,
    );
  return r.fixture ? lines.map((l) => `${l} (offline test data, fictional figures)`) : lines;
}

export const EPI_ORDER = EPI_SOURCES;
