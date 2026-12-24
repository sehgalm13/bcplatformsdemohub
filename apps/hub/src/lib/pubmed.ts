import "server-only";
import { epiFile, epiFixture, getJson, type EpiFixture } from "./epi-fetch";
import { day, orpha } from "./epi";
import { foldText, orphaCodeOf } from "./epi-model";
import { articlesToRead, parsePmcXml, PMC_BATCH, withArticles, type FullTextStudies, type PmcArticle } from "./pmc-model";
import { parsePubmedXml, PUBMED_MAX, pubmedSearchUrl, pubmedStudies, pubmedTerm, titleNames, type StudiesQuery } from "./pubmed-model";

/**
 * Site Intelligence, published studies mode: PubMed (eutils.ncbi.nlm.nih.gov, E-utilities, no key needed: at most
 * 3 requests a second) for studies of a condition's prevalence or incidence, with the abstract's own sentences that
 * state a figure. Where the abstract states none, the full article in PubMed Central (the same service) is read,
 * when it is there. With CTGOV_FIXTURE set, fictional records answer and nothing leaves the server.
 */

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
export interface PubmedResult extends FullTextStudies {
  status: "ok" | "none" | "failed";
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
  fixture: boolean;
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

async function search(names: string[], countries: string[], fx: EpiFixture | null): Promise<Omit<PubmedResult, "fixture">> {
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

/** The search: by name; a typed ORPHAcode takes the disease name Orphanet gives. */
export async function runStudiesSearch(q: StudiesQuery): Promise<PubmedResult> {
  const fx = await epiFixture(q.condition);
  let name = q.condition;
  if (orphaCodeOf(name) !== null) {
    const term = (await orpha(name, null, q.countries, fx)).disease?.term;
    if (!term) return { names: [], url: "https://pubmed.ncbi.nlm.nih.gov/", read: new Date().toISOString(), ...NO_STUDIES, fixture: !!fx, status: "none", message: "PubMed is searched by the disease's name: type the name instead of the code." };
    name = term;
  }
  return { ...(await search(titleNames(name, epiFile().title_names), q.countries, fx)), fixture: !!fx };
}

/** The credit line for the page and the CSV, with the date searched. */
export function studiesSourceLine(r: PubmedResult): string {
  const line = `PubMed (pubmed.ncbi.nlm.nih.gov)${r.articlesRead ? " and PubMed Central (pmc.ncbi.nlm.nih.gov)" : ""}, U.S. National Library of Medicine; searched ${day(r.read)}. Short quotes from abstracts, whose copyright may belong to their publishers or authors${r.articlesRead ? ", and from full articles under licences that allow commercial reuse (CC BY and similar, or public domain; the authors are named in each linked article)" : ""}; no endorsement by NLM implied. PubMed may have newer data than shown here.`;
  return r.fixture ? `${line} (offline test data, fictional figures)` : line;
}
