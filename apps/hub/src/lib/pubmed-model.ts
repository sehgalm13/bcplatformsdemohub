import { ALL_COUNTRIES } from "./site-intel-model";

/**
 * Site Intelligence, disease epidemiology mode, published studies (pure, unit-tested): PubMed searched for
 * studies of a condition's prevalence or incidence in the chosen countries, and the sentences of each abstract
 * that state a figure, quoted word for word. No AI and nothing calculated: a person reads the study.
 * Author names, addresses and emails in PubMed's records are never read.
 */

/** Studies published in the last ten years. */
export const PUBMED_YEARS = 10;
/** The most studies read per search (PubMed's own relevance order). */
export const PUBMED_MAX = 100;

/** How titles and abstracts name a country (its people too, where that is not another word). */
const COUNTRY_WORDS: Record<string, string[]> = {
  Austria: ["Austria", "Austrian"], Belgium: ["Belgium", "Belgian"], Bulgaria: ["Bulgaria", "Bulgarian"], Croatia: ["Croatia", "Croatian"],
  Cyprus: ["Cyprus"], Czechia: ["Czechia", "Czech Republic", "Czech"], Denmark: ["Denmark", "Danish"], Estonia: ["Estonia", "Estonian"],
  Finland: ["Finland", "Finnish"], France: ["France", "French"], Germany: ["Germany", "German"], Greece: ["Greece", "Greek"],
  Hungary: ["Hungary", "Hungarian"], Iceland: ["Iceland", "Icelandic"], Ireland: ["Ireland"], Italy: ["Italy", "Italian"],
  Latvia: ["Latvia", "Latvian"], Lithuania: ["Lithuania", "Lithuanian"], Luxembourg: ["Luxembourg"], Malta: ["Malta", "Maltese"],
  Netherlands: ["Netherlands", "Dutch"], Norway: ["Norway", "Norwegian"], Poland: ["Poland"], Portugal: ["Portugal", "Portuguese"],
  Romania: ["Romania", "Romanian"], Slovakia: ["Slovakia", "Slovak"], Slovenia: ["Slovenia", "Slovenian"], Spain: ["Spain", "Spanish"],
  Sweden: ["Sweden", "Swedish"], Switzerland: ["Switzerland", "Swiss"], "United Kingdom": ["United Kingdom", "UK", "England", "Scotland", "Wales", "Great Britain"],
  "Turkey (Türkiye)": ["Turkey", "Türkiye", "Turkish"], "United States": ["United States", "USA"], Canada: ["Canada", "Canadian"], Brazil: ["Brazil", "Brazilian"],
  Japan: ["Japan", "Japanese"], "South Korea": ["South Korea", "Korea", "Korean"], China: ["China", "Chinese"], Taiwan: ["Taiwan", "Taiwanese"],
  India: ["India"], Israel: ["Israel", "Israeli"], Australia: ["Australia", "Australian"],
};
export const countryWords = (c: string): string[] => COUNTRY_WORDS[c] ?? [c];

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-‐‑–/]/g, " ")
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The names a title may use for the condition: the typed one, and its group in the mapping file when it is in one. */
export function titleNames(typed: string, groups: string[][]): string[] {
  const t = fold(typed);
  return groups.find((g) => g.some((n) => fold(n) === t)) ?? [typed.trim()];
}

/** A phrase safe inside PubMed's quotes and field tags. */
const phrase = (s: string) => s.replace(/["[\](){}*:]/g, " ").replace(/\s+/g, " ").trim();

export function pubmedTerm(names: string[], countries: string[], thisYear: number): string {
  const any = (words: string[], field: string) => `(${words.map((w) => `"${phrase(w)}"[${field}]`).join(" OR ")})`;
  const parts = [
    any(names, "ti"),
    any(["prevalence", "incidence", "epidemiology", "epidemiological", "epidemiologic", "disease burden", "burden of disease"], "ti"),
    `${thisYear - PUBMED_YEARS}:3000[dp]`,
    "hasabstract",
  ];
  if (countries.length < ALL_COUNTRIES.length) parts.splice(2, 0, `(${any(countries.flatMap(countryWords), "tiab")} OR ${any(["global", "worldwide", "Europe", "European"], "ti")})`);
  return `${parts.join(" AND ")} NOT (animals[mh] NOT humans[mh]) NOT (comment[pt] OR editorial[pt] OR letter[pt] OR retracted publication[pt])`;
}
export const pubmedSearchUrl = (term: string) => `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(term)}`;

// ---------- records ----------

export interface PubmedRecord {
  pmid: string;
  title: string;
  journal: string;
  year: string;
  doi: string;
  /** Pooled evidence (systematic review or meta-analysis). */
  review: boolean;
  /** The abstract's parts with their labels ("RESULTS"), in order. */
  abstract: { label: string; text: string }[];
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
      const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
const tag = (xml: string, name: string) => plain(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml)?.[1] ?? "");

/** PubMed's XML answer, only the fields above: authors, affiliations and cited references are cut out before anything is read. */
export function parsePubmedXml(xml: string): PubmedRecord[] {
  return (xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? []).flatMap((raw) => {
    const a = raw.replace(/<ReferenceList>[\s\S]*<\/ReferenceList>/g, "").replace(/<AuthorList[\s\S]*?<\/AuthorList>/g, "").replace(/<InvestigatorList[\s\S]*?<\/InvestigatorList>/g, "");
    const pmid = tag(a, "PMID");
    const title = tag(a, "ArticleTitle").replace(/^\[([\s\S]*)\]\.?$/, "$1").replace(/\.$/, "");
    if (!/^\d+$/.test(pmid) || !title) return [];
    const date = /<PubDate>([\s\S]*?)<\/PubDate>/.exec(a)?.[1] ?? "";
    const abs = /<Abstract>([\s\S]*?)<\/Abstract>/.exec(a)?.[1] ?? "";
    return [
      {
        pmid,
        title,
        journal: tag(a, "ISOAbbreviation") || tag(a, "Title"),
        year: /\b(?:19|20)\d\d\b/.exec(date)?.[0] ?? "",
        doi: plain(/<ArticleId IdType="doi">([^<]*)</.exec(a)?.[1] ?? ""),
        review: /<PublicationType[^>]*>(?:Systematic Review|Meta-Analysis)</.test(a),
        abstract: [...abs.matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)].map((m) => ({ label: plain(/\bLabel="([^"]*)"/.exec(m[1])?.[1] ?? ""), text: plain(m[2]) })),
      },
    ];
  });
}

// ---------- what a study says ----------

const PER = String.raw`(?:per|\/)\s?(?:1[\s,.]?000[\s,.]?000|1[\s,.]?000|10[\s,.]?000|100[\s,.]?000|100\s?k|million|thousand|hundred thousand)\b`;

/** Whether a sentence states an absolute prevalence or incidence figure (not only a ratio, a relative change or a unit). */
export function statesFigure(sentence: string): boolean {
  if (!/\b(?:prevalen|inciden)/i.test(sentence)) return false;
  const perPeople = new RegExp(PER, "i").test(sentence);
  // Shares of a change or of an effect, not of people.
  if (!perPeople && /\b(?:AAPC|EAPC|APC|annual per\s?cent(?:age)? change|variability|variance|attributable|preventable|mediat\w+)\b/i.test(sentence)) return false;
  const s = sentence
    .replace(/\b(?:90|95|99)\s?%\s?(?:-?\s?)(?:CrI|CIs?|UIs?|confidence|credible|uncertainty)[^)\];]*/gi, " ")
    // Relative changes: "26.9% and 12.6% lower", "decreased by 12%", "annual percent change 2.1%".
    .replace(/\d[\d.,]*\s?%(?:\s?(?:and|to|or|-|–)\s?\d[\d.,]*\s?%)?\s+(?:relative\s+|annual\s+)?(?:lower|higher|increases?|decreases?|reductions?|declines?|rises?|less|more|greater)\b/gi, " ")
    .replace(/\b(?:by|change[sd]?(?: of)?|APC|AAPC)\s*(?:about\s|approximately\s)?[:=(]?\s?[-−+]?\d[\d.,]*\s?%(?:\s?(?:to|-|–|and)\s?\d[\d.,]*\s?%)?/gi, " ")
    // "Incidence increased (12%, 8%)", "increased in men (7%)": the bracket gives the change.
    .replace(/\b(?:increased|decreased|declined|rose|fell|reduced|grew)\b(?![^(]*\d)[^(]*\([^)]*%[^)]*\)/gi, " ")
    .replace(/\b(?:ratio|IRR|HR|OR|RR|SIR|SRR|SMR)s?\b\]?\)?\s*(?:was|were|of|=|:|,)?\s*\d[\d.]*/gi, " ");
  if (/\d\s?%/.test(s)) return true;
  if (!perPeople) return false;
  return /\d/.test(s.replace(new RegExp(PER, "gi"), " ").replace(/\b(?:19|20)\d\d\b/g, " "));
}

/** The first sentences that state a figure, word for word: from the results or conclusions where the abstract is labelled, never its background. */
export function figureSentences(abstract: PubmedRecord["abstract"], max = 2): string[] {
  const labelled = abstract.filter((p) => /result|finding|conclusion|interpretation/i.test(p.label));
  const split = (t: string) => t.split(/(?<=[.!?])\s+(?=[A-Z(])/);
  const sentences = labelled.length ? labelled.flatMap((p) => split(p.text)) : abstract.filter((p) => !/background|introduction|objective|aim|purpose|method/i.test(p.label)).flatMap((p) => split(p.text));
  const hits = sentences.map((s, i) => ({ s, i })).filter((x) => statesFigure(x.s));
  // Without labels the opening sentence is usually background from other studies.
  const own = labelled.length ? hits : hits.filter((x) => x.i > 0);
  return own.slice(0, max).map((x) => x.s);
}

/**
 * Whether the title is about how common the condition itself is ("Prevalence of X in Germany", "X incidence"),
 * and not about something else among its patients ("Prevalence of depression in patients with X").
 */
export function titleIsAbout(title: string, names: string[]): boolean {
  const t = ` ${fold(title)} `;
  const word = "(?:prevalence|prevalences|incidence|incidences|epidemiology|epidemiological|epidemiologic|burden|burdens)";
  return names.some((raw) => {
    const n = fold(raw).replace(/ /g, "\\s");
    if (!n) return false;
    // "X incidence", "X: incidence and ...", "X epidemiology"
    if (new RegExp(`(?<!\\s(?:non|mutated|mutant|positive))\\s${n}\\s(?:\\S+\\s){0,1}${word}\\s(?!of\\s|and\\s(?:risk|predictors)\\sof\\s)`).test(t)) return true;
    // "Prevalence (and ...) of/for X": the first "of" or "for" after the word, up to the next "in", "among" or "with".
    for (const m of t.matchAll(new RegExp(`\\s${word}\\s(?:(?:(?!in\\s|among\\s|with\\s)\\S+\\s)*?)(?:of|for)\\s(.*)$`, "g"))) {
      const topic = m[1].replace(/^(?:the |adult |adults |patients |people |persons |individuals |with )+/, "").split(/\s(?:in|among|amongst|with|after|during|following|according|by|of|marks|related)\s/)[0];
      if (new RegExp(`(?<!\\b(?:non|mutated|mutant|positive))(?:^|\\s)${n}(?!\\s(?:related|associated|symptoms|like))(?:\\s|$)`).test(` ${topic} `)) return true;
    }
    return false;
  });
}

export interface PubmedStudy {
  pmid: string;
  title: string;
  journal: string;
  year: string;
  doi: string;
  review: boolean;
  /** The chosen countries the title or abstract names, else "Global" or "Europe" from the title. */
  areas: string[];
  /** Sentences of the abstract that state a figure, word for word. */
  quotes: string[];
}

const has = (text: string, words: string[]) => words.some((w) => new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, "u").test(text));

export interface PubmedStudies {
  /** How common the condition itself is. */
  main: PubmedStudy[];
  /** How often something occurs among people with it (biomarkers, subtypes, comorbidities, complications). */
  among: PubmedStudy[];
  /** Studies whose abstract states no figure (counted, not listed). */
  noFigure: number;
  /** Studies of other countries only (counted, not listed): PubMed finds them through "Global Burden of Disease". */
  elsewhere: number;
}

/** The studies whose abstract states a figure, those about the condition itself apart from those about its patients. */
export function pubmedStudies(records: PubmedRecord[], names: string[], countries: string[]): PubmedStudies {
  const main: (PubmedStudy & { rank: number })[] = [];
  const among: (PubmedStudy & { rank: number })[] = [];
  let noFigure = 0;
  let elsewhere = 0;
  const all = countries.length >= ALL_COUNTRIES.length;
  for (const r of records) {
    const text = `${r.title} ${r.abstract.map((p) => p.text).join(" ")}`;
    const inTitle = countries.filter((c) => has(r.title, countryWords(c)));
    const named = inTitle.length ? inTitle : countries.filter((c) => has(text, countryWords(c)));
    // "Global Burden of Disease" names a data source: such a study can be of one country.
    const title = r.title.replace(/\bGlobal Burden of Diseases?\b|\bGlobal Cancer Observatory\b/gi, " ");
    const other = ALL_COUNTRIES.some((c) => !countries.includes(c) && has(title, countryWords(c)));
    const wide = /\b(?:global|globally|worldwide|international)\b/i.test(title) ? ["Global"] : /\bEurope(?:an)?\b/.test(title) && !other ? ["Europe"] : [];
    const s: PubmedStudy = { pmid: r.pmid, title: r.title, journal: r.journal, year: r.year, doi: r.doi, review: r.review, areas: inTitle.length ? inTitle : wide.length ? wide : named, quotes: figureSentences(r.abstract) };
    if (!all && !inTitle.length && !wide.length && (other || !named.length)) elsewhere++;
    else if (!s.quotes.length) noFigure++;
    else (titleIsAbout(r.title, names) ? main : among).push({ ...s, rank: inTitle.length ? 0 : wide.length ? 1 : 2 });
  }
  // Studies named for a chosen country first, then Europe or global, then the rest; PubMed's order within each.
  const ordered = (l: typeof main): PubmedStudy[] => l.sort((a, b) => a.rank - b.rank).map(({ rank: _rank, ...x }) => x);
  return { main: ordered(main), among: ordered(among), noFigure, elsewhere };
}
export const pubmedUrl = (pmid: string) => `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
