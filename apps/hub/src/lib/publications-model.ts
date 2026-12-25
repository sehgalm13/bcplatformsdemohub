import { countryWords, foldText, plain } from "./pubmed-model";
import { ALL_COUNTRIES, cityNorm, citySpellings, countryCode, csvCell, normaliseName, type RegStudy, type StudyLink, type StudyListItem } from "./site-intel-model";

/**
 * Site Intelligence, publications of a registry search (pure, unit-tested): study papers in PubMed that name the
 * condition, the organisations their authors work at (OpenAlex), and the trials they belong to. Two facts are kept
 * apart everywhere: a trial site (a registry lists it) and an author's hospital (someone there co-wrote a paper).
 * Author names are never read; the address text OpenAlex passes on is used for one check and dropped.
 */

export const PUBLICATION_YEARS = 10;
/** The most papers read per list, PubMed's most relevant first. */
export const PAPERS_READ = 1500;
/**
 * The two lists of a search: papers that carry the number of a registered trial, and real-world studies (by the words of
 * their title or PubMed's own filing) that carry none. Other study papers are counted and linked, never read.
 */
export const PAPER_GROUPS = { trial: "With a registered trial", realworld: "Real-world studies" } as const;
export type PaperGroup = keyof typeof PAPER_GROUPS;
/** Papers PubMed files under the condition without naming it: listed apart, at most this many. */
export const INDEXED_READ = 50;

// ---------- the names searched ----------

/** One name of the condition: ticked when searched. */
export interface NameOption {
  name: string;
  /** Searched unless the user says otherwise. */
  byDefault: boolean;
  origin: "typed" | "spelling" | "dictionary";
}
/** A subject heading of PubMed's dictionary (MeSH): the heading, then its other names. */
export interface MeshRecord {
  ui: string;
  terms: string[];
}

/** "Thrombocytopenia, Neonatal Alloimmune" as it is written in a text: "Neonatal Alloimmune Thrombocytopenia". */
export function uninvert(term: string): string {
  const parts = term.split(/,\s+/);
  return parts.length === 2 ? `${parts[1]} ${parts[0]}` : term;
}
/** One word for the same thing in names of cancers. */
const CANCER = /^(cancer|carcinoma|neoplasm|tumor|tumour|malignancy|malignant)$/;
const STOP = new Set(["of", "the", "and", "in", "with", "a", "an", "or"]);
const singular = (w: string) => (/(ss|us|is)$/.test(w) || w.length < 5 ? w : w.replace(/s$/, ""));
const wordSet = (name: string) =>
  new Set(
    foldText(name)
      .split(" ")
      .filter((w) => w && !STOP.has(w))
      .map(singular)
      .map((w) => (CANCER.test(w) ? "cancer" : w)),
  );
const sameText = (name: string) => foldText(uninvert(name)).split(" ").map(singular).join(" ");

const BRITISH: [RegExp, string][] = [
  [/haem/g, "hem"], [/aemia/g, "emia"], [/oedema/g, "edema"], [/oesoph/g, "esoph"], [/tumour/g, "tumor"], [/foetal/g, "fetal"], [/paediatric/g, "pediatric"], [/coeliac/g, "celiac"], [/ischaemi/g, "ischemi"], [/diarrhoea/g, "diarrhea"], [/paenia\b/g, "penia"],
];
const AMERICAN: [RegExp, string][] = [
  [/\bhem(?=o|a)/g, "haem"], [/emia\b/g, "aemia"], [/\bedema/g, "oedema"], [/\besoph/g, "oesoph"], [/tumor/g, "tumour"], [/\bfetal/g, "foetal"], [/pediatric/g, "paediatric"], [/\bceliac/g, "coeliac"], [/ischemi/g, "ischaemi"], [/penia\b/g, "paenia"],
];
/** The name, and its British and American spellings: always searched together. */
export function spellings(name: string): string[] {
  const low = name.trim();
  const us = BRITISH.reduce((s, [a, b]) => s.replace(new RegExp(a.source, "gi"), b), low);
  const uk = AMERICAN.reduce((s, [a, b]) => s.replace(new RegExp(a.source, "gi"), b), us);
  const seen = new Set<string>();
  return [low, us, uk].filter((x) => !seen.has(x.toLowerCase()) && !!seen.add(x.toLowerCase()));
}

/**
 * The names offered for a condition: the one typed, the team's true equivalents (`title_names`), and the other names in
 * PubMed's dictionary when it knows the condition. A dictionary name is searched from the start only when it has every
 * word of the heading: the dictionary also files broader names there ("Neonatal Thrombocytopenia" under the alloimmune
 * kind) and abbreviations with other meanings, which the user can tick.
 */
export function nameOptions(typed: string, group: string[], mesh: MeshRecord | null): NameOption[] {
  const out: NameOption[] = [];
  const seen = new Set<string>();
  const add = (name: string, byDefault: boolean, origin: NameOption["origin"]) => {
    const keys = spellings(name).map(sameText);
    if (!keys[0] || keys.some((k) => seen.has(k))) return;
    keys.forEach((k) => seen.add(k));
    out.push({ name: uninvert(name), byDefault, origin });
  };
  add(typed.trim(), true, "typed");
  for (const g of group) add(g, true, "spelling");
  if (mesh) {
    const need = wordSet(mesh.terms[0]);
    const full = mesh.terms.filter((t) => [...need].every((w) => wordSet(t).has(w)));
    for (const t of full) add(t, true, "dictionary");
    for (const t of mesh.terms) add(t, false, "dictionary");
  }
  // Ticked names first; the dictionary's long tail is cut.
  return out.sort((a, b) => Number(b.byDefault) - Number(a.byDefault)).slice(0, 16);
}

/** The heading that has the typed name (or one of its equivalents) as one of its names; a text match alone is not enough. */
export function meshFor(names: string[], records: MeshRecord[]): MeshRecord | null {
  const want = new Set(names.flatMap(spellings).map(sameText));
  const hits = records.filter((r) => r.terms.some((t) => want.has(sameText(t))));
  if (hits.length === 1) return hits[0];
  // Two headings can share a name ("Neonatal Thrombocytopenia"): only the one that is called so.
  const main = hits.filter((r) => want.has(sameText(r.terms[0])));
  return main.length === 1 ? main[0] : null;
}

/** The names a request ticks (`names`), limited to plain phrases; null when it names none. */
export function chosenNames(v: string | string[] | undefined): string[] | null {
  const list = (Array.isArray(v) ? v : v ? [v] : []).map((x) => phrase(x)).filter((x) => x.length >= 2 && x.length <= 120);
  return list.length ? [...new Set(list)].slice(0, 16) : null;
}

// ---------- the search ----------

/** A phrase safe inside PubMed's quotes and field tags. */
const phrase = (s: string) => s.replace(/["[\](){}*:]/g, " ").replace(/\s+/g, " ").trim();
const any = (words: string[], field: string) => `(${words.map((w) => `"${phrase(w)}"[${field}]`).join(" OR ")})`;

/** Papers that report a study of people: by PubMed's publication types and subject headings, or the abstract's own words. */
const STUDY_PAPERS =
  '("Observational Study"[pt] OR "Clinical Trial"[pt] OR "Clinical Trial Protocol"[pt] OR "Cohort Studies"[mh] OR "Case-Control Studies"[mh] OR "Cross-Sectional Studies"[mh] OR "Registries"[mh] ' +
  'OR cohort[tiab] OR retrospective*[tiab] OR prospective*[tiab] OR registry[tiab] OR registries[tiab] OR "real-world"[tiab] OR randomized[tiab] OR randomised[tiab] ' +
  'OR "phase 1"[tiab] OR "phase 2"[tiab] OR "phase 3"[tiab] OR "phase I"[tiab] OR "phase II"[tiab] OR "phase III"[tiab] OR "case series"[tiab] OR "cross-sectional"[tiab])';
/** The trial registries whose numbers PubMed keeps in a paper's record: as PubMed's search takes them, and as its records spell them. */
const REGISTRY_NAMES = ["ClinicalTrials.gov", "ISRCTN", "DRKS", "EudraCT", "ANZCTR", "ChiCTR", "CTRI", "IRCT", "JapicCTI", "jRCT", "JPRN", "KCT", "CRiS", "NTR", "PACTR", "ReBec", "RPCEC", "SLCTR", "TCTR", "UMIN-CTR", "UMIN CTR", "LBCTR"];
const TRIAL_REGISTRY = new Set(REGISTRY_NAMES.map((r) => r.toLowerCase()));
/** A registered trial: its number in the paper's record, or in the abstract. */
const HAS_TRIAL = `(${REGISTRY_NAMES.map((r) => `"${r.toLowerCase()}"[si]`).join(" OR ")} OR NCT0*[tiab] OR ISRCTN*[tiab] OR DRKS0*[tiab])`;
/**
 * Real-world studies by the title's own words, or filed by PubMed as an observational study. Wider words ("incidence",
 * "multicentre", "effectiveness") were tried and bring back laboratory work and randomised trials.
 */
const REAL_WORLD =
  "((" +
  ["real-world", "real world", "real-life", "retrospective*", "registry", "registries", "cohort", "observational", "nationwide", "claims", "population-based", "treatment patterns", "routine care", "routine clinical", "clinical practice", "daily practice", "non-interventional", "noninterventional", "chart review", "health insurance", "natural history"]
    .map((w) => (w.endsWith("*") ? `${w}[ti]` : `"${w}"[ti]`))
    .join(" OR ") +
  ' OR "Observational Study"[pt]) NOT ("Randomized Controlled Trial"[pt] OR randomized[ti] OR randomised[ti]))';
const NOT_STUDIES =
  '(Review[pt] OR "Systematic Review"[pt] OR "Meta-Analysis"[pt] OR Editorial[pt] OR Comment[pt] OR Letter[pt] OR News[pt] OR "Case Reports"[pt] OR Preprint[pt] ' +
  'OR "Retracted Publication"[pt] OR "Retraction of Publication"[pt] OR "Published Erratum"[pt] OR (animals[mh] NOT humans[mh]))';

/** How an author's address names a country: its names only, never the word for its people ("German Cancer Society" is no address). */
const ADDRESS_WORDS: Record<string, string[]> = {
  Czechia: ["Czechia", "Czech Republic"],
  "Turkey (Türkiye)": ["Turkey", "Türkiye", "Turkiye"],
  "United Kingdom": ["United Kingdom", "UK", "England", "Scotland", "Wales", "Northern Ireland"],
  "United States": ["United States", "USA"],
  "South Korea": ["South Korea", "Republic of Korea", "Korea"],
};
const addressWords = (c: string) => ADDRESS_WORDS[c] ?? countryWords(c).slice(0, 1);

export interface PublicationQuery {
  /** The names searched, as ticked. */
  names: string[];
  countries: string[];
  /** The search's "Other terms", as typed. */
  terms: string;
  thisYear: number;
}
/** "EGFR, real-world OR registry" as PubMed takes it: words together, alternatives by OR. */
function termsClause(terms: string): string {
  const alternatives = terms
    .split(/\s+OR\s+/i)
    .map((alt) =>
      alt
        .split(/\s*,\s*|\s+AND\s+/i)
        .map(phrase)
        .filter(Boolean)
        .map((t) => `"${t}"[tiab]`)
        .join(" AND "),
    )
    .filter(Boolean);
  return alternatives.length ? `(${alternatives.map((a) => `(${a})`).join(" OR ")})` : "";
}
const GROUP_CLAUSE: Record<PaperGroup | "either" | "rest", string> = {
  trial: HAS_TRIAL,
  realworld: `${REAL_WORLD} NOT ${HAS_TRIAL}`,
  either: `(${HAS_TRIAL} OR ${REAL_WORLD})`,
  rest: `${STUDY_PAPERS} NOT ${HAS_TRIAL} NOT ${REAL_WORLD}`,
};
/**
 * The papers of one list that name the condition (`rest`: the study papers in neither list); with `heading`, those filed
 * under it in PubMed's dictionary that do not name it. PubMed reads AND and NOT from left to right.
 */
export function publicationsTerm(q: PublicationQuery, group: PaperGroup | "either" | "rest", heading?: string): string {
  const named = any(q.names.flatMap(spellings), "tiab");
  return [
    heading ? `"${phrase(heading.replace(/,/g, "\u0001")).replace(/\u0001/g, ",")}"[mh:noexp]` : named,
    termsClause(q.terms),
    `${q.thisYear - PUBLICATION_YEARS}:3000[dp]`,
    q.countries.length && q.countries.length < ALL_COUNTRIES.length ? any(q.countries.flatMap(addressWords), "ad") : "",
    GROUP_CLAUSE[group],
  ]
    .filter(Boolean)
    .join(" AND ")
    .concat(` NOT ${NOT_STUDIES}`, heading ? ` NOT ${named}` : "");
}

// ---------- PubMed's records ----------

export interface Paper {
  pmid: string;
  title: string;
  journal: string;
  year: string;
  /** Trial numbers the PubMed record gives: in its databank entries, or in the abstract. */
  trials: string[];
}
const tag = (xml: string, name: string) => plain(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml)?.[1] ?? "");
/** Trial numbers as an abstract writes them. */
const TRIAL_ID = /\b(?:NCT0\d{7}|ISRCTN\d{8}|DRKS\d{8})\b/gi;
/** The registry numbers of a record: its databank entries (gene and protein databanks left out), then those in the abstract. */
function trialNumbers(xml: string): string[] {
  const banks = [...xml.matchAll(/<DataBank>([\s\S]*?)<\/DataBank>/g)]
    .filter((b) => TRIAL_REGISTRY.has(tag(b[1], "DataBankName").toLowerCase()))
    .flatMap((b) => [...b[1].matchAll(/<AccessionNumber>([^<]*)</g)].flatMap((m) => plain(m[1]).split(/[,;]/)).map((x) => x.trim()));
  const said = [...xml.matchAll(/<(?:Other)?Abstract[\s>][\s\S]*?<\/(?:Other)?Abstract>/g)].flatMap((a) => a[0].match(TRIAL_ID) ?? []);
  const seen = new Set<string>();
  return [...banks, ...said].map((x) => (/^(nct|isrctn|drks)/i.test(x) ? x.toUpperCase().replace(/\s/g, "") : x)).filter((x) => x && x.length <= 40 && !seen.has(x) && !!seen.add(x));
}

/** PubMed's XML answer, only the fields above: authors, addresses and cited references are never read, abstracts for trial numbers only. */
export function parsePapers(xml: string): Paper[] {
  return (xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? []).flatMap((raw) => {
    const a = raw.replace(/<ReferenceList>[\s\S]*<\/ReferenceList>/g, "").replace(/<AuthorList[\s\S]*?<\/AuthorList>/g, "").replace(/<InvestigatorList[\s\S]*?<\/InvestigatorList>/g, "");
    const pmid = tag(a, "PMID");
    const title = (tag(a, "ArticleTitle") || tag(a, "VernacularTitle")).replace(/^\[([\s\S]*)\]\.?$/, "$1").replace(/\.$/, "");
    if (!/^\d+$/.test(pmid) || !title) return [];
    const date = /<PubDate>([\s\S]*?)<\/PubDate>/.exec(a)?.[1] ?? "";
    return [
      {
        pmid,
        title,
        journal: tag(a, "ISOAbbreviation") || tag(a, "Title"),
        year: /\b(?:19|20)\d\d\b/.exec(date)?.[0] ?? "",
        trials: trialNumbers(a),
      },
    ];
  });
}

// ---------- the organisations behind the authors ----------

/** OpenAlex's own kinds, in the groups the page shows. */
export const ORG_KINDS = {
  hospital: "Hospitals and clinics",
  university: "Universities",
  company: "Companies",
  other: "Other organisations",
} as const;
export type OrgKind = keyof typeof ORG_KINDS;
export const orgKind = (type: string | null | undefined): OrgKind => (type === "healthcare" ? "hospital" : type === "education" ? "university" : type === "company" ? "company" : "other");

/** Health insurers OpenAlex files as healthcare: they are no hospitals. */
const INSURER = /krankenkasse|health insurance|\b(barmer|ikk|aok|bkk|dak-gesundheit|techniker)\b/i;
/** The kind shown for an organisation: OpenAlex's, except that an insurer is not a hospital. */
export const kindOf = (type: string | null | undefined, names: string[]): OrgKind => {
  const k = orgKind(type);
  return k === "hospital" && names.some((n) => INSURER.test(n)) && !names.some((n) => /hospital|klinik|krankenhaus/i.test(n)) ? "other" : k;
};

/** One organisation as OpenAlex describes it (ROR's data, CC0). */
export interface Org {
  id: string;
  ror: string;
  name: string;
  /** Its other names, and its abbreviations apart: they prove less. */
  names: string[];
  acronyms: string[];
  city: string;
  /** ISO country code. */
  cc: string;
  kind: OrgKind;
  /** The organisations it is part of: their names, and their ROR identifiers. */
  parent?: string;
  parentRors?: string[];
}

const flat = (s: string) => ` ${normaliseText(s)} `;
const normaliseText = (s: string) =>
  foldText(s.replace(/[łŁ]/g, "l").replace(/[øØ]/g, "o").replace(/[æÆ]/g, "ae").replace(/ß/g, "ss").replace(/[đĐ]/g, "d").replace(/&/g, " and "));

const withUmlauts = (s: string) => s.normalize("NFC").replace(/ä/gi, "ae").replace(/ö/gi, "oe").replace(/ü/gi, "ue");

/** Whether an address gives the organisation's city, in any usual spelling (Düsseldorf, Duesseldorf; München, Munich; Frankfurt). */
export function inCityOf(address: string, city: string): boolean {
  // Umlauts read both ways: "München" is "munchen" and "muenchen".
  const a = flat(address) + flat(withUmlauts(address));
  const forms = city.split(/\s*\/\s*/).flatMap((c) => [
    normaliseText(c),
    normaliseText(withUmlauts(c)),
    normaliseText(c.replace(/\s+(am|an|im|in|a)\s.*$/i, "")),
    ...citySpellings(c),
  ]);
  return forms.some((f) => f.length > 2 && a.includes(` ${f} `));
}
/** A department called a clinic or an institute ("Clinic for Rheumatology, Bad Wildungen") names no hospital. */
export const isUnitOnly = (part: string) => /^\W*\d*\s*(?:the\s+)?(?:\w+\s+){0,2}?(?:clinic|klinik|clinica|clinique|centre|center|zentrum|institute?|department|dept\.?|division|section|unit|laboratory|service|servicio)\s+(?:for|of|für|fuer|de|di|du)\b/iu.test(part) && !/hospital|h[oô]pital|ospedale|klinikum|krankenhaus|medical cent|universit/iu.test(part);
/** An abbreviation many organisations carry in their own names. */
const SHARED_ACRONYMS = new Set(["NHS", "SUS", "SAS", "CSIC", "CNRS"]);
const splitAddress = (address: string) => address.split(/\s*[,;|()\n]\s*|\.\s+(?=\p{Lu})/u).map((x) => x.trim()).filter((x) => /\p{L}{2}/u.test(x));
/** The parts of an address between commas, and each two next to each other ("University Hospital, LMU Munich"). */
export function addressParts(address: string): string[] {
  const parts = splitAddress(address);
  return [...parts, ...parts.slice(1).map((x, i) => `${parts[i]}, ${x}`)].filter((x) => x.length < 160);
}

/**
 * Whether an author's own address names the organisation OpenAlex gives for it: one of its names is written there, or
 * its abbreviation together with its city. A name that many places share needs the city too. Hospitals written another
 * way round are checked with the hospital list's rules by the caller (`publications.ts`).
 */
export function addressNames(address: string, org: Org): boolean {
  const a = flat(address);
  const inCity = inCityOf(address, org.city);
  const parts = org.kind === "hospital" ? [] : splitAddress(address).map((x) => new Set(normaliseText(x).split(" ")));
  for (const n of [org.name, ...org.names]) {
    const f = normaliseText(n);
    if (f.length < 5) continue;
    const bag = f.split(" ").filter((w) => !STOP.has(w) && w !== "for");
    // Word order aside ("University Freiburg", "Freiburg University"), within one part of the address.
    if (!a.includes(` ${f} `) && !(bag.length > 1 && parts.some((x) => bag.every((w) => x.has(w))))) continue;
    // "University Hospital", "St Mary's Hospital": names of many places.
    const own = normaliseName(n).split(" ").filter((w) => w.length > 2 && !GENERIC.has(w) && w !== cityNorm(org.city));
    if (inCity || own.length >= 2 || own.some((w) => w.length >= 7)) return true;
  }
  return inCity && org.acronyms.some((x) => x.length >= 3 && !SHARED_ACRONYMS.has(x) && new RegExp(`(?<![\\p{L}\\p{N}])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(address));
}
const GENERIC = new Set(
  "hospital university hospitals medical center centre clinic general regional national central royal children childrens saint st santa san mary marys joseph josephs institute school college department research of the and for de la le health city district memorial community county".split(" "),
);

export interface OrgRow extends Omit<Org, "names" | "acronyms" | "id"> {
  /** The papers, in the order read. */
  pmids: string[];
  /** Papers whose address text names the organisation. */
  confirmed: string[];
}

/** Papers OpenAlex ties to the organisation whose address text does not name it. */
export const unconfirmed = (r: OrgRow): string[] => r.pmids.filter((p) => !r.confirmed.includes(p));

/** The authors' organisations of one paper with the addresses OpenAlex tied to each: the addresses never leave this step. */
export interface PaperOrgs {
  pmid: string;
  orgs: { id: string; addresses: string[] }[];
}

/** One row per organisation in the chosen countries: ranked by papers when all were read, else by country and name. */
export function orgRows(papers: PaperOrgs[], orgs: Map<string, Org>, countries: string[], complete: boolean, names: (address: string, org: Org) => boolean = addressNames): OrgRow[] {
  const codes = new Set(countries.map(countryCode));
  const rows = new Map<string, OrgRow>();
  for (const p of papers)
    for (const { id, addresses } of p.orgs) {
      const o = orgs.get(id);
      if (!o || (codes.size > 0 && !codes.has(o.cc))) continue;
      const row = rows.get(id) ?? { ror: o.ror, name: o.name, city: o.city, cc: o.cc, kind: o.kind, ...(o.parent ? { parent: o.parent } : {}), ...(o.parentRors?.length ? { parentRors: o.parentRors } : {}), pmids: [], confirmed: [] };
      rows.set(id, row);
      if (row.pmids.includes(p.pmid)) continue;
      row.pmids.push(p.pmid);
      if (addresses.some((a) => names(a, o))) row.confirmed.push(p.pmid);
    }
  const byPlace = (a: OrgRow, b: OrgRow) => countryName(a.cc).localeCompare(countryName(b.cc)) || a.name.localeCompare(b.name);
  return [...rows.values()].sort((a, b) => (complete ? b.confirmed.length - a.confirmed.length || b.pmids.length - a.pmids.length : 0) || byPlace(a, b));
}

let NAMES: Map<string, string> | null = null;
/** A country's name as the hub spells it, from its ISO code. */
export function countryName(cc: string): string {
  NAMES ??= new Map(ALL_COUNTRIES.map((c) => [countryCode(c), c]));
  return NAMES.get(cc) ?? new Intl.DisplayNames(["en"], { type: "region" }).of(cc) ?? cc;
}

// ---------- trials and papers ----------

export interface PaperTrial {
  label: string;
  /** Only the sponsor's own entry ties the paper to the trial: the paper does not name its number. */
  bySponsor?: true;
  /** The trial is among the studies of this registry search. */
  here?: true;
}
/** The trials each paper belongs to: by the number in its own PubMed record, or the registry's link. */
export function trialsOfPapers(studies: RegStudy[], papers: Paper[]): Map<string, PaperTrial[]> {
  const linked = new Map<string, { id: string; sponsor: boolean }[]>();
  const here = new Set(studies.flatMap((s) => [s.nctId, s.euCt, s.isrctn, s.drks].filter((x) => !!x)));
  for (const s of studies) for (const p of s.papers ?? []) if (p.kind !== "background" && s.nctId) linked.set(p.pmid, [...(linked.get(p.pmid) ?? []), { id: s.nctId, sponsor: p.kind === "sponsor" }]);
  return new Map(
    papers.map((p) => {
      const found = new Map<string, PaperTrial>(p.trials.map((id) => [id, { label: id }]));
      for (const x of linked.get(p.pmid) ?? []) if (!found.has(x.id) || !x.sponsor) found.set(x.id, x.sponsor ? { label: x.id, bySponsor: true } : { label: x.id });
      return [p.pmid, [...found.values()].map((t) => (here.has(t.label) ? { ...t, here: true as const } : t))];
    }),
  );
}
/** The public page of a trial number, for the registries whose address is the number itself. */
export function trialUrl(id: string): string | undefined {
  if (/^NCT/.test(id)) return `https://clinicaltrials.gov/study/${id}`;
  if (/^ISRCTN/.test(id)) return `https://www.isrctn.com/${id}`;
  if (/^DRKS/.test(id)) return `https://drks.de/search/en/trial/${id}`;
  return undefined;
}

export const paperUrl = (pmid: string) => `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
const paperLink = (pmid: string): StudyLink => ({ label: `PubMed ${pmid}`, href: paperUrl(pmid) });
/** A paper in the list a count opens. */
export const paperItem = (p: Paper, note = ""): StudyListItem => ({
  key: p.pmid,
  links: [paperLink(p.pmid)],
  title: p.title,
  type: "",
  phase: "",
  start: "",
  sponsor: "",
  status: "",
  note: [p.journal, p.year, note].filter(Boolean).join(", "),
});

// ---------- CSV ----------

/** An organisation with its trials in the registry search (null: no match found) and its marks on our partner lists. */
export interface OrgShown extends OrgRow {
  site: { key: string; name: string; studies: number } | null;
  /** Not found itself, but the organisation it is part of is a trial site. */
  parentSite?: { key: string; name: string; studies: number };
  partners?: string;
}
/** The trial sites of the same search by ROR identifier: the only way an author's organisation is taken for a trial site. */
export function withTrialSites(rows: OrgRow[], sites: { key: string; name: string; ror?: { id: string }; studies: unknown[] }[]): OrgShown[] {
  const by = new Map(sites.flatMap((s) => (s.ror ? [[s.ror.id, s] as const] : [])));
  const shown = (s: { key: string; name: string; studies: unknown[] }) => ({ key: s.key, name: s.name, studies: s.studies.length });
  return rows.map((r) => {
    const s = by.get(r.ror);
    const p = s ? undefined : r.parentRors?.map((x) => by.get(x)).find((x) => x);
    return { ...r, site: s ? shown(s) : null, ...(p ? { parentSite: shown(p) } : {}) };
  });
}

export function publicationsCsv(meta: { query: string; sources: string[]; read: string; partial: string }, lists: Record<PaperGroup, Paper[]>, trials: Map<string, PaperTrial[]>, rows: OrgShown[]): string {
  const partners = rows.some((r) => r.partners !== undefined);
  const withTrial = new Set(lists.trial.map((p) => p.pmid));
  const lines: (string | number)[][] = [
    ...meta.sources.map((s) => [`# Source: ${s}`]),
    ["# Real publications; not synthetic; not the BC Platforms partner network. Internal use."],
    [`# ${meta.read}. ${meta.query}`],
    ...(meta.partial ? [[`# ${meta.partial}`]] : []),
    ["# Authors' organisations: someone there co-wrote the paper; it does not show that patients were recruited there."],
    ["Organisation", "Kind (OpenAlex)", "Part of", "City", "Country", "Papers whose author address names it", "of them with a registered trial", "of them real-world studies without a trial number", "Papers per OpenAlex only (not confirmed)", "Studies as a trial site in this search", ...(partners ? ["BC partner lists (internal)"] : []), "ROR", "PubMed numbers (confirmed)", "PubMed numbers (not confirmed)"],
    ...rows.map((r) => {
      const open = unconfirmed(r);
      return [r.name, ORG_KINDS[r.kind], r.parent ?? "", r.city, countryName(r.cc), r.confirmed.length, r.confirmed.filter((x) => withTrial.has(x)).length, r.confirmed.filter((x) => !withTrial.has(x)).length, open.length, r.site?.studies ?? (r.parentSite ? `no match found (part of ${r.parentSite.name}, a trial site)` : "no match found"), ...(partners ? [r.partners ?? ""] : []), r.ror, r.confirmed.join(" "), open.join(" ")];
    }),
    ["# Papers"],
    ["PubMed", "List", "Title", "Journal", "Year", "Registered trials", "Link"],
    ...(Object.keys(PAPER_GROUPS) as PaperGroup[]).flatMap((g) => lists[g].map((p) => [p.pmid, PAPER_GROUPS[g], p.title, p.journal, p.year, (trials.get(p.pmid) ?? []).map((t) => t.label + (t.bySponsor ? " (entered by the sponsor)" : "")).join(" ") || "none recorded", paperUrl(p.pmid)])),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
