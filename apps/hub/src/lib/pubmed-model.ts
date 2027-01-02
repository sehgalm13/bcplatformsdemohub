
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

export const foldText = (s: string) =>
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
  const t = foldText(typed);
  return groups.find((g) => g.some((n) => foldText(n) === t)) ?? [typed.trim()];
}
/** An NCBI request as it is sent: the query in the body, because NCBI refuses addresses over about 4,000 characters (414), which many countries reach. */
export function ncbiRequest(url: string): { address: string; init: { method: "POST"; body: URLSearchParams } } {
  const at = url.indexOf("?");
  return { address: at < 0 ? url : url.slice(0, at), init: { method: "POST", body: new URLSearchParams(at < 0 ? "" : url.slice(at + 1)) } };
}
/** Links to PubMed's website: 5,400 characters open, 10,000 do not (tried December 2026). A longer search is shown without its link. */
export const PUBMED_LINK_MAX = 6000;
export const pubmedSearchUrl = (term: string) => `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(term)}`;

// ---------- records ----------

export interface PubmedRecord {
  pmid: string;
  title: string;
  journal: string;
  year: string;
  doi: string;
  /** The full article's number in PubMed Central, digits only ("" when it is not there). */
  pmcid: string;
  /** Pooled evidence (systematic review or meta-analysis). */
  review: boolean;
  /** The abstract's parts with their labels ("RESULTS"), in order. */
  abstract: { label: string; text: string }[];
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const plain = (s: string) =>
  s
    // A power of ten keeps its raised number: without it "100 × 10³" had read "100 × 103".
    .replace(/(10)<sup>\s*([-−–]?)(\d+)\s*<\/sup>/g, (_, ten: string, minus: string, n: string) => ten + (minus && "⁻") + [...n].map((x) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(x)]).join(""))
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
        pmcid: /<ArticleId IdType="pmc">PMC(\d+)</.exec(a)?.[1] ?? "",
        review: /<PublicationType[^>]*>(?:Systematic Review|Meta-Analysis)</.test(a),
        abstract: [...abs.matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)].map((m) => ({ label: plain(/\bLabel="([^"]*)"/.exec(m[1])?.[1] ?? ""), text: plain(m[2]) })),
      },
    ];
  });
}

export interface PubmedStudy {
  pmid: string;
  title: string;
  journal: string;
  year: string;
  doi: string;
  pmcid: string;
  review: boolean;
  /** The chosen countries the title or abstract names, else "Global" or "Europe" from the title. */
  areas: string[];
  /** Sentences that state a figure, word for word: the abstract's, or the full article's when the abstract has none. */
  quotes: string[];
  /** The full article's licence, when the quotes come from it. */
  fullLicence?: string;
  /** Whether the study is about how common the condition itself is. */
  about: boolean;
  /** 0 a chosen country in the title, 1 Europe or global, 2 a chosen country in the abstract only. */
  rank: number;
}

/** Studies named for a chosen country first, then Europe or global, then the rest; PubMed's order within each. */
export const byRank = (l: PubmedStudy[]): PubmedStudy[] => [...l].sort((a, b) => a.rank - b.rank);

export const has = (text: string, words: string[]) => words.some((w) => new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, "u").test(text));
export const pubmedUrl = (pmid: string) => `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
