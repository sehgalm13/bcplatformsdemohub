import { naming, spellings } from "./disease-names";
import { abstractParts, peopleIn, type PeopleCount } from "./participants-model";
import { countryWords, foldText, plain } from "./pubmed-model";
import { ALL_COUNTRIES, cityNorm, citySpellings, countryCode, csvCell, distanceKm, normaliseName, peopleKind, studyPeople, type RegStudy, type StudyLink, type StudyListItem, type StudyPeople } from "./site-intel-model";

/**
 * Site Intelligence, publications of a registry search (pure, unit-tested): study papers in PubMed that name the
 * condition, the organisations their authors work at (OpenAlex), and the trials they belong to. Two facts are kept
 * apart everywhere: a trial site (a registry lists it) and an author's hospital (someone there co-wrote a paper).
 * Author names are never read; the address text OpenAlex passes on is used for one check and dropped.
 */

export const PUBLICATION_YEARS = 10;
/** The most papers read per search, PubMed's most relevant first. */
export const PAPERS_READ = 5000;
/**
 * What kind of study a paper reports, by PubMed's own filing (a phase: the title's first), then the title, then plain
 * statements of the abstract.
 * A paper can have several (a randomised phase 3 trial). Interventional (`isTrial`), observational and "not stated" never overlap and cover every paper; every
 * real-world study is also an observational one. Nothing is guessed: without a design the paper says so.
 */
export const PAPER_TYPES = {
  randomised: "Randomised trials",
  phase1: "Phase 1",
  phase2: "Phase 2",
  phase3: "Phase 3",
  phase4: "Phase 4",
  trial: "Other interventional",
  observational: "Observational",
  realworld: "Real-world",
  unclear: "Design not stated",
} as const;
export type PaperType = keyof typeof PAPER_TYPES;
/** The choices above the tables: a study type, or the papers that carry a registry number (registries list trials and observational studies). */
export const PAPER_CHOICES = { ...PAPER_TYPES, registered: "With a registered study" } as const;
export type PaperChoice = keyof typeof PAPER_CHOICES;
const TRIAL_TYPES: PaperType[] = ["randomised", "phase1", "phase2", "phase3", "phase4", "trial"];
export const isTrial = (p: Paper) => p.types.some((t) => TRIAL_TYPES.includes(t));
export const isChoice = (p: Paper, c: PaperChoice) => (c === "registered" ? p.trials.length > 0 : p.types.includes(c));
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
export const phrase = (s: string) => s.replace(/["[\](){}*:]/g, " ").replace(/\s+/g, " ").trim();
export const any = (words: string[], field: string) => `(${words.map((w) => `"${phrase(w)}"[${field}]`).join(" OR ")})`;

/** The trial registries whose numbers PubMed keeps in a paper's record: as PubMed's search takes them, and as its records spell them. */
const REGISTRY_NAMES = ["ClinicalTrials.gov", "ISRCTN", "DRKS", "EudraCT", "ANZCTR", "ChiCTR", "CTRI", "IRCT", "JapicCTI", "jRCT", "JPRN", "KCT", "CRiS", "NTR", "PACTR", "ReBec", "RPCEC", "SLCTR", "TCTR", "UMIN-CTR", "UMIN CTR", "LBCTR"];
const TRIAL_REGISTRY = new Set(REGISTRY_NAMES.map((r) => r.toLowerCase()));
/** Papers that report a study of people, of every design: by PubMed's publication types and subject headings, a trial's number, or the title's or abstract's own words. */
const PAPERS_FILED =
  '"Observational Study"[pt] OR "Clinical Trial"[pt] OR "Clinical Trial Protocol"[pt] OR "Multicenter Study"[pt] OR "Cohort Studies"[mh] OR "Case-Control Studies"[mh] OR "Cross-Sectional Studies"[mh] OR "Registries"[mh] OR ' +
  REGISTRY_NAMES.map((r) => `"${r.toLowerCase()}"[si]`).join(" OR ");
/** The same in a paper's own words, title or abstract (a star stands for any ending): what the other databases are asked for. */
export const STUDY_WORDS = [
  ...["cohort", "retrospective*", "prospective*", "registry", "registries", "real-world", "real world", "real-life", "randomized", "randomised", "observational", "case series", "cross-sectional", "case-control", "population-based", "nationwide", "single-arm", "open-label", "dose-escalation", "first-in-human", "pilot study"],
  ...["1", "2", "3", "4", "I", "II", "III", "IV", "1b", "Ib", "2a", "IIa", "2b", "IIb", "3b", "IIIb"].map((n) => `phase ${n}`),
  ...["NCT0*", "ISRCTN*", "DRKS0*"],
  // Studies of patients whose record names no design ("Response to vaccination in multiple myeloma"; about one in five of such papers was missed).
  ...["patients were included", "patients were enrolled", "participants were", "we included", "were enrolled", "consecutive patients", "patients underwent", "patients received", "patients treated", "treated patients", "included patients", "survey", "questionnaire*", "interviews", "genome-wide association", "median follow-up", "overall survival", "a total of", "healthy volunteers", "healthy controls", "children with", "adults with", "medical records"],
];
export const wordsClause = STUDY_WORDS.map((w) => (w.endsWith("*") ? `${w}[tiab]` : `"${w}"[tiab]`)).join(" OR ");
const STUDY_PAPERS = `(${PAPERS_FILED} OR ${wordsClause})`;
const NOT_STUDIES =
  '(Review[pt] OR "Systematic Review"[pt] OR "Meta-Analysis"[pt] OR Editorial[pt] OR Comment[pt] OR Letter[pt] OR News[pt] OR "Case Reports"[pt] OR Preprint[pt] OR Guideline[pt] OR "Consensus Statement"[pt] ' +
  'OR "meta-analysis"[ti] OR "systematic review"[ti] OR "scoping review"[ti] OR "literature review"[ti] OR "narrative review"[ti] ' +
  'OR "Retracted Publication"[pt] OR "Retraction of Publication"[pt] OR "Published Erratum"[pt] OR (animals[mh] NOT humans[mh]))';

/** How an author's address names a country: its names only, never the word for its people ("German Cancer Society" is no address). */
const ADDRESS_WORDS: Record<string, string[]> = {
  Czechia: ["Czechia", "Czech Republic"],
  "Turkey (Türkiye)": ["Turkey", "Türkiye", "Turkiye"],
  "United Kingdom": ["United Kingdom", "UK", "England", "Scotland", "Wales", "Northern Ireland"],
  "United States": ["United States", "USA"],
  "South Korea": ["South Korea", "Republic of Korea", "Korea"],
};
export const addressWords = (c: string) => ADDRESS_WORDS[c] ?? countryWords(c).slice(0, 1);

export interface PublicationQuery {
  /** The names searched, as ticked. */
  names: string[];
  countries: string[];
  /** The search's "Other terms", as typed. */
  terms: string;
  thisYear: number;
}
/** "EGFR, real-world OR registry" as PubMed takes it: words together, alternatives by OR. */
export function termsClause(terms: string): string {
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
/** The study papers that name the condition; with `heading`, those filed under it in PubMed's dictionary that do not. */
export function publicationsTerm(q: PublicationQuery, heading?: string): string {
  const named = any(q.names.flatMap(spellings), "tiab");
  return [
    heading ? `"${phrase(heading.replace(/,/g, "\u0001")).replace(/\u0001/g, ",")}"[mh:noexp]` : named,
    termsClause(q.terms),
    `${q.thisYear - PUBLICATION_YEARS}:3000[dp]`,
    q.countries.length && q.countries.length < ALL_COUNTRIES.length ? any(q.countries.flatMap(addressWords), "ad") : "",
    STUDY_PAPERS,
  ]
    .filter(Boolean)
    .join(" AND ")
    // Nearly every hit on "small cell lung cancer" is non-small cell, more than can be read: only those that also say SCLC, or one of its two stages, are asked for.
    .concat(q.names.some((n) => /\bsmall[- ]cell\b/i.test(n)) && !q.names.some((n) => /\bnon\b|NSCLC/i.test(n)) ? ' NOT ("non small cell"[tiab] NOT (SCLC[tiab] OR "extensive stage"[tiab] OR "limited stage"[tiab]))' : "")
    .concat(` NOT ${NOT_STUDIES}`, heading ? ` NOT ${named}` : "");
}

// ---------- the databases ----------

/** The publication databases every search asks. PubMed holds nearly all papers; the other two add what it does not have. */
export const DATABASES = { pubmed: "PubMed", pmc: "PubMed Central", epmc: "Europe PMC" } as const;
export type Database = keyof typeof DATABASES;
export const databaseOf = (id: string): Database => (id.startsWith("PMC") ? "pmc" : id.startsWith("PPR") ? "epmc" : "pubmed");
export const PAPER_KIND = { preprint: "Preprint, not peer reviewed", abstract: "Conference abstract" } as const;
export type PaperKind = keyof typeof PAPER_KIND;

// ---------- PubMed's records ----------

export interface Paper {
  /** Its PubMed number; for a paper PubMed does not have, its number in PubMed Central ("PMC123") or Europe PMC's for a preprint ("PPR123"). */
  id: string;
  title: string;
  journal: string;
  year: string;
  /** Trial numbers the PubMed record gives: in its databank entries, or in the abstract. */
  trials: string[];
  /** What the paper reports (`PAPER_TYPES`), at least one. */
  types: PaperType[];
  /** Its number in PubMed Central, when the full article is free there. */
  pmc?: string;
  /** What it is when it is no full, peer-reviewed article. */
  kind?: PaperKind;
  /** The people it studied, as its title or abstract says; missing when they do not say it clearly. */
  people?: PeopleCount;
  /** Claude read it: without `people`, the title and abstract give no number. */
  read?: true;
  /** It names only the opposite of the disease searched: left out. */
  other?: boolean;
}
const tag = (xml: string, name: string) => plain(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml)?.[1] ?? "");
/** Trial numbers as an abstract writes them. */
const TRIAL_ID = /\b(?:NCT0\d{7}|ISRCTN\d{8}|DRKS\d{8})\b/gi;
/** The registry numbers of a record: its databank entries (gene and protein databanks left out), then those in the abstract. */
export const trialIdsIn = (text: string): string[] => [...new Set((text.match(TRIAL_ID) ?? []).map((x) => x.toUpperCase()))];
function trialNumbers(xml: string): string[] {
  const banks = [...xml.matchAll(/<DataBank>([\s\S]*?)<\/DataBank>/g)]
    .flatMap((b) => {
      const known = TRIAL_REGISTRY.has(tag(b[1], "DataBankName").toLowerCase());
      // PubMed files a few trial numbers under a gene databank: a number of a trial's form counts anywhere.
      return [...b[1].matchAll(/<AccessionNumber>([^<]*)</g)].flatMap((m) => plain(m[1]).split(/[,;]/)).map((x) => x.trim()).filter((x) => known || /^(?:NCT0\d{7}|ISRCTN\d{8}|DRKS\d{8})$/i.test(x));
    });
  const said = [...xml.matchAll(/<(?:Other)?Abstract[\s>][\s\S]*?<\/(?:Other)?Abstract>/g)].flatMap((a) => a[0].match(TRIAL_ID) ?? []);
  const seen = new Set<string>();
  return [...banks, ...said].map((x) => (/^(nct|isrctn|drks)/i.test(x) ? x.toUpperCase().replace(/\s/g, "") : x)).filter((x) => x && x.length <= 40 && !seen.has(x) && !!seen.add(x));
}

const PHASE = /\bphases?[\s-]+(\d|IV|I{1,3})\s*[abc]?(?:\s*(?:\/|-|–|and|to)\s*(?:phase\s+)?(\d|IV|I{1,3})\s*[abc]?)?(?![\p{L}\d])/giu;
const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4" };
const phasesIn = (text: string): PaperType[] =>
  [...text.matchAll(PHASE)].flatMap((m) => [m[1], m[2]]).flatMap((x) => {
    const n = x ? (ROMAN[x.toLowerCase()] ?? x) : "";
    return /^[1-4]$/.test(n) ? [`phase${n}` as PaperType] : [];
  });
/** A trial named as something else: planned, wanted, or earlier work. */
const NOT_THIS = /\b(warrant\w*|planned|need\w*|ongoing|on-going|under ?way|future|further|previous\w*|prior|earlier|recent\w*|subsequent|support\w*|upcoming|initiated|historical|other)\b/i;
/** Work on other studies, whatever PubMed calls it: its trials are not this paper's. */
const OF_STUDIES = /\b(meta-analys[ie]s|systematic(?:ally)? review\w*|literature review|indirect (?:treatment )?comparison|eligible studies|workshop|consensus)\b/i;
/** "The phase 3 ICARIA-MM trial": a named trial of a phase. */
const NAMED_TRIAL = /\bphase\s+(?:\d|IV|I{1,3})\s*[abc]?(?:\s*\/\s*(?:\d|IV|I{1,3})\s*[abc]?)?,?\s+(?:[\w-]+,?\s+){0,4}?([A-Z][A-Z0-9][\w-]*(?:\s?\d+)?)\b[^.]{0,40}\b(?:trial|study|studies|trials)\b/g;
const LATER_ANALYSIS = /\b(post[- ]?hoc|sub[- ]?group|sub[- ]?analys[ie]s|sub-?study|secondary analys[ie]s|pre-?specified|patient-reported|pooled analys[ie]s|final (?:analys[ie]s|results))\b/i;
const RANDOMISED = /(?<!non[- ]?)(?<!not )\brandomi[sz]ed\b(?! forest)/i;
const DESIGN_WORDS = /\b(retrospective|prospective(?:ly)?|retrospectively|observational|cross-sectional|case[- ]control|case series|longitudinal|cohort stud(?:y|ies)|chart review|registr(?:y|ies)|nationwide|population-based)\b/i;
const REAL_WORLD = /\b(real[- ]world|real[- ]life|routine (?:clinical )?(?:care|practice)|daily (?:clinical )?practice|everyday (?:clinical )?practice|claims (?:data|database|analysis)|health insurance|registr(?:y|ies)|electronic (?:health|medical|patient) records?|non-?interventional|chart review)\b/i;
const TITLE_OBSERVES = /\b(retrospective|observational|cohort|registr(?:y|ies)|real[- ]world|real[- ]life|claims|nationwide|population-based|cross-sectional|case[- ]control|case series|non-?interventional|chart review)\b/i;

/** The study types of a paper from its PubMed filing (`pts`, `mesh`), its title and its abstract. */
export function paperTypes(pts: string[], mesh: string[], title: string, abstract: string): PaperType[] {
  const pt = new Set(pts);
  const observes = pt.has("Observational Study") || (TITLE_OBSERVES.test(title) && ![...pt].some((x) => /^(Randomized Controlled Trial|Clinical Trial, Phase)/.test(x)) && !RANDOMISED.test(title) && !phasesIn(title).length);
  const out = new Set<PaperType>();
  const filedTrial = [...pt].some((x) => /^(Randomized Controlled Trial|Clinical Trial|Controlled Clinical Trial)/.test(x));
  if (!filedTrial && (OF_STUDIES.test(title) || /\b(network meta-analysis|systematic(?:ally)? review(?:ed)?|meta-analysis was|scientific workshop)\b/i.test(abstract))) return ["unclear"];
  if (!observes) {
    // The abstract counts only where it states its own design.
    const own = abstract.split(/(?<=[.;:])\s+/).filter((x) => !NOT_THIS.test(x));
    const stated = own.filter((x) => /\b(trial|study)\b/i.test(x) && /\b(this|we|our|was an?|is an?|were enrolled|conducted|multicent\w+|open-label|double-blind|eligible|designed)\b/i.test(x) && !/\bparticipated in\b/i.test(x));
    // A later analysis of a named trial ("The phase 3 ICARIA-MM trial ..."): the title names the trial, or the paper says that it is one.
    const named = [...abstract.matchAll(NAMED_TRIAL)].filter((m) => title.includes(m[1]) || LATER_ANALYSIS.test(title) || LATER_ANALYSIS.test(abstract)).flatMap((m) => phasesIn(m[0]));
    if (pt.has("Randomized Controlled Trial") || RANDOMISED.test(title) || stated.some((x) => RANDOMISED.test(x)) || own.some((x) => /\b(?:were|was) (?:then )?(?:randomly (?:assigned|allocated)|randomi[sz]ed)\b/i.test(x))) out.add("randomised");
    const filed = [...pt].flatMap((x) => (x.startsWith("Clinical Trial, Phase") ? phasesIn(x) : []));
    // The title's own phase goes first: PubMed files some phase 3 trials (RELAY) under phase 2.
    const titled = phasesIn(title);
    for (const x of titled.length ? titled : filed.length ? filed : stated.flatMap(phasesIn).length ? stated.flatMap(phasesIn) : named) out.add(x);
    if (!out.size && (["Clinical Trial", "Controlled Clinical Trial", "Pragmatic Clinical Trial", "Clinical Trial Protocol", "Adaptive Clinical Trial", "Equivalence Trial"].some((x) => pt.has(x)) || /\b(single-arm|open-label|dose-escalation|dose-finding|first-in-human|pilot trial|clinical trial)\b/i.test(title) || stated.some((x) => /\b(single-arm|open-label|dose-escalation|first-in-human)\b/i.test(x))))
      out.add("trial");
    if (out.size) return (Object.keys(PAPER_TYPES) as PaperType[]).filter((t) => out.has(t));
  }
  if (REAL_WORLD.test(title) || REAL_WORLD.test(abstract) || mesh.includes("Registries")) return ["observational", "realworld"];
  if (observes || mesh.some((m) => /^(Cohort|Retrospective|Prospective|Longitudinal|Case-Control|Cross-Sectional) Studies$/.test(m)) || DESIGN_WORDS.test(abstract) || DESIGN_WORDS.test(title)) return ["observational"];
  return ["unclear"];
}

/**
 * PubMed's XML answer, only the fields above: authors, addresses and cited references are never read; the abstract is read for trial numbers,
 * the design and the number of participants (of which the words around the number are kept), never kept itself. With `names`, a paper that names only the opposite of them ("non-small cell") is marked.
 */
export function parsePapers(xml: string, names: string[] = []): Paper[] {
  return (xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? []).flatMap((raw) => {
    const a = raw.replace(/<ReferenceList>[\s\S]*<\/ReferenceList>/g, "").replace(/<AuthorList[\s\S]*?<\/AuthorList>/g, "").replace(/<InvestigatorList[\s\S]*?<\/InvestigatorList>/g, "");
    const pmid = tag(a, "PMID");
    const title = (tag(a, "ArticleTitle") || tag(a, "VernacularTitle")).replace(/^\[([\s\S]*)\]\.?$/, "$1").replace(/\.$/, "");
    if (!/^\d+$/.test(pmid) || !title) return [];
    const abstract = plain(/<Abstract>([\s\S]*?)<\/Abstract>/.exec(a)?.[1] ?? "");
    const other = names.length > 0 && naming(names, [title, abstract, ...[...a.matchAll(/<Keyword\b[^>]*>([\s\S]*?)<\/Keyword>/g)].map((m) => plain(m[1]))].join(" | ")) === "other";
    const people = peopleIn(title, abstractParts(/<Abstract>([\s\S]*?)<\/Abstract>/.exec(a)?.[1] ?? "").map(plain), abstract);
    const pmc = /<ArticleId IdType="pmc">\s*(PMC\d+)/.exec(a)?.[1];
    const date = /<PubDate>([\s\S]*?)<\/PubDate>/.exec(a)?.[1] ?? "";
    return [
      {
        id: pmid,
        title,
        journal: tag(a, "ISOAbbreviation") || tag(a, "Title"),
        year: /\b(?:19|20)\d\d\b/.exec(date)?.[0] ?? "",
        trials: trialNumbers(a),
        types: paperTypes(
          [...a.matchAll(/<PublicationType\b[^>]*>([^<]*)</g)].map((m) => plain(m[1])),
          [...a.matchAll(/<DescriptorName\b[^>]*>([^<]*)</g)].map((m) => plain(m[1])),
          title,
          abstract,
        ),
        ...(people ? { people } : {}),
        ...(pmc ? { pmc } : {}),
        ...(other ? { other } : {}),
      },
    ];
  });
}

// ---------- the organisations behind the authors ----------

/** What an organisation is, by OpenAlex: decides which rules check its name in an address; the page shows all kinds together. */
export type OrgKind = "hospital" | "university" | "company" | "other";
export const orgKind = (type: string | null | undefined): OrgKind => (type === "healthcare" ? "hospital" : type === "education" ? "university" : type === "company" ? "company" : "other");

/** Health insurers OpenAlex files as healthcare: they are no hospitals. */
const INSURER = /krankenkasse|health insurance|\b(barmer|ikk|aok|bkk|dak-gesundheit|techniker)\b/i;
/** The kind of an organisation: OpenAlex's, except that an insurer is not a hospital. */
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
  geo?: { lat: number; lon: number };
  /** ISO country code. */
  cc: string;
  kind: OrgKind;
  /** The organisations it is part of: their names, and their ROR identifiers. */
  parent?: string;
  parentRors?: string[];
}

const flat = (s: string) => ` ${normaliseText(s)} `;
const normaliseText = (s: string) =>
  // "4University of Cambridge" (a footnote number), "Queen's" and "Queens" alike.
  foldText(s.replace(/s[’'´`]s\b/g, "s").replace(/(^|[\s;,])\d{1,2}(?=\p{Lu}\p{Ll})/gu, "$1").replace(/(\p{L})[’'´`]s\b/gu, "$1s").replace(/[łŁ]/g, "l").replace(/[øØ]/g, "o").replace(/[æÆ]/g, "ae").replace(/ß/g, "ss").replace(/[đĐ]/g, "d").replace(/&/g, " and "));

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
  for (const given of [org.name, ...org.names]) {
    // OpenAlex adds the country to companies: "Pfizer (United Kingdom)".
    const n = given.replace(/\s*\([^)]*\)\s*$/, "") || given;
    const f = normaliseText(n);
    if (f.length < 5) continue;
    const bag = f.split(" ").filter((w) => !STOP.has(w) && w !== "for");
    // Word order aside ("University Freiburg", "Freiburg University"), within one part of the address.
    if (!a.includes(` ${f} `) && !(bag.length > 1 && parts.some((x) => bag.every((w) => x.has(w))))) continue;
    // "University Hospital", "St Mary's Hospital": names of many places.
    const own = normaliseName(n).split(" ").filter((w) => w.length > 2 && !GENERIC.has(w) && w !== cityNorm(org.city));
    if (inCity || own.length >= 2 || own.some((w) => w.length >= (org.kind === "company" ? 5 : org.kind === "hospital" ? 7 : 6))) return true;
  }
  return inCity && org.acronyms.some((x) => x.length >= 3 && !SHARED_ACRONYMS.has(x) && new RegExp(`(?<![\\p{L}\\p{N}])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(address));
}
/**
 * Whether the address puts a hospital of this name in another town ("CHU Robert Debré, Reims" is not Paris's Hôpital
 * Robert-Debré): it leaves out the hospital's own town and gives one of the `towns` known in the country, far away.
 */
export function namesakeElsewhere(address: string, org: Org, towns: Map<string, { lat: number; lon: number }>): boolean {
  // One hospital named after someone ("Hôpital Robert-Debré", "St Thomas' Hospital"); a university hospital or a service can have several places.
  if (org.kind !== "hospital" || !org.geo || !/^(h[oô]pital|clinique|clinica|klinik|ospedale|hospital|st\.?|saint)\b|\bhospital$/i.test(org.name) || /universit|national|red cross|service|group|trust|foundation|regional/i.test(org.name)) return false;
  const own = address.split(/\s*;\s*/).filter((part) => addressNames(part, org));
  const far = (part: string) => {
    const text = flat(part);
    return !inCityOf(part, org.city) && [...towns].some(([town, at]) => text.includes(` ${town} `) && distanceKm(org.geo!, at) > 60);
  };
  return own.length > 0 && own.every(far);
}
/** The towns of a country's organisations, evened out, with their place. */
export function townsOf(orgs: Iterable<Org>, cc: string): Map<string, { lat: number; lon: number }> {
  const out = new Map<string, { lat: number; lon: number }>();
  for (const o of orgs) if (o.cc === cc && o.geo && o.city) for (const n of [normaliseText(o.city), ...citySpellings(o.city)]) if (n.length > 3) out.set(n, o.geo);
  return out;
}
const GENERIC = new Set(
  "hospital university hospitals medical center centre clinic general regional national central royal children childrens saint st santa san mary marys joseph josephs institute school college department research of the and for de la le health city district memorial community county".split(" "),
);

/** Not organisations though OpenAlex lists them: a legal form of Italian hospitals. */
const NOT_ORGANISATIONS = new Set(["Istituti di Ricovero e Cura a Carattere Scientifico"]);
export interface OrgRow extends Omit<Org, "names" | "acronyms" | "id" | "geo"> {
  /** All its names, evened out: a trial site called exactly so in its city is this organisation. */
  nameKeys: string[];
  /** The papers, in the order read. */
  ids: string[];
  /** Papers whose address text names the organisation. */
  confirmed: string[];
}

/** Papers OpenAlex ties to the organisation whose address text does not name it. */
export const unconfirmed = (r: OrgRow): string[] => r.ids.filter((p) => !r.confirmed.includes(p));

/** The authors' organisations of one paper with the addresses OpenAlex tied to each: the addresses never leave this step. */
export interface PaperOrgs {
  id: string;
  orgs: { id: string; addresses: string[] }[];
}

/** One row per organisation in the chosen countries: ranked by papers when all were read, else by country and name. */
export function orgRows(papers: PaperOrgs[], orgs: Map<string, Org>, countries: string[], complete: boolean, names: (address: string, org: Org) => boolean = addressNames): OrgRow[] {
  const codes = new Set(countries.map(countryCode));
  const rows = new Map<string, OrgRow>();
  for (const p of papers)
    for (const { id, addresses } of p.orgs) {
      const o = orgs.get(id);
      if (!o || NOT_ORGANISATIONS.has(o.name) || (codes.size > 0 && !codes.has(o.cc))) continue;
      const row = rows.get(id) ?? { ror: o.ror, name: o.name, city: o.city, cc: o.cc, kind: o.kind, nameKeys: [...new Set([o.name, ...o.names].map(normaliseName).filter((n) => n.length > 3))], ...(o.parent ? { parent: o.parent } : {}), ...(o.parentRors?.length ? { parentRors: o.parentRors } : {}), ids: [], confirmed: [] };
      rows.set(id, row);
      if (row.ids.includes(p.id)) continue;
      row.ids.push(p.id);
      if (addresses.some((a) => names(a, o))) row.confirmed.push(p.id);
    }
  const byPlace = (a: OrgRow, b: OrgRow) => countryName(a.cc).localeCompare(countryName(b.cc)) || a.name.localeCompare(b.name);
  return [...rows.values()].sort((a, b) => (complete ? b.confirmed.length - a.confirmed.length || b.ids.length - a.ids.length : 0) || byPlace(a, b));
}

let NAMES: Map<string, string> | null = null;
/** A country's name as the hub spells it, from its ISO code. */
export function countryName(cc: string): string {
  NAMES ??= new Map(ALL_COUNTRIES.map((c) => [countryCode(c), c]));
  return NAMES.get(cc) ?? new Intl.DisplayNames(["en"], { type: "region" }).of(cc) ?? cc;
}

// ---------- trials and papers ----------

/** "520", "328 and 150". */
export function paperPeople(p: PeopleCount, one: (n: number) => string = String): string {
  const unit = (i: number) => p.units?.[i] ?? "people";
  const same = p.counts.every((_, i) => unit(i) === unit(0));
  // One unit for all is said once, at the end; people need no word.
  const parts = p.counts.map((n, i) => `${one(n)}${!same || (i === p.counts.length - 1 && unit(i) !== "people") ? ` ${unit(i)}` : ""}`);
  return parts.reduce((a, x, i) => (i === 0 ? x : `${a}${i === parts.length - 1 ? " and " : ", "}${x}`), "") + (p.planned ? " planned" : "");
}

/** A paper with Claude's reading of its participants in place of the fixed rules' number; unread papers stay as they are. */
export function withRead(p: Paper, read: { people: PeopleCount | null } | undefined): Paper {
  if (!read) return p;
  const { people: _, ...rest } = p;
  return { ...rest, read: true, ...(read.people ? { people: read.people } : {}) };
}

export interface PaperTrial {
  label: string;
  /** Only the sponsor's own entry ties the paper to the trial: the paper does not name its number. */
  bySponsor?: true;
  /** The trial is among the studies of this registry search. */
  here?: true;
  /** Then: its participants, as its registry gives them. */
  people?: StudyPeople;
}
/** The participants of the one registered study a paper belongs to, shown when the paper itself gives no number; none when it belongs to several. */
export const studyPeopleOf = (p: Paper, trials: PaperTrial[]): PaperTrial | undefined => (!p.people && trials.length === 1 && trials[0].people && !trials[0].bySponsor ? trials[0] : undefined);
/** The trials each paper belongs to: by the number in its own PubMed record, or the registry's link. */
export function trialsOfPapers(studies: RegStudy[], papers: Paper[]): Map<string, PaperTrial[]> {
  const linked = new Map<string, { id: string; sponsor: boolean }[]>();
  const here = new Map(studies.flatMap((s) => [s.nctId, s.euCt, s.isrctn, s.drks].filter((x) => !!x).map((x) => [x!, s] as const)));
  for (const s of studies) for (const p of s.papers ?? []) if (p.kind !== "background" && s.nctId) linked.set(p.pmid, [...(linked.get(p.pmid) ?? []), { id: s.nctId, sponsor: p.kind === "sponsor" }]);
  return new Map(
    papers.map((p) => {
      const found = new Map<string, PaperTrial>(p.trials.map((id) => [id, { label: id }]));
      for (const x of linked.get(p.id) ?? []) if (!found.has(x.id) || !x.sponsor) found.set(x.id, x.sponsor ? { label: x.id, bySponsor: true } : { label: x.id });
      return [p.id, [...found.values()].map((t) => {
        const s = here.get(t.label);
        const people = s && studyPeople(s);
        return s ? { ...t, here: true as const, ...(people ? { people } : {}) } : t;
      })];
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

/** A paper's own page: in PubMed, else in PubMed Central or, for a preprint, in Europe PMC. */
export const paperUrl = (id: string) =>
  id.startsWith("PMC") ? `https://pmc.ncbi.nlm.nih.gov/articles/${id}/` : id.startsWith("PPR") ? `https://europepmc.org/article/PPR/${id}` : `https://pubmed.ncbi.nlm.nih.gov/${id}/`;
const paperLink = (id: string): StudyLink => ({ label: id.startsWith("PMC") ? `PubMed Central ${id}` : id.startsWith("PPR") ? `Europe PMC ${id}` : `PubMed ${id}`, href: paperUrl(id) });
/** A paper in the list a count opens. */
export const paperItem = (p: Paper, note = ""): StudyListItem => ({
  key: p.id,
  links: [paperLink(p.id), ...(p.pmc ? [{ label: "Free full article", href: paperUrl(p.pmc) }] : [])],
  title: p.title,
  type: "",
  phase: "",
  start: "",
  sponsor: "",
  status: "",
  note: [p.journal, p.year, p.kind ? PAPER_KIND[p.kind] : "", note].filter(Boolean).join(", "),
});

// ---------- CSV ----------

/** An organisation with its trials in the registry search (null: no match found) and its marks on our partner lists. */
export interface OrgShown extends OrgRow {
  site: TrialSite | null;
  /** Not found itself, but the organisation it is part of is a trial site. */
  parentSite?: TrialSite;
  partners?: string;
}
/** A trial site of the registry search: its rows there (several when the registries spell it differently) and its studies, each once. */
export interface TrialSite {
  keys: string[];
  name: string;
  studies: number;
}
type SiteLike = { key: string; name: string; city: string; country: string; ror?: { id: string; name?: string; names?: string[] }; studies: { key: string }[] };
/**
 * The trial sites of the same search. An organisation is taken for one by its ROR identifier, or, for a site without
 * one, when the site has exactly one of its names in its own city and country, and no other organisation has it too.
 * ROR has two records for some hospitals ("Nordland Hospital" and "Nordland Hospital Trust" in Bodø), so an organisation
 * found in neither way, nor through its parent, is also a site of exactly its name that was matched to another record,
 * unless that record has the name as well.
 */
export function withTrialSites(rows: OrgRow[], sites: SiteLike[]): OrgShown[] {
  const by = new Map(sites.flatMap((s) => (s.ror ? [[s.ror.id, s] as const] : [])));
  const place = (cc: string, city: string, name: string) => `${cc}|${cityNorm(city)}|${name}`;
  const named = new Map<string, OrgRow | null>();
  for (const r of rows)
    if (r.city)
      for (const n of r.nameKeys) {
        const k = place(r.cc, r.city, n);
        named.set(k, named.has(k) && named.get(k) !== r ? null : r);
      }
  const exact = new Map<OrgRow, SiteLike[]>();
  const otherRecord = new Map<OrgRow, SiteLike[]>();
  for (const s of sites) {
    const name = normaliseName(s.name);
    const r = named.get(place(countryCode(s.country), s.city, name));
    if (!r || (s.ror && [s.ror.name ?? "", ...(s.ror.names ?? [])].some((n) => normaliseName(n) === name))) continue;
    const to = s.ror ? otherRecord : exact;
    to.set(r, [...(to.get(r) ?? []), s]);
  }
  const shown = (l: SiteLike[]): TrialSite => ({ keys: l.map((s) => s.key), name: l[0].name, studies: new Set(l.flatMap((s) => s.studies.map((x) => x.key))).size });
  return rows.map((r) => {
    const own = by.get(r.ror);
    const sure = [...(own ? [own] : []), ...(exact.get(r) ?? [])];
    const p = sure.length ? undefined : r.parentRors?.map((x) => by.get(x)).find((x) => x);
    const found = sure.length || p ? sure : (otherRecord.get(r) ?? []);
    return { ...r, site: found.length ? shown(found) : null, ...(p ? { parentSite: shown([p]) } : {}) };
  });
}

/** The papers an institution of the registry search co-wrote: only those whose author address names it. */
export interface SitePapers {
  ror: string;
  /** Papers with an author's own address naming it: interventional, observational and design not stated add up to it. */
  n: number;
  trials: number;
  observational: number;
  unclear: number;
  /** Linked to it by OpenAlex only: not confirmed, never counted in. */
  open: number;
}
/**
 * The papers per trial-site row (its key): the organisation it was found to be, by the rules of `withTrialSites`. When two
 * records of one hospital lead to the same row, the larger count stands: they share papers, so they are never added up.
 */
export function papersBySite(rows: OrgShown[], papers: Paper[]): Map<string, SitePapers> {
  const by = new Map(papers.map((p) => [p.id, p]));
  const out = new Map<string, SitePapers>();
  for (const r of rows) {
    if (!r.site || !r.confirmed.length) continue;
    const mine = r.confirmed.flatMap((x) => by.get(x) ?? []);
    const x: SitePapers = { ror: r.ror, n: mine.length, trials: mine.filter(isTrial).length, observational: mine.filter((p) => isChoice(p, "observational")).length, unclear: mine.filter((p) => isChoice(p, "unclear")).length, open: unconfirmed(r).length };
    for (const k of r.site.keys) if ((out.get(k)?.n ?? 0) < x.n) out.set(k, x);
  }
  return out;
}

export function publicationsCsv(meta: { query: string; sources: string[]; read: string; partial: string }, papers: Paper[], trials: Map<string, PaperTrial[]>, rows: OrgShown[]): string {
  const partners = rows.some((r) => r.partners !== undefined);
  const by = new Map(papers.map((p) => [p.id, p]));
  const count = (r: OrgShown, test: (p: Paper) => boolean) => r.confirmed.filter((x) => by.has(x) && test(by.get(x)!)).length;
  const lines: (string | number)[][] = [
    ...meta.sources.map((s) => [`# Source: ${s}`]),
    ["# Real publications; not synthetic; not the BC Platforms partner network. Internal use."],
    [`# ${meta.read}. ${meta.query}`],
    ...(meta.partial ? [[`# ${meta.partial}`]] : []),
    ["# Authors' organisations: someone there co-wrote the paper; it does not show that patients were recruited there."],
    ["Organisation", "Part of", "City", "Country", "Papers whose author address names it", "of them interventional", "of them observational", "of them design not stated", "Papers per OpenAlex only (not confirmed)", "Studies as a trial site in this search", ...(partners ? ["BC partner lists (internal)"] : []), "ROR", "PubMed numbers (confirmed)", "PubMed numbers (not confirmed)"],
    ...rows.map((r) => {
      const open = unconfirmed(r);
      return [r.name, r.parent ?? "", r.city, countryName(r.cc), r.confirmed.length, count(r, isTrial), count(r, (p) => isChoice(p, "observational")), count(r, (p) => isChoice(p, "unclear")), open.length, r.site?.studies ?? (r.parentSite ? `part of a trial site: ${r.parentSite.name} (${r.parentSite.studies})` : "no match found"), ...(partners ? [r.partners ?? ""] : []), r.ror, r.confirmed.join(" "), open.join(" ")];
    }),
    ["# Papers"],
    ["Paper", "Found in", "Study type", "Kind", "Title", "Journal", "Year", "Participants", "Participants: the paper's own words", "Participants read by", "Participants of its registered study, where the paper gives none", "Registered studies", "Link", "Free full article"],
    ...papers.map((p) => [p.id, DATABASES[databaseOf(p.id)], p.types.map((t) => PAPER_TYPES[t]).join("; "), p.kind ? PAPER_KIND[p.kind] : "", p.title, p.journal, p.year, p.people ? paperPeople(p.people) : p.read ? "none in the abstract" : "not found", p.people?.said ?? "", p.read ? "Claude (AI)" : "fixed rules", ((t) => (t ? `${t.people!.n} ${peopleKind(t.people!)} (${t.label})` : ""))(studyPeopleOf(p, trials.get(p.id) ?? [])), (trials.get(p.id) ?? []).map((t) => t.label + (t.bySponsor ? " (entered by the sponsor)" : "")).join(" ") || "none recorded", paperUrl(p.id), p.pmc || p.id.startsWith("PMC") ? paperUrl(p.pmc ?? p.id) : ""]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
