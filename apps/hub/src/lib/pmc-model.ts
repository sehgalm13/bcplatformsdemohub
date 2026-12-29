import { csvCell } from "./site-intel-model";
import { byRank, countryWords, foldText, has, plain, pubmedUrl, splitSentences, statesFigure, type PubmedStudies, type PubmedStudy } from "./pubmed-model";

/**
 * Site Intelligence, published studies mode, full articles (pure, unit-tested): for studies whose abstract
 * states no figure, the Results section of the article in PubMed Central, and the sentences there that state one,
 * quoted word for word. Only articles whose licence allows commercial reuse are quoted; the others are linked.
 * Authors, affiliations, contacts, acknowledgements and cited references are cut out before anything is read.
 */

/** The most full articles read per search, a few at a time (each is about 0.1 MB). */
export const PMC_MAX = 40;
export const PMC_BATCH = 20;

export interface PmcArticle {
  /** Digits only. */
  pmcid: string;
  /** "CC BY", "CC BY-NC", "Public domain" ... or "" when the article states none. */
  licence: string;
  /** The Results section's paragraphs; empty when the article has none or PMC may not give its text. */
  results: string[];
}

function licenceOf(front: string): string {
  const cc = /creativecommons\.org\/(licenses\/(by(?:-(?:nc|nd|sa))*)|publicdomain\/)/i.exec(front);
  if (cc) return cc[2] ? `CC ${cc[2].toUpperCase()}` : "Public domain";
  return "";
}
/** Licences that allow commercial reuse of the article (quotes are never altered, so "no derivatives" is fine). */
export const reusable = (licence: string): boolean => licence === "Public domain" || (/^CC BY/.test(licence) && !/NC/.test(licence));

/** The sections directly inside a piece of XML (nested ones stay within their parent). */
function sections(xml: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (const m of xml.matchAll(/<sec(?=[\s>])[^>]*>|<\/sec>/g)) {
    if (m[0] === "</sec>") {
      if (--depth === 0) out.push(xml.slice(from, m.index));
      if (depth < 0) depth = 0;
    } else if (!m[0].endsWith("/>") && depth++ === 0) from = m.index;
  }
  return out;
}

const isResults = (sec: string): boolean => {
  const title = plain(/^<sec[^>]*>\s*(?:<label>[\s\S]*?<\/label>\s*)?<title>([\s\S]*?)<\/title>/.exec(sec)?.[1] ?? "");
  return /^<sec[^>]*sec-type="[^"]*\bresults/i.test(sec) || /^(?:\d[\d.]*\s*)?(?:results?|findings)\b(?! in context)/i.test(title);
};

/** An article's body without tables, figures, formulas and citation marks: what is left are its headings and sentences. */
function sentencesOnly(raw: string): string {
  return (/<body[^>]*>([\s\S]*?)<\/body>/.exec(raw)?.[1] ?? "")
    .replace(/<(table-wrap|fig|fig-group|disp-formula|inline-formula|supplementary-material|fn|boxed-text)(?=[\s>])[^>]*>[\s\S]*?<\/\1>/g, " ")
    .replace(/<sup>(?:\s|,|–|-|<xref[^>]*ref-type="bibr"[\s\S]*?<\/xref>)*<\/sup>/g, "")
    .replace(/\s?[[(](?:\s|,|;|–|-|<xref[^>]*ref-type="bibr"[^>]*>[\s\S]*?<\/xref>)+[\])]/g, "")
    .replace(/\s*<xref[^>]*ref-type="bibr"[^>]*>[\s\S]*?<\/xref>/g, "");
}

/** PubMed Central's XML answer, only the fields above. */
export function parsePmcXml(xml: string): PmcArticle[] {
  return xml.split(/<article(?=[\s>])/).slice(1).flatMap((raw) => {
    const front = /<front>[\s\S]*?<\/front>/.exec(raw)?.[0] ?? "";
    const pmcid = /<article-id pub-id-type="pmc(?:aid|id)?">(?:PMC)?(\d+)</.exec(front)?.[1];
    if (!pmcid) return [];
    const body = sentencesOnly(raw);
    const results = sections(body).filter(isResults).flatMap((s) => [...s.matchAll(/<p(?=[\s>])[^>]*>([\s\S]*?)<\/p>/g)].map((m) => plain(m[1])).filter(Boolean));
    return [{ pmcid, licence: licenceOf(/<permissions>[\s\S]*?<\/permissions>/.exec(front)?.[0] ?? ""), results }];
  });
}

/** A full article as text, for the disease overview: the first paragraphs of every section, so no section is lost to the limit. "" without a licence that allows reuse. */
export function pmcText(xml: string, max: number): { pmcid: string; licence: string; text: string }[] {
  return xml.split(/<article(?=[\s>])/).slice(1).flatMap((raw) => {
    const front = /<front>[\s\S]*?<\/front>/.exec(raw)?.[0] ?? "";
    const pmcid = /<article-id pub-id-type="pmc(?:aid|id)?">(?:PMC)?(\d+)</.exec(front)?.[1];
    if (!pmcid) return [];
    const licence = licenceOf(/<permissions>[\s\S]*?<\/permissions>/.exec(front)?.[0] ?? "");
    const parts = sections(sentencesOnly(raw)).map((sec) => [...sec.matchAll(/<(p|title)(?=[\s>])[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => plain(m[2])).filter(Boolean)).filter((l) => l.length > 1);
    const each = Math.floor(max / Math.max(1, parts.length));
    const text = parts.map((l) => l.reduce((t, p) => (t.length + p.length > each && t ? t : `${t}${t ? "\n" : ""}${p}`), "")).join("\n\n");
    return [{ pmcid, licence, text: reusable(licence) ? text.slice(0, max * 2) : "" }];
  });
}

const PER_PEOPLE = /(?:per|\/)\s?(?:1|10|100)?[\s,.]?(?:000|million|thousand|hundred thousand)\b/i;
/** Models, effects and changes, which full articles report next to prevalence and incidence. */
const NOT_A_LEVEL = /\b(?:risk|odds|hazard|adjusted|regression|model|accounting|attribut\w+|driven|contribut\w+|underestimat\w+|overestimat\w+|associat\w+|correlat\w+|quartiles?|tertiles?|quintiles?|increas\w+|decreas\w+|declin\w+|reduc\w+|chang\w+|rose|fell|growth)\b/i;

/** Whether a sentence of a full article states a level of prevalence or incidence: stricter than for an abstract, whose few sentences are its main results. */
export function statesLevel(sentence: string): boolean {
  // "(Table 2)", "Figure 4" and signed changes ("−76%") are not levels.
  const s = sentence.replace(/\b(?:supplementary |supplemental |online |appendix |e)*(?:tables?|fig(?:ure)?s?\.?|appendix)\s?[A-Z]?\d+[A-Za-z]?/gi, " ").replace(/(?:^|[\s(])[−–+-]\s?\d[\d.,·]*\s?%/g, " ");
  if (!statesFigure(s)) return false;
  if (PER_PEOPLE.test(s)) return !/\b(?:ratio|slope|hazard|odds)s?\b/i.test(s);
  return !NOT_A_LEVEL.test(s) && /\b(?:prevalen|inciden)[^;%]{0,120}?\d[\d.,·]*\s?%/i.test(s);
}

/** Short forms the article introduces for the condition: "rheumatoid arthritis (RA)". */
function shortForms(text: string, names: string[]): string[] {
  const found = names.flatMap((n) => [...text.matchAll(new RegExp(`${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s?\\(([A-Z][A-Za-z0-9-]{1,7})\\)`, "gi"))].map((m) => m[1]));
  // Its first letter is the name's: "second primary lung cancer (SPLC)" does not shorten "lung cancer".
  return [...new Set(found)].filter((x) => /^[A-Z].*[A-Z0-9]/.test(x) && names.some((n) => foldText(n)[0] === x[0].toLowerCase()));
}

/** Sentences of the Results that state how common the condition is, word for word: they name it, and those naming a chosen country come first. */
export function resultSentences(results: string[], abstract: string, names: string[], countries: string[], max = 2): string[] {
  const conditions = names.map(foldText);
  const short = shortForms(`${abstract} ${results.join(" ")}`, names);
  return results
    .flatMap(splitSentences)
    .map((s, i) => ({ s, i, here: countries.some((c) => has(s, countryWords(c))) }))
    .filter((x) => x.s.length <= 360 && (conditions.some((n) => ` ${foldText(x.s)} `.includes(` ${n} `)) || has(x.s, short)) && statesLevel(x.s))
    .sort((a, b) => Number(b.here) - Number(a.here) || a.i - b.i)
    .slice(0, max)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
}

export interface FullTextStudies extends Omit<PubmedStudies, "noFigure"> {
  /** Studies left out: no figure in the abstract or, where it could be read, in the full article. */
  noFigure: number;
  /** Studies about the condition with a free full article whose licence does not allow commercial reuse: linked, not quoted. */
  toOpen: PubmedStudy[];
}

/** The full articles worth reading: studies whose abstract states no figure, those about the condition first. */
export const articlesToRead = (s: PubmedStudies): string[] => s.noFigure.map((x) => x.pmcid).filter(Boolean).slice(0, PMC_MAX);

/** Adds the figures found in full articles to those from the abstracts. */
export function withArticles(s: PubmedStudies, articles: PmcArticle[], abstracts: Map<string, string>, names: string[], countries: string[]): FullTextStudies {
  const by = new Map(articles.map((a) => [a.pmcid, a]));
  const found: PubmedStudy[] = [];
  const toOpen: PubmedStudy[] = [];
  let noFigure = 0;
  for (const x of s.noFigure) {
    const a = x.pmcid ? by.get(x.pmcid) : undefined;
    const quotes = a && reusable(a.licence) ? resultSentences(a.results, abstracts.get(x.pmid) ?? "", names, countries) : [];
    if (quotes.length) found.push({ ...x, quotes, fullLicence: a!.licence });
    else if (a && x.about && !reusable(a.licence)) toOpen.push(x);
    else noFigure++;
  }
  return { main: byRank([...s.main, ...found.filter((x) => x.about)]), among: byRank([...s.among, ...found.filter((x) => !x.about)]), noFigure, elsewhere: s.elsewhere, toOpen };
}
export const pmcUrl = (pmcid: string) => `https://pmc.ncbi.nlm.nih.gov/articles/PMC${pmcid}/`;

/** The studies found as CSV: both lists, then the free articles that are linked only. */
export function publishedStudiesCsv(meta: { query: string; sourceLine: string }, studies: Pick<FullTextStudies, "main" | "among" | "toOpen">): string {
  const lines: string[][] = [
    ["Real published studies (no patient data), not the BC Platforms partner network. Internal use only; never on slides, decks, account pages or the home page."],
    [`Source: ${meta.sourceLine}`],
    [`Search: ${meta.query}`],
    ["Quoted word for word by fixed rules (no AI). Studies differ in population, years, case definition and design: open the study before using a figure, and do not add up or average figures."],
    [],
  ];
  lines.push(["PubMed", "About", "Countries named", "Study", "Journal", "Year", "Systematic review or meta-analysis", "What the study says (quoted)", "Quoted from", "PMID", "DOI", "Link", "Free full article"]);
  for (const [about, l] of [["The condition itself", studies.main], ["People with the condition", studies.among]] as const)
    for (const s of l) lines.push(["PubMed", about, s.areas.join("; "), s.title, s.journal, s.year, s.review ? "Yes" : "No", s.quotes.join(" […] "), s.fullLicence ? `Full article (${s.fullLicence})` : "Abstract", s.pmid, s.doi, pubmedUrl(s.pmid), s.pmcid ? pmcUrl(s.pmcid) : ""]);
  for (const s of studies.toOpen) lines.push(["PubMed", "The condition itself", s.areas.join("; "), s.title, s.journal, s.year, s.review ? "Yes" : "No", "", "Not quoted: no figure in the abstract, and the article carries no licence that allows commercial reuse", s.pmid, s.doi, pubmedUrl(s.pmid), s.pmcid ? pmcUrl(s.pmcid) : ""]);
  return lines.map((row) => (row.length === 1 ? row[0] : row.map(csvCell).join(","))).join("\n") + "\n";
}
