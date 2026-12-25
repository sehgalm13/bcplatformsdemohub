import { naming, spellings } from "./disease-names";
import { foldText, plain } from "./pubmed-model";
import { peopleIn } from "./participants-model";
import { addressWords, any, paperTypes, phrase, PUBLICATION_YEARS, STUDY_WORDS, termsClause, trialIdsIn, wordsClause, type Paper, type PaperKind, type PublicationQuery } from "./publications-model";
import { ALL_COUNTRIES } from "./site-intel-model";

/**
 * What PubMed Central and Europe PMC add to PubMed's papers (pure, unit-tested): conference abstracts and articles of
 * journals PubMed does not list, and preprints. A record with a PubMed number is always left to PubMed's own search, so
 * no paper counts twice and PubMed's filing decides what it is. The same names, years, countries, "Other terms" and
 * study words are asked for as in PubMed. People are never read: authors and addresses are cut out first.
 */

/** The most records read from each of the two, the most relevant first. */
export const MORE_READ = 300;

/** A record of one of the two, with what is needed to tell whether PubMed has the same work. */
export interface MorePaper extends Paper {
  doi?: string;
  /** Its PubMed number, or that of the article a preprint became: PubMed has it. */
  pmid?: string;
}

const somewhere = (q: PublicationQuery) => (q.countries.length > 0 && q.countries.length < ALL_COUNTRIES.length ? q.countries.flatMap(addressWords) : []);

/** PubMed Central's search: only what has no PubMed record. */
export function pmcTerm(q: PublicationQuery): string {
  const places = somewhere(q);
  return [any(q.names.flatMap(spellings), "tiab"), termsClause(q.terms), `${q.thisYear - PUBLICATION_YEARS}:3000[pubdate]`, places.length ? any(places, "ad") : "", `(${wordsClause})`].filter(Boolean).join(" AND ") + ' NOT "pmc pubmed"[Filter]';
}

/** Europe PMC's search: preprints, and the articles in PubMed Central that have no PubMed record. */
export function epmcQuery(q: PublicationQuery): string {
  const said = (words: string[]) => `(${words.map((w) => (w.endsWith("*") ? `TITLE_ABS:${w}` : `TITLE_ABS:"${phrase(w)}"`)).join(" OR ")})`;
  const places = somewhere(q);
  return [
    said(q.names.flatMap(spellings)),
    termsClause(q.terms).replace(/"([^"]+)"\[tiab\]/g, 'TITLE_ABS:"$1"'),
    `FIRST_PDATE:[${q.thisYear - PUBLICATION_YEARS}-01-01 TO ${q.thisYear}-12-31]`,
    places.length ? `(${places.map((w) => `AFF:"${phrase(w)}"`).join(" OR ")})` : "",
    said(STUDY_WORDS),
    "(SRC:PPR OR SRC:PMC)",
  ]
    .filter(Boolean)
    .join(" AND ");
}
export const epmcSearchUrl = (query: string) => `https://europepmc.org/search?query=${encodeURIComponent(query)}`;

/** Kinds of article that report no study of their own: PubMed's search leaves the same out. */
const NO_STUDY = /review|case[- ]?(?:report|study)|editorial|letter|reply|correct|errat|corrigend|retract|withdraw|concern|news|comment|discussion|journal club|obituar|introduct|announcement|guideline|consensus|book|meta-analysis/i;
const NO_STUDY_TITLE = /\b(?:meta-analys[ie]s|(?:systematic|scoping|literature|narrative) review|case report|retract(?:ed|ion)|withdrawn|erratum|corrigendum)\b/i;
/** A whole meeting filed as one abstract ("21st Meeting of the ... Society"): no paper of its own. */
const MEETING = /\b(?:meeting|congress|conference|symposium|proceedings|abstracts|poster presentations|oral presentations)\b/i;
/** One patient's story, which PubMed files as a case report; case series and case-control studies are studies. */
const ONE_PATIENT_TITLE = /\b(?:an?|the|rare|unusual|interesting|challenging|complex) case\b(?! series|[- ]control| definition| management| mix)|\bcases? of an?\b|\bin an? (?:[\w-]+ ){0,3}(?:patient|man|woman|lady|gentleman|boy|girl|child|infant|refugee)\b|\bpatient with\b|\b(?:rare|atypical|unusual|unique) (?:[\w-]+ )?(?:complication|presentation|manifestation|overlap|cause)\b/i;
const ONE_PATIENT = /\bcase report\b|\bwe (?:report|present|describe) (?:an?|the|one) (?:[\w-]+ )?(?:case|patient)\b|\b\d{1,2}[- ]years?[- ]old (?:[\w-]+ ){0,2}(?:man|woman|male|female|lady|gentleman|patient|boy|girl|child)\b/i;
const LABORATORY_TITLE = /\b(?:in vitro|in vivo|mice|mouse|murine|rats|zebrafish|cell lines?|xenografts?)\b/i;
const ANIMALS = /\b(?:mice|mouse|murine|rats?|zebrafish|rabbits?|canine|porcine|xenografts?)\b/i;
const PEOPLE = /\b(?:patients?|participants?|women|men|children|infants?|newborns?|adults?|individuals?|persons?|people|cases|survivors|residents)\b/i;

interface Fields {
  title: string;
  abstract: string;
  /** What the database calls it, and the section of the journal it stands in. */
  filed: string[];
}
/** Whether it reports a study of people, as PubMed's search asks: no review, letter, case report or correction, not one patient only, no animals only. */
export const reportsStudy = ({ title, abstract, filed }: Fields): boolean => !filed.some((x) => NO_STUDY.test(x)) && !NO_STUDY_TITLE.test(title) && !ONE_PATIENT_TITLE.test(title) && !ONE_PATIENT.test(abstract) && !LABORATORY_TITLE.test(title) && !(ANIMALS.test(`${title} ${abstract}`) && !PEOPLE.test(`${title} ${abstract}`));

/** A session number no article carries ("4CPS-184 Comparison of ..."): some journals file their congress abstracts as articles. */
const SESSION = /^\s*\d[A-Z]{2,5}-\d{2,4}\s/;

const toPaper = (id: string, f: Fields, names: string[], rest: Pick<Paper, "journal" | "year"> & { doi?: string; pmid?: string; kind?: PaperKind }): MorePaper[] => {
  const kind = rest.kind ?? (SESSION.test(f.title) ? ("abstract" as const) : undefined);
  if (!f.title || !f.abstract || !reportsStudy(f) || (kind === "abstract" && MEETING.test(f.title))) return [];
  // Nobody files these records by subject, and many mention a disease in passing: the title has to name it.
  if (naming(names, f.title) !== "named") return [];
  const people = peopleIn(f.title, [f.abstract]);
  return [
    {
      id,
      title: f.title.replace(/\.$/, ""),
      journal: rest.journal,
      year: rest.year,
      trials: trialIdsIn(`${f.title} ${f.abstract}`),
      types: paperTypes([], [], f.title, f.abstract),
      ...(people ? { people } : {}),
      ...(kind ? { kind } : {}),
      ...(rest.doi ? { doi: rest.doi.toLowerCase() } : {}),
      ...(rest.pmid ? { pmid: rest.pmid } : {}),
    },
  ];
};

/** PubMed Central's XML answer: only the head of each article (title, abstract, journal, year, numbers); authors, addresses and the text are cut out first. */
export function parsePmcPapers(xml: string, names: string[]): MorePaper[] {
  return [...xml.matchAll(/<article(?=[\s>])([^>]*)>([\s\S]*?)<\/article>/g)].flatMap(([, attrs, inside]) => {
    const front = (/<front>([\s\S]*?)<\/front>/.exec(inside)?.[1] ?? "").replace(/<(contrib-group|aff|aff-alternatives|author-notes|ack|collab)(?=[\s>])[^>]*>[\s\S]*?<\/\1>/g, "").replace(/<(fn|xref)(?=[\s>])[^>]*>[\s\S]*?<\/\1>/g, "");
    const number = (type: string) => plain(new RegExp(`<article-id[^>]*pub-id-type="${type}"[^>]*>([^<]*)<`).exec(front)?.[1] ?? "").trim();
    const id = /^PMC\d+$/.exec(number("pmcid"))?.[0] ?? (/^\d+$/.test(number("pmcaid")) ? `PMC${number("pmcaid")}` : "");
    if (!id) return [];
    const type = /article-type="([^"]*)"/.exec(attrs)?.[1] ?? "";
    const abstract = [...front.matchAll(/<abstract(?=[\s>])([^>]*)>([\s\S]*?)<\/abstract>/g)].filter((m) => !/abstract-type="(?:graphical|teaser|toc|precis|video)"/.test(m[1])).map((m) => plain(m[2].replace(/<\/(?:title|p|sec)>/g, ". "))).join(" ");
    const years = [...front.matchAll(/<pub-date[^>]*>[\s\S]*?<year[^>]*>(\d{4})<\/year>[\s\S]*?<\/pub-date>/g)].map((m) => m[1]).sort();
    return toPaper(
      id,
      { title: plain(/<article-title[^>]*>([\s\S]*?)<\/article-title>/.exec(front)?.[1] ?? "").trim(), abstract, filed: [type, ...[...front.matchAll(/<subject>([\s\S]*?)<\/subject>/g)].map((m) => plain(m[1])).filter((x) => x.split(" ").length <= 4)] },
      names,
      { journal: plain(/<journal-id journal-id-type="iso-abbrev">([^<]*)</.exec(front)?.[1] ?? /<journal-title>([^<]*)</.exec(front)?.[1] ?? ""), year: years[0] ?? "", doi: number("doi"), pmid: /^\d+$/.test(number("pmid")) ? number("pmid") : undefined, ...(type === "abstract" ? { kind: "abstract" as const } : {}) },
    );
  });
}

/** One record as Europe PMC gives it: only these fields are read. */
export interface EpmcRecord {
  id?: string;
  source?: string;
  pmid?: string;
  pmcid?: string;
  doi?: string;
  title?: string;
  abstractText?: string;
  pubYear?: string;
  pubTypeList?: { pubType?: string[] | string };
  journalInfo?: { journal?: { isoabbreviation?: string; title?: string } };
  bookOrReportDetails?: { publisher?: string };
  commentCorrectionList?: { commentCorrection?: { id?: string; source?: string; type?: string }[] };
}
export function parseEpmcPapers(records: EpmcRecord[], names: string[]): MorePaper[] {
  return records.flatMap((r) => {
    const preprint = r.source === "PPR";
    const id = preprint ? (/^PPR\d+$/.exec(r.id ?? "")?.[0] ?? "") : (/^PMC\d+$/.exec(r.pmcid ?? r.id ?? "")?.[0] ?? "");
    if (!id) return [];
    const filed = [r.pubTypeList?.pubType ?? []].flat();
    const became = (r.commentCorrectionList?.commentCorrection ?? []).find((c) => /^preprint of$/i.test(c.type ?? "") && c.source === "MED" && /^\d+$/.test(c.id ?? ""))?.id;
    return toPaper(id, { title: plain(r.title ?? "").trim(), abstract: plain((r.abstractText ?? "").replace(/<\/(?:h\d|p|title)>/g, ". ")), filed }, names, {
      journal: plain(r.journalInfo?.journal?.isoabbreviation || r.journalInfo?.journal?.title || r.bookOrReportDetails?.publisher || ""),
      year: /^\d{4}$/.test(r.pubYear ?? "") ? r.pubYear! : "",
      doi: r.doi,
      pmid: r.pmid || became,
      ...(preprint ? { kind: "preprint" as const } : filed.some((x) => /^abstract$/i.test(x)) ? { kind: "abstract" as const } : {}),
    });
  });
}

/** A title evened out to tell the same work in two places; the session number of a conference abstract ("TMIC-67.", "4CPS-184", "41.") aside. */
const titleKey = (title: string) => foldText(title.replace(/^\s*(?:\d?[A-Z]{1,6}[A-Z\d]*[-. ]?\d[\w.-]*\s*[.:|-]?|\d{1,4}\.?)\s+(?=\S)/, "")).trim();

/** Those of the two databases that are not in PubMed's list: no PubMed number of their own, no title that is there or came before (articles go before abstracts, those before preprints). */
export function newPapers(pubmed: Paper[], more: MorePaper[]): MorePaper[] {
  const ids = new Set(pubmed.flatMap((p) => [p.id, ...(p.pmc ? [p.pmc] : [])]));
  const titles = new Set(pubmed.map((p) => titleKey(p.title)));
  const rank = (p: MorePaper) => (p.kind === "preprint" ? 2 : p.kind === "abstract" ? 1 : 0);
  const out: MorePaper[] = [];
  for (const p of more.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).map((y) => y.x)) {
    const t = titleKey(p.title);
    if (p.pmid || ids.has(p.id) || (t.length >= 25 && titles.has(t))) continue;
    ids.add(p.id);
    titles.add(t);
    out.push(p);
  }
  return out;
}

/** A DOI without the version a preprint server adds ("10.21203/rs.3.rs-1/v2"). */
export const doiKey = (doi: string) => doi.toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//, "").replace(/\/?v\d+$/, "");
