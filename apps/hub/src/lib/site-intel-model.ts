/**
 * Site Intelligence: candidate sites for an RWE study from ClinicalTrials.gov study records.
 * Pure functions, unit-tested. Real public registry data (not synthetic, no patient data): facility
 * names are normalised and grouped by name, city and country; sponsor placeholders ("Research
 * Site", "Novartis Investigative Site") are kept apart, since they do not name an institution.
 * No contact details are read or shown.
 */

import { allWordsIn, conditionIcd, diseaseNames, hasIcd, isShortForm, naming, shortestNames, spellings } from "./disease-names";

/** The study fields the tool asks ClinicalTrials.gov for (no contacts). */
export const CTGOV_FIELDS = [
  "NCTId",
  "SecondaryId",
  "BriefTitle",
  "OfficialTitle",
  "Condition",
  "Keyword",
  "OverallStatus",
  "Phase",
  "StudyType",
  "PatientRegistry",
  "LeadSponsorName",
  "LeadSponsorClass",
  "StartDate",
  "LastUpdatePostDate",
  "EnrollmentCount",
  "EnrollmentType",
  "LocationFacility",
  "LocationCity",
  "LocationCountry",
  "LocationStatus",
  "LocationGeoPoint",
  "ReferencePMID",
  "ReferenceType",
] as const;

/** Countries offered, spelled as ClinicalTrials.gov returns them in location records. */
export const COUNTRY_GROUPS: { label: string; countries: string[] }[] = [
  {
    label: "EU and EEA",
    countries: [
      "Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany",
      "Greece", "Hungary", "Iceland", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Norway",
      "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden",
    ],
  },
  { label: "Rest of Europe", countries: ["Switzerland", "United Kingdom", "Turkey (Türkiye)"] },
  {
    label: "Rest of the world",
    countries: ["United States", "Canada", "Brazil", "Japan", "South Korea", "China", "Taiwan", "India", "Israel", "Australia"],
  },
];
export const ALL_COUNTRIES = COUNTRY_GROUPS.flatMap((g) => g.countries);
/** The EU member states (for the "EU 27" shortcut). */
export const EU27 = COUNTRY_GROUPS[0].countries.filter((c) => !["Iceland", "Norway"].includes(c));
/** Where the query spelling differs from the spelling in location records. */
const QUERY_NAME: Record<string, string> = { "Turkey (Türkiye)": "Turkey" };

/** Status choices, with the matching ClinicalTrials.gov statuses and CTIS public status codes. */
export const STATUS_SETS = {
  recruiting: { label: "Recruiting or not yet recruiting", values: ["RECRUITING", "NOT_YET_RECRUITING"], ctis: [2, 3, 4] },
  active: {
    label: "Recruiting, active or enrolling",
    values: ["RECRUITING", "NOT_YET_RECRUITING", "ACTIVE_NOT_RECRUITING", "ENROLLING_BY_INVITATION"],
    ctis: [2, 3, 4, 5],
  },
  any: { label: "Any status", values: [] as string[], ctis: [] as number[] },
} as const;

export type Registry = "ctgov" | "ctis" | "isrctn" | "drks";
export const REGISTRIES: Record<Registry, { label: string; short: string }> = {
  ctgov: { label: "ClinicalTrials.gov", short: "CT.gov" },
  ctis: { label: "EU CTIS", short: "CTIS" },
  isrctn: { label: "ISRCTN", short: "ISRCTN" },
  drks: { label: "DRKS (Germany)", short: "DRKS" },
};
export const REGISTRY_ORDER: Registry[] = ["ctgov", "ctis", "isrctn", "drks"];
/** How precise a status is: the site's own, the trial's in that country, or the study's. */
export type StatusScope = "site" | "country" | "study";
const SCOPE_RANK: Record<StatusScope, number> = { site: 3, country: 2, study: 1 };
export type StatusSet = keyof typeof STATUS_SETS;

export interface SiteQuery {
  condition: string;
  /** All names of the disease, set by the server (`withNames`); without it, the one typed. */
  names?: string[];
  terms: string;
  countries: string[];
  types: ("INTERVENTIONAL" | "OBSERVATIONAL")[];
  status: StatusSet;
  since: number | null;
  /** Only studies whose title matches this topic (an id from content/sites/topics.yaml). */
  topic: string | null;
}

export class SiteQueryError extends Error {}

const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+]*$/u;

/** Checks and normalises the search; throws SiteQueryError on anything unexpected. */
export function parseSiteQuery(q: Record<string, string | string[] | undefined>): SiteQuery | null {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const condition = one("condition").trim();
  if (!condition) return null;
  const terms = one("terms").trim();
  for (const [name, v] of [["Condition", condition], ["Other terms", terms]] as const) {
    if (v.length > 120) throw new SiteQueryError(`${name} is too long (120 characters at most).`);
    if (!TEXT_RE.test(v)) throw new SiteQueryError(`${name} can use letters, digits, spaces and . , ' ( ) - / + only.`);
  }
  if (condition.length < 3) throw new SiteQueryError("Condition needs at least 3 characters.");
  const countries = many("countries");
  for (const c of countries) if (!ALL_COUNTRIES.includes(c)) throw new SiteQueryError(`Unknown country: ${c}`);
  const typesRaw = many("types").map((t) => t.toUpperCase());
  for (const t of typesRaw) if (t !== "INTERVENTIONAL" && t !== "OBSERVATIONAL") throw new SiteQueryError(`Unknown study type: ${t}`);
  const status = (one("status") || "any") as StatusSet;
  if (!(Object.hasOwn(STATUS_SETS, status))) throw new SiteQueryError(`Unknown status: ${status}`);
  const sinceRaw = one("since");
  const since = sinceRaw ? Number(sinceRaw) : null;
  if (since !== null && (!Number.isInteger(since) || since < 1990 || since > 2100)) throw new SiteQueryError("Start year must be between 1990 and 2100.");
  const topic = one("topic").trim() || null;
  if (topic && !/^[a-z0-9-]{1,40}$/.test(topic)) throw new SiteQueryError("Unknown topic.");
  return { condition, terms, countries: [...new Set(countries)], types: [...new Set(typesRaw)] as SiteQuery["types"], status, since, topic };
}

const quoteArea = (v: string) => `"${v.replace(/"/g, "")}"`;

/** The registry's search language (AND, brackets, quotes) typed by the user is passed on as it is. */
export const ctgovSyntax = (c: string) => /["()[\]]|\b(AND|OR|NOT)\b/.test(c);
/** The names a search looks for: all of the disease's, so that "FNAIT" and its full name find the same studies. */
export const namesOf = (q: SiteQuery): string[] => (q.names?.length ? q.names : [q.condition]);
/** The search with all names of its disease; one written in a registry's own language stays as it is. */
export const withNames = (q: SiteQuery, groups: string[][]): SiteQuery => ({ ...q, names: ctgovSyntax(q.condition) ? [q.condition] : diseaseNames(q.condition, groups) });
/** The condition in all its names and spellings. */
export function ctgovCondition(condition: string | string[]): string {
  const all = [condition].flat();
  // The full name always: the registry's synonyms belong to it (`ctgovOwnWords`).
  const names = ctgovSyntax(all[0]) ? all : [...new Set([all[0], ...shortestNames(all)].flatMap(spellings))];
  return names.length > 1 ? names.map((n) => `(${n})`).join(" OR ") : names[0];
}
/**
 * The same, asked of the words the study's own team wrote (conditions, titles, keywords), with the registry's synonyms: its plain
 * condition search also uses headings a program assigned, which file PD-1 cancer trials under Parkinson's disease. A synonym
 * counts only when the registry finds it for every full name of the disease: for one name alone it is too broad (hand eczema for
 * "atopic dermatitis" but not for "atopic eczema", neonatal thrombocytopenia of any cause for the alloimmune one; December 2026).
 */
export function ctgovOwnWords(condition: string | string[]): string | null {
  const all = [condition].flat();
  if (ctgovSyntax(all[0])) return null;
  const full = all.filter((n) => !isShortForm(n));
  const said = (full.length ? full : all).filter((n, i, l) => !l.slice(0, i).some((o) => spellings(o).some((x) => x.toLowerCase() === n.toLowerCase()))).map((name) => spellings(name).flatMap((n) => ["Condition", "BriefTitle", "OfficialTitle", "Keyword"].map((a) => `AREA[${a}]"${n}"`)).join(" OR "));
  return said.length > 1 ? said.map((x) => `(${x})`).join(" AND ") : said[0];
}
/** Whether a study found is about the disease: in its own words (`own`: the registry finds it there), and not only as "non-…". */
export function ctgovNames(s: CtStudy, condition: string | string[], own: boolean): boolean {
  const { identificationModule: i, conditionsModule: c } = s.protocolSection;
  const n = naming([condition].flat(), [i.briefTitle, i.officialTitle, ...(c?.conditions ?? []), ...(c?.keywords ?? [])].filter(Boolean).join(" | "));
  return n === "named" || (own && n === "unnamed");
}

/** The ClinicalTrials.gov API v2 query parameters for a search (without paging). */
export function ctgovParams(q: SiteQuery): URLSearchParams {
  const p = new URLSearchParams();
  p.set("query.cond", ctgovCondition(namesOf(q)));
  if (q.terms) p.set("query.term", q.terms);
  const advanced: string[] = [];
  if (q.countries.length)
    advanced.push(`(${q.countries.map((c) => `AREA[LocationCountry]${quoteArea(QUERY_NAME[c] ?? c)}`).join(" OR ")})`);
  if (q.types.length === 1) advanced.push(`AREA[StudyType]${q.types[0]}`);
  if (q.since) advanced.push(`AREA[StartDate]RANGE[${q.since}-01-01,MAX]`);
  if (advanced.length) p.set("filter.advanced", advanced.join(" AND "));
  const st = STATUS_SETS[q.status].values;
  if (st.length) p.set("filter.overallStatus", st.join("|"));
  p.set("fields", CTGOV_FIELDS.join(","));
  return p;
}

/** The same search on the ClinicalTrials.gov website, for the team to check. */
export function ctgovSearchUrl(q: SiteQuery): string {
  const p = new URLSearchParams();
  p.set("cond", q.condition);
  if (q.terms) p.set("term", q.terms);
  if (q.countries.length === 1) p.set("country", QUERY_NAME[q.countries[0]] ?? q.countries[0]);
  return `https://clinicaltrials.gov/search?${p.toString()}`;
}

// ---------- study records ----------

export interface CtLocation {
  facility?: string;
  city?: string;
  country?: string;
  status?: string;
  geoPoint?: { lat: number; lon: number };
}
export interface CtStudy {
  protocolSection: {
    identificationModule: { nctId: string; briefTitle?: string; officialTitle?: string; secondaryIdInfos?: { id?: string }[] };
    /** Read to check that the study names the disease (`ctgovNames`), then dropped. */
    conditionsModule?: { conditions?: string[]; keywords?: string[] };
    statusModule?: { overallStatus?: string; startDateStruct?: { date?: string }; lastUpdatePostDateStruct?: { date?: string } };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string; class?: string } };
    designModule?: { studyType?: string; phases?: string[]; patientRegistry?: boolean; enrollmentInfo?: { count?: number; type?: string } };
    contactsLocationsModule?: { locations?: CtLocation[] };
    referencesModule?: { references?: { pmid?: string; type?: string }[] };
  };
}

/** Where contact details begin in a name: "Tel.: 0202/…", "E-Mail: …", an address of the web or of a mailbox, a telephone number (not a date). */
const CONTACT = /(?<![\p{L}\p{N}])((telefon\p{L}*|tel|phone|fax|e-?mail|handy)(?=\s*[.:]{1,2}\s*[(+\d:]|\s*:|\s*[(+]?\d{2}|ische?\s)|telefonische\s|(https?:\/\/|www\.)|[\w.+-]+@[\w-]+\.\w|(?!\d\d?\.\d\d?\.\d{4})(\+\d|\(?0\d)[\d /().-]{7,}\d)/iu;
const ORG_WORD = /clini|klini|hosp|hôp|ospedal|praxis|practice|universi|institut|cent(er|re)|zentrum|centro|gmbh|e\.\s?v\.|depart|abteilung|service|residenz|pflege|foundation|stiftung/i;
/**
 * An organisation's name without the contact details a few registry records carry in it (73 of 83,908 names read on 2 January
 * 2027): the hub never keeps or shows telephone numbers, email or web addresses. What is then only a person, or only points to a
 * website, is no name.
 */
export function withoutContacts(name: string): string {
  const at = name.search(CONTACT);
  if (at < 0) return name;
  const rest = name.slice(0, at).replace(/[\s,;:/'"„“(–-]+$/u, (m) => (/["“]/.test(m) ? m.match(/["“]/)![0] : ""));
  if (/\b(please see|siehe|unter|see)$/i.test(rest)) return "";
  return /\b(professor|prof|dr|herr|frau|mrs?|ms)\b/i.test(rest) && !ORG_WORD.test(rest) ? "" : rest;
}

/** A site number at the end of a name: "( Site 1201)", "/ID# 268473", "- Site 12". */
const ID_TAIL = /\s*(\(\s*site\s*[#:]?\s*[\w.-]*\d[\w.-]*\s*\)|\/\s*id\s*#?\s*\d+|[-,]\s*site\s*#?\s*\d+)\s*$/i;
/** The facility name as registered, without a trailing site number (kept the same for grouping and display). */
export const cleanFacility = (facility: string) =>
  facility
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .trim()
    .replace(/^"+|"+$/g, "")
    .replace(/^\d+(\.\d+){2,}\s+/, "")
    .replace(ID_TAIL, "")
    .trim();

/** What may follow a generic label: a site number or code, or a city of at most two words. */
const TAIL = String.raw`(\s*[-#:.,(/]*\s*(number|no\.?|id|reference|ref\.?)?\s*[:#]?\s*[A-Z]{0,4}[\d.\-/#]*\d[\d.\-]*\)?|\s+-\s+[\p{L}'-]+(\s[\p{L}'-]+)?)?`;
/**
 * Sponsor placeholders that do not name an institution: the whole name is a generic label, at most
 * three leading words (usually the sponsor) and a site number. "German Cancer Research Center" or
 * "SIRN investigational trial site Johannes Gutenberg Universität" name an institution and are kept.
 */
const PLACEHOLDER_RES = [
  new RegExp(String.raw`^([\p{L}\p{N}&.'-]+\s+){0,3}(investigative|investigational|investigator|research|clinical( research| study| trial)?|study|trial|recruiting)\s+(trial\s+)?(s?site|sites|location)${TAIL}$`, "iu"),
  new RegExp(String.raw`^([\p{L}\p{N}&.'-]+\s+){0,3}(investigative|investigational|clinical study|clinical trial|study|trial)\s+(center|centre)s?${TAIL}$`, "iu"),
  new RegExp(String.raw`^(site|sites|centre|center|practice|private practice|hospital|clinic|local institution|investigator)${TAIL}$`, "iu"),
  /^site\s+(reference|ref\.?|number|no\.?|id)\b/i,
  /for additional information/i,
  /^multiple (sites|locations|centres|centers)\b/i,
  /^(tbc|tba|tbd|n\/?a|none|unknown|various|-+|\.+)$/i,
  /\bregist(er|ry) co-?ordinator\b/i,
  /^[A-Z]{2,6}\s*\d{1,6}$/,
  // A study's code and a site's ("Ps0009 205", "N01266 209"), a country's ("USA04-0", "DE-05").
  /^[A-Z]{1,3}\d{3,6}[\s-]+\d{2,6}$/i,
  /^[A-Z]{2,3}\d{0,2}-\d{1,4}$/,
  /^[\d\s#.:-]+$/,
];
export const isPlaceholder = (facility: string | undefined) => {
  const f = facility ? cleanFacility(facility) : "";
  return !f || PLACEHOLDER_RES.some((re) => re.test(f));
};

const LEGAL = /\b(aoer|koer|kdoer|ggmbh|gmbh|ag|e\s?v|inc|llc|ltd|plc|sa|sas|srl|spa|bv|nv|ab|oy|as|aps|kg|ug|stichting|s\.?l\.?|s\.?r\.?o\.?)\b/g;
/** A grouping key for a facility name: transliterated, lower case, no punctuation or legal suffixes. */
/**
 * Results of `normaliseName` kept per input (it is pure and called for the same names thousands of times
 * per search: about 1.6 s of CPU for a two-country lung cancer search, many times that on a small server).
 * Cleared when it grows past a bound, so memory stays small.
 */
const NAME_CACHE = new Map<string, string>();
export function normaliseName(name: string): string {
  const hit = NAME_CACHE.get(name);
  if (hit !== undefined) return hit;
  if (NAME_CACHE.size >= 50_000) NAME_CACHE.clear();
  const out = normaliseNameUncached(name);
  NAME_CACHE.set(name, out);
  return out;
}
/** Letters without an accent to drop: without this, "Wrocław" became "wroc aw" and was another city than "Wroclaw". */
const LETTERS: Record<string, string> = { ł: "l", Ł: "l", ø: "o", Ø: "o", đ: "d", Đ: "d", ı: "i", æ: "ae", Æ: "ae", œ: "oe", Œ: "oe", ð: "d", þ: "th" };
function normaliseNameUncached(name: string): string {
  return name
    .replace(/[łŁøØđĐıæÆœŒðþ]/g, (c) => LETTERS[c])
    .replace(/[äÄ]/g, "ae")
    .replace(/[öÖ]/g, "oe")
    .replace(/[üÜ]/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(LEGAL, " ")
    .replace(/\s+/g, " ")
    .trim();
}
/** A city key: as the name key, without a bracketed addition ("Halle (Saale)" = "Halle"). */
/**
 * A registry's city without the postcode some records carry: "GE Rotterdam" (the letters of a Dutch
 * postcode, "3015 GE Rotterdam"), "3015 GE Rotterdam", "81675 München", "D-81675 München", "00-927 Warszawa",
 * "Paris Cedex 13", "Lyon 69008". Other cities are returned as they are.
 */
export function cleanCity(city: string, country?: string): string {
  let c = city.trim().replace(/\s+/g, " ");
  c = c.replace(/^\d{4}\s?[A-Z]{2}\s+(?=\p{L})/u, "");
  if (country && /netherlands/i.test(country)) c = c.replace(/^[A-Z]{2}\s+(?=\p{Lu}\p{Ll})/u, "");
  c = c
    .replace(/^(?:[A-Z]{1,2}-)?\d{4,6}\s+(?=\p{L})/u, "")
    .replace(/^\d{2}-\d{3}\s+(?=\p{L})/u, "")
    .replace(/\s+cedex(?:\s+\d{1,2})?$/i, "")
    .replace(/\s+\d{4,6}$/, "")
    .trim();
  return c || city.trim();
}
const cityKey = (c: string | undefined) => normaliseName((c ?? "").replace(/\(.*?\)/g, " "));

/**
 * A name that starts with its own city ("Caen - CHU", "Lyon - Centre Léon Bérard"), as some sponsors
 * register sites: the name without the city, for grouping. Only when the part before the dash is the city and
 * nothing else ("Springfield Clinic - The Cancer Center" keeps its name). Other names are returned as they are.
 */
export function withoutCityPrefix(facility: string, city: string | undefined): string {
  const m = facility.match(/^(.+?)\s+[-–]\s+(.+)$/);
  if (!m || !city) return facility;
  const [before, place] = [cityNorm(m[1]), cityNorm(city)];
  return before && (place === before || place.startsWith(`${before} `)) ? m[2].trim() : facility;
}

// ---------- alias list (content/sites/aliases.yaml): spellings of one institution ----------

/** One institution in the alias list, as the YAML gives it. */
export interface SiteAliasDef {
  name: string;
  country: string;
  city: string;
  city_spellings?: string[];
  /** ROR id without the https://ror.org/ prefix. */
  ror?: string;
  spellings: string[];
}
/** What a site record takes from the alias list. */
export interface SiteAliasHit {
  id: string;
  name: string;
  city: string;
  ror?: string;
}
export type AliasLookup = (name: string, city: string | undefined, country: string | undefined) => SiteAliasHit | undefined;

/** The alias list's matching key: the grouping key, with "ae"/"a" (and oe, ue) and "Addenbrooke's"/"Addenbrookes" alike. */
const aliasKey = (s: string) =>
  normaliseName(s)
    .replace(/([aou])e/g, "$1")
    .replace(/ s(?= |$)/g, "s");

/**
 * Builds the alias lookup. A name matches an entry in the same country and city (or one of its city
 * spellings) when it equals the entry's name or a spelling, or starts with a spelling that ends in "*";
 * the longest match wins. Throws when two entries claim the same spelling in the same city, or share
 * a ROR id, so content:validate can report it.
 */
export function aliasIndex(defs: SiteAliasDef[]): AliasLookup {
  type Entry = { hit: SiteAliasHit; country: string; cities: string[]; exact: Set<string>; prefixes: string[] };
  const entries: Entry[] = defs.map((d) => {
    const exact = new Set<string>([aliasKey(d.name)]);
    const prefixes: string[] = [];
    for (const s of d.spellings) {
      if (s.trim().endsWith("*")) prefixes.push(aliasKey(s.replace(/\*\s*$/, "")));
      else exact.add(aliasKey(s));
    }
    return {
      hit: { id: normaliseName(d.name).replace(/ /g, "-"), name: d.name, city: d.city, ...(d.ror ? { ror: d.ror } : {}) },
      country: countryNorm(d.country),
      cities: [d.city, ...(d.city_spellings ?? [])],
      exact,
      prefixes: prefixes.filter(Boolean),
    };
  });
  const rors = new Map<string, string>();
  for (const e of entries) {
    if (e.hit.ror) {
      if (rors.has(e.hit.ror)) throw new Error(`ROR id ${e.hit.ror} is given to both "${rors.get(e.hit.ror)}" and "${e.hit.name}"`);
      rors.set(e.hit.ror, e.hit.name);
    }
  }
  const ids = new Set<string>();
  for (const e of entries) {
    if (ids.has(e.hit.id)) throw new Error(`"${e.hit.name}" is listed twice`);
    ids.add(e.hit.id);
  }
  for (let i = 0; i < entries.length; i++)
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.country !== b.country || !a.cities.some((x) => b.cities.some((y) => sameCity(x, y)))) continue;
      const shared = [...a.exact].filter((k) => b.exact.has(k)).concat(a.prefixes.filter((p) => b.prefixes.includes(p)));
      if (shared.length) throw new Error(`"${a.hit.name}" and "${b.hit.name}" both claim "${shared[0]}"`);
    }
  return (name, city, country) => {
    if (!country) return undefined;
    const c = countryNorm(country);
    const k = aliasKey(name);
    let best: { score: number; hit: SiteAliasHit } | undefined;
    for (const e of entries) {
      if (e.country !== c || !e.cities.some((x) => sameCity(city ?? "", x))) continue;
      const score = e.exact.has(k) ? Number.MAX_SAFE_INTEGER : Math.max(-1, ...e.prefixes.filter((p) => k === p || k.startsWith(`${p} `)).map((p) => p.length));
      if (score >= 0 && (!best || score > best.score)) best = { score, hit: e.hit };
    }
    return best?.hit;
  };
}

// ---------- one study shape for both registries ----------

/** A site in a study record, from either registry. */
export interface RegSite {
  name?: string;
  city?: string;
  country?: string;
  /** Status as the registry words it. */
  status: string;
  recruiting: boolean;
  /** ClinicalTrials.gov gives a status per site; CTIS per country; ISRCTN per study. */
  scope: StatusScope;
  registry: Registry;
  geo?: { lat: number; lon: number };
}

export interface RegStudy {
  /** NCT number when there is one, otherwise the EU CT number: one study, one key. */
  key: string;
  nctId?: string;
  euCt?: string;
  isrctn?: string;
  drks?: string;
  registries: Registry[];
  /** Used for matching and topics; shown only when `titleHidden` is not set (see `shownTitle`). */
  title: string;
  /** A DRKS entry not under CC BY 4.0 (registered by 2024 and last updated before 2025): its title is not shown. */
  titleHidden?: boolean;
  type: string;
  patientRegistry: boolean;
  phase: string;
  status: string;
  /** YYYY-MM or YYYY-MM-DD. */
  start: string;
  sponsor: string;
  sponsorClass: string;
  sites: RegSite[];
  /** The countries its record gives where it names no institution (DRKS): such a study is listed too, without sites. */
  covers?: string[];
  /** Papers the trial's record lists by PubMed number; missing for registries that do not give them (never "none"). */
  papers?: TrialPaper[];
  /** How many people it has or plans, by the registries that say so. */
  participants?: StudyPeople[];
}

/** The number of participants a registry gives for a study: of the whole study, all countries together, never per site. */
export interface StudyPeople {
  n: number;
  /** "actual": they took part; "planned": the target; "" when the registry does not say which. */
  as: "actual" | "planned" | "";
  registry: Registry;
  /** Only the EU and EEA part is known (a CTIS record without its number for the rest of the world). */
  euOnly?: true;
}
/** One registry's number as a list, empty when there is none: 9999, 99999999 ... stand for "unknown", and a target of 0 is none. */
export function peopleOf(registry: Registry, n: unknown, as: StudyPeople["as"], euOnly = false): StudyPeople[] {
  const v = typeof n === "string" && /^\d+$/.test(n.trim()) ? Number(n) : n;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || (v === 0 && as !== "actual") || /^9{4,}$/.test(String(v))) return [];
  return [{ n: v, as, registry, ...(euOnly ? { euOnly: true as const } : {}) }];
}
/** The number shown: ClinicalTrials.gov's, else CTIS's, ISRCTN's, DRKS's; the whole study's before a part of it. */
export function studyPeople(st: { participants?: StudyPeople[] }): StudyPeople | undefined {
  const all = [...(st.participants ?? [])].sort((a, b) => Number(!!a.euOnly) - Number(!!b.euOnly) || REGISTRY_ORDER.indexOf(a.registry) - REGISTRY_ORDER.indexOf(b.registry));
  return all[0];
}
/** "actual", "planned", "planned, EU and EEA only". */
export const peopleKind = (p: StudyPeople) => [p.as, p.euOnly ? "EU and EEA only" : ""].filter(Boolean).join(", ");
/**
 * What ties a paper to a study on ClinicalTrials.gov: "named", the paper gives the study's number in PubMed (the registry
 * links these itself); "sponsor", the sponsor entered it as a results paper, which is sometimes earlier work of others;
 * "background", reading the record cites.
 */
export type TrialPaperKind = "named" | "sponsor" | "background";
export const PAPER_KINDS: TrialPaperKind[] = ["named", "sponsor", "background"];
/** A paper ClinicalTrials.gov lists on a trial, by its PubMed number. */
export interface TrialPaper {
  pmid: string;
  kind: TrialPaperKind;
}
export function trialPapers(refs: { pmid?: string; type?: string }[] | undefined): TrialPaper[] {
  const out = new Map<string, TrialPaper>();
  for (const r of refs ?? []) {
    if (!r.pmid || !/^\d{1,9}$/.test(r.pmid)) continue;
    const kind = r.type === "DERIVED" ? "named" : r.type === "RESULT" ? "sponsor" : "background";
    const had = out.get(r.pmid);
    if (!had || PAPER_KINDS.indexOf(kind) < PAPER_KINDS.indexOf(had.kind)) out.set(r.pmid, { pmid: r.pmid, kind });
  }
  return [...out.values()];
}

const CTGOV_STATUS: Record<string, string> = {
  RECRUITING: "Recruiting",
  NOT_YET_RECRUITING: "Not yet recruiting",
  ACTIVE_NOT_RECRUITING: "Active, not recruiting",
  ENROLLING_BY_INVITATION: "Enrolling by invitation",
  COMPLETED: "Completed",
  TERMINATED: "Terminated",
  WITHDRAWN: "Withdrawn",
  SUSPENDED: "Suspended",
  UNKNOWN: "Unknown",
};
const ctgovStatus = (s: string | undefined) => (s ? (CTGOV_STATUS[s] ?? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ")) : "");
const ctgovPhase = (ps: string[] | undefined) =>
  (ps ?? [])
    .filter((p) => p !== "NA")
    .map((p) => p.replace("EARLY_PHASE", "Early phase ").replace("PHASE", "Phase "))
    .join("/");

/** Other registries' numbers in ClinicalTrials.gov's secondary ids ("DRKS-ID: DRKS00012345", "EU-CT No: 2022-501058-12-00"). */
export function secondaryRegistryIds(ids: (string | undefined)[]): { drks?: string; euCt?: string; isrctn?: string } {
  const text = ids.filter(Boolean).join(" ");
  const drks = text.match(/DRKS[\s:-]*(?:ID)?[\s:-]*(?:DRKS)?\s*(\d{8})\b/i)?.[1];
  const euCt = text.match(/\b(20\d{2}-5\d{5}-\d{2}-\d{2})\b/)?.[1];
  const isrctn = text.match(/\bISRCTN\s*(\d{8})\b/i)?.[1];
  return { ...(drks ? { drks: `DRKS${drks}` } : {}), ...(euCt ? { euCt } : {}), ...(isrctn ? { isrctn: `ISRCTN${isrctn}` } : {}) };
}

export function fromCtgov(s: CtStudy): RegStudy {
  const ps = s.protocolSection;
  const nctId = ps.identificationModule.nctId;
  return {
    key: nctId,
    nctId,
    ...secondaryRegistryIds((ps.identificationModule.secondaryIdInfos ?? []).map((x) => x.id)),
    registries: ["ctgov"],
    title: ps.identificationModule.briefTitle ?? "",
    type: ps.designModule?.studyType ?? "",
    patientRegistry: !!ps.designModule?.patientRegistry,
    phase: ctgovPhase(ps.designModule?.phases),
    status: ctgovStatus(ps.statusModule?.overallStatus),
    start: ps.statusModule?.startDateStruct?.date ?? "",
    sponsor: withoutContacts(ps.sponsorCollaboratorsModule?.leadSponsor?.name ?? ""),
    sponsorClass: ps.sponsorCollaboratorsModule?.leadSponsor?.class ?? "",
    sites: (ps.contactsLocationsModule?.locations ?? []).map((l) => ({
      name: l.facility && withoutContacts(l.facility),
      city: l.city,
      country: l.country,
      status: ctgovStatus(l.status),
      recruiting: l.status === "RECRUITING",
      scope: "site",
      registry: "ctgov",
      geo: l.geoPoint ? { lat: l.geoPoint.lat, lon: l.geoPoint.lon } : undefined,
    })),
    papers: trialPapers(ps.referencesModule?.references),
    participants: peopleOf("ctgov", ps.designModule?.enrollmentInfo?.count, ps.designModule?.enrollmentInfo?.type === "ACTUAL" ? "actual" : ps.designModule?.enrollmentInfo?.type === "ESTIMATED" ? "planned" : ""),
  };
}

// ---------- EU CTIS (euclinicaltrials.eu) ----------

/** CTIS public status codes, as the CTIS search page names them. */
export const CTIS_STATUS: Record<number, string> = {
  1: "Under evaluation",
  2: "Authorised, recruitment pending",
  3: "Authorised, recruiting",
  4: "Ongoing, recruiting",
  5: "Ongoing, recruitment ended",
  6: "Temporarily halted",
  7: "Suspended",
  8: "Ended",
  9: "Expired",
  10: "Revoked",
  11: "Not authorised",
  12: "Cancelled",
};
const CTIS_RECRUITING = new Set([3, 4]);

/** A row of the CTIS search result (only the fields the tool reads). */
export interface CtisSearchRow {
  ctNumber: string;
  ctStatus?: number;
  ctTitle?: string;
  shortTitle?: string;
  /** The condition as the sponsor wrote it. */
  conditions?: string;
  /** "Germany:5": a member state and the trial's status code there. */
  trialCountries?: string[];
  trialPhase?: string;
  decisionDateOverall?: string;
  /** The number of participants planned in the EU and EEA. */
  totalNumberEnrolled?: string | number;
}

/**
 * The parts of a CTIS trial record the tool reads. The record also names investigators with their
 * contact details; those fields are never read, kept or shown.
 */
export interface CtisTrial {
  ctNumber: string;
  authorizedApplication?: {
    authorizedPartI?: {
      trialDetails?: {
        clinicalTrialIdentifiers?: { secondaryIdentifyingNumbers?: { nctNumber?: { number?: string } | null } };
        trialInformation?: { trialDuration?: { estimatedRecruitmentStartDate?: string } };
      };
      sponsors?: { primary?: boolean; isCommercial?: boolean; organisation?: { name?: string; type?: string } }[];
      /** Participants planned in the rest of the world. */
      rowSubjectCount?: number;
    };
    authorizedPartsII?: {
      trialSites?: { organisationAddressInfo?: { organisation?: { name?: string }; address?: { city?: string; countryName?: string } } }[];
    }[];
  };
  events?: { trialEvents?: { events?: { notificationType?: string; date?: string }[] }[] };
}

/** Status code per member state from a search row. */
export function ctisCountryStatus(row: CtisSearchRow): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of row.trialCountries ?? []) {
    const i = c.lastIndexOf(":");
    if (i > 0) m.set(c.slice(0, i), Number(c.slice(i + 1)));
  }
  return m;
}

/** dd/mm/yyyy (CTIS search rows) to yyyy-mm-dd. */
const dmy = (d: string | undefined) => (d && /^\d{2}\/\d{2}\/\d{4}$/.test(d) ? `${d.slice(6)}-${d.slice(3, 5)}-${d.slice(0, 2)}` : "");

/** The earliest "start of trial" notice in any member state, else the estimated recruitment start, else the authorisation date. */
export function ctisStart(row: CtisSearchRow, t: CtisTrial): string {
  const starts = (t.events?.trialEvents ?? [])
    .flatMap((e) => e.events ?? [])
    .filter((e) => e.notificationType === "START_OF_TRIAL" && e.date)
    .map((e) => e.date!.slice(0, 10))
    .sort();
  return starts[0] ?? t.authorizedApplication?.authorizedPartI?.trialDetails?.trialInformation?.trialDuration?.estimatedRecruitmentStartDate ?? dmy(row.decisionDateOverall);
}

const NCT_RE = /^NCT\d{8}$/;

/** A trial record cut to the parts the tool reads (a full one is about 250 KB, with people and documents): what is kept between searches. */
export function compactCtis(t: CtisTrial): CtisTrial {
  const p1 = t.authorizedApplication?.authorizedPartI;
  const nct = p1?.trialDetails?.clinicalTrialIdentifiers?.secondaryIdentifyingNumbers?.nctNumber?.number;
  const starting = p1?.trialDetails?.trialInformation?.trialDuration?.estimatedRecruitmentStartDate;
  const starts = (t.events?.trialEvents ?? []).flatMap((e) => e.events ?? []).filter((e) => e.notificationType === "START_OF_TRIAL" && e.date);
  return {
    ctNumber: t.ctNumber,
    authorizedApplication: {
      authorizedPartI: {
        trialDetails: {
          ...(nct ? { clinicalTrialIdentifiers: { secondaryIdentifyingNumbers: { nctNumber: { number: nct } } } } : {}),
          ...(starting ? { trialInformation: { trialDuration: { estimatedRecruitmentStartDate: starting } } } : {}),
        },
        sponsors: p1?.sponsors?.map((s) => ({ primary: s.primary, isCommercial: s.isCommercial, organisation: { name: s.organisation?.name, type: s.organisation?.type } })),
        ...(typeof p1?.rowSubjectCount === "number" ? { rowSubjectCount: p1.rowSubjectCount } : {}),
      },
      authorizedPartsII: (t.authorizedApplication?.authorizedPartsII ?? []).map((part) => ({
        trialSites: (part.trialSites ?? []).map(({ organisationAddressInfo: o }) => ({
          organisationAddressInfo: { organisation: { name: o?.organisation?.name }, address: { city: o?.address?.city, countryName: o?.address?.countryName } },
        })),
      })),
    },
    ...(starts.length ? { events: { trialEvents: [{ events: starts.map((e) => ({ notificationType: e.notificationType, date: e.date })) }] } } : {}),
  };
}

/** CTIS gives two planned numbers: for the EU and EEA (in its search) and for the rest of the world (in the trial's record). */
function ctisPeople(row: CtisSearchRow, elsewhere: number | undefined): StudyPeople[] {
  const eu = peopleOf("ctis", row.totalNumberEnrolled, "planned");
  if (!eu.length) return [];
  return elsewhere === undefined ? [{ ...eu[0], euOnly: true }] : peopleOf("ctis", eu[0].n + Math.max(0, elsewhere), "planned");
}

export function fromCtis(row: CtisSearchRow, t: CtisTrial): RegStudy {
  const p1 = t.authorizedApplication?.authorizedPartI;
  const nct = p1?.trialDetails?.clinicalTrialIdentifiers?.secondaryIdentifyingNumbers?.nctNumber?.number?.trim().toUpperCase();
  const nctId = nct && NCT_RE.test(nct) ? nct : undefined;
  const sponsor = p1?.sponsors?.find((x) => x.primary) ?? p1?.sponsors?.[0];
  const countryStatus = ctisCountryStatus(row);
  const sites: RegSite[] = (t.authorizedApplication?.authorizedPartsII ?? []).flatMap((part) =>
    (part.trialSites ?? []).map((ts) => {
      const country = ts.organisationAddressInfo?.address?.countryName;
      const code = country ? countryStatus.get(country) : undefined;
      return {
        name: ts.organisationAddressInfo?.organisation?.name && withoutContacts(ts.organisationAddressInfo.organisation.name),
        city: ts.organisationAddressInfo?.address?.city,
        country,
        status: code ? (CTIS_STATUS[code] ?? "") : "",
        recruiting: code !== undefined && CTIS_RECRUITING.has(code),
        scope: "country" as const,
        registry: "ctis" as const,
      };
    }),
  );
  return {
    key: nctId ?? t.ctNumber,
    nctId,
    euCt: t.ctNumber,
    registries: ["ctis"],
    title: row.ctTitle ?? "",
    type: "INTERVENTIONAL",
    patientRegistry: false,
    phase: row.trialPhase ?? "",
    status: row.ctStatus ? (CTIS_STATUS[row.ctStatus] ?? "") : "",
    start: ctisStart(row, t),
    sponsor: withoutContacts(sponsor?.organisation?.name ?? ""),
    sponsorClass: sponsor?.isCommercial || sponsor?.organisation?.type === "Pharmaceutical company" ? "INDUSTRY" : "OTHER",
    sites,
    participants: ctisPeople(row, p1?.rowSubjectCount),
  };
}

/** Whether a row of CTIS's search is about the disease: CTIS finds the words of a name anywhere, "non-small cell" for "small cell" too. */
export function ctisNames(row: CtisSearchRow, condition: string | string[]): boolean {
  const n = ctisNaming(row, condition);
  return n === "named" || (n === "unnamed" && !row.conditions);
}
/** A condition typed over several lines is one statement where the next line goes on in small letters ("heart\nfailure"). */
const ctisNaming = (row: CtisSearchRow, condition: string | string[]) => naming([condition].flat(), `${(row.ctTitle ?? "").replace(/\s+/g, " ")} | ${row.shortTitle ?? ""} | ${(row.conditions ?? "").replace(/[ \t]*\r?\n[ \t]*(?=[a-z])/g, " ")}`);
/** Whether the title or condition itself says so: asked of trials that CTIS found by their whole record. */
export const ctisNamed = (row: CtisSearchRow, condition: string | string[]) => ctisNaming(row, condition) === "named";
/** Whether a CTIS search row fits the search (countries, status, start year is checked later). */
export function ctisRowMatches(row: CtisSearchRow, q: SiteQuery): boolean {
  const st = STATUS_SETS[q.status].ctis as readonly number[];
  if (st.length && !st.includes(row.ctStatus ?? 0)) return false;
  if (!q.countries.length) return true;
  return [...ctisCountryStatus(row).keys()].some((c) => q.countries.includes(c));
}

/**
 * One list of studies from all registries: records that share an NCT number are the same study (CTIS
 * and ISRCTN record it), so their sites join one study and it counts once.
 */
/**
 * One study, one record: records that share a registry number (NCT, EU CT, ISRCTN or DRKS, as any of
 * them records the others) are merged; their sites join. A visible title wins over a hidden one.
 */
export function mergeStudies(...lists: RegStudy[][]): RegStudy[] {
  const out: RegStudy[] = [];
  const ids = (st: RegStudy) => [st.nctId, st.euCt, st.isrctn, st.drks].filter((x): x is string => !!x);
  const byId = new Map<string, RegStudy[]>();
  const remember = (st: RegStudy) => {
    for (const i of ids(st)) if (!byId.get(i)?.includes(st)) byId.set(i, [...(byId.get(i) ?? []), st]);
  };
  for (const list of lists)
    for (const st of list) {
      // Two NCT numbers are two trials, also when they share an EU CT number (a programme's phases, a platform's parts).
      const match = ids(st)
        .flatMap((i) => byId.get(i) ?? [])
        .find((m) => !m.nctId || !st.nctId || m.nctId === st.nctId);
      if (match) {
        match.nctId ??= st.nctId;
        match.euCt ??= st.euCt;
        match.isrctn ??= st.isrctn;
        match.drks ??= st.drks;
        if (match.titleHidden && !st.titleHidden) {
          match.title = st.title;
          delete match.titleHidden;
        }
        match.registries = REGISTRY_ORDER.filter((r) => match.registries.includes(r) || st.registries.includes(r));
        match.sites.push(...st.sites);
        if (st.covers) match.covers = [...new Set([...(match.covers ?? []), ...st.covers])];
        if (st.participants?.length) match.participants = [...(match.participants ?? []), ...st.participants.filter((p) => !match.participants?.some((x) => x.registry === p.registry))];
        if (st.papers) match.papers = [...(match.papers ?? []), ...st.papers.filter((p) => !match.papers?.some((x) => x.pmid === p.pmid))];
        remember(match);
        // CTIS lists every trial that has its number.
        if (st.registries.includes("ctis") && st.euCt)
          for (const m of byId.get(st.euCt) ?? []) if (!m.registries.includes("ctis")) m.registries = REGISTRY_ORDER.filter((r) => r === "ctis" || m.registries.includes(r));
      } else {
        const copy = { ...st, sites: [...st.sites], registries: [...st.registries] };
        out.push(copy);
        remember(copy);
      }
    }
  return out;
}

/** What the page and the CSVs show as a study's title. */
export const HIDDEN_TITLE = "Title not shown (DRKS entry from before 2025; open it in DRKS)";
export const shownTitle = (st: { title: string; titleHidden?: boolean }) => (st.titleHidden ? HIDDEN_TITLE : st.title);

/** A study's number in one registry: a link to the registry's page, or plain text with the reason when no page can be relied on. */
export interface StudyLink {
  label: string;
  href?: string;
  note?: string;
}

/**
 * A study's registry numbers as links to each registry's own page. CTIS publishes only some trials: an EU CT number
 * that another registry names (ClinicalTrials.gov, ISRCTN or DRKS record them) can open an empty CTIS page, so it is
 * linked only when the trial was read from CTIS itself (`registries` includes "ctis"), and otherwise shown as text.
 */
/** An EU CT number after asking CTIS whether it publishes the trial (`ctisPublished`). */
export const ctisLinkFor = (euCt: string, published: boolean): StudyLink =>
  published
    ? { label: euCt, href: `https://euclinicaltrials.eu/ctis-public/view/${euCt}` }
    : { label: euCt, note: "EU CT number named in another registry's record. CTIS does not publish this trial (checked), so it is not linked." };

export const studyLinks = (s: { nctId?: string; euCt?: string; isrctn?: string; drks?: string; registries?: Registry[] }): StudyLink[] => [
  ...(s.nctId ? [{ label: s.nctId, href: `https://clinicaltrials.gov/study/${s.nctId}` }] : []),
  ...(s.euCt
    ? [
        !s.registries || s.registries.includes("ctis")
          ? { label: s.euCt, href: `https://euclinicaltrials.eu/ctis-public/view/${s.euCt}` }
          : { label: s.euCt, note: "EU CT number named in another registry's record. CTIS did not return this trial in the search, and CTIS publishes only some trials, so it is not linked." },
      ]
    : []),
  ...(s.isrctn ? [{ label: s.isrctn, href: `https://www.isrctn.com/${s.isrctn}` }] : []),
  ...(s.drks ? [{ label: s.drks, href: `https://drks.de/search/en/trial/${s.drks}` }] : []),
];

// ---------- grouping into institutions ----------

export interface SiteStudy extends Omit<RegStudy, "sites"> {
  /** The status at this site (ClinicalTrials.gov), in its country (CTIS) or of the study (ISRCTN). */
  siteStatus: string;
  scope: StatusScope;
  recruitingHere: boolean;
}

export interface Site {
  key: string;
  name: string;
  variants: string[];
  city: string;
  country: string;
  registries: Registry[];
  geo: { lat: number; lon: number } | null;
  /** The city's place, when the registry gives no coordinates or wrong ones (`cityPlace`). */
  cityGeo?: { lat: number; lon: number };
  studies: SiteStudy[];
  observational: number;
  interventional: number;
  recruitingHere: number;
  recentStarts: number;
  latestStart: string;
  sponsors: { name: string; n: number }[];
  industry: number;
  /** The ROR organisation this row was matched to, when the match passed every check. */
  ror?: RorMatch;
  /** The alias-list entry (content/sites/aliases.yaml) that combined this row's spellings. */
  alias?: SiteAliasHit;
  /** Real-world papers on the condition in OpenAlex (see `openalexSearch`); null when not counted. */
  papers?: number | null;
  openalexId?: string;
  /** Facts about the institution from Wikidata, linked through its ROR id. */
  wikidata?: WikidataFacts;
}

export interface UnnamedGroup {
  country: string;
  city: string;
  sponsor: string;
  records: number;
  studies: string[];
}

export interface SiteResult {
  studies: number;
  sites: Site[];
  /** Rows formed by the alias list, and how many spellings it combined into them. */
  aliased?: { rows: number; spellings: number };
  unnamed: UnnamedGroup[];
  siteRecords: number;
  unnamedRecords: number;
  byCountry: { country: string; sites: number; studies: number; unnamedRecords: number }[];
}

export type SiteSort = "studies" | "observational" | "recruiting" | "recent" | "cowrote" | "papers";
export const SORTS: Record<SiteSort, string> = {
  studies: "Most studies",
  observational: "Most observational studies",
  recruiting: "Most recruiting now",
  recent: "Most recent start",
  cowrote: "Most papers co-written",
  papers: "Most real-world papers",
};

type SiteAcc = Site & { names: Map<string, number>; regs: Set<Registry> };

function buildSite(
  key: string,
  nameCounts: Map<string, number>,
  city: string,
  country: string,
  regs: Set<Registry>,
  geo: Site["geo"],
  studies: SiteStudy[],
  recentFrom: number,
  ror?: RorMatch,
): Site {
  const names = [...nameCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const sponsorCount = new Map<string, number>();
  for (const st of studies) if (st.sponsor) sponsorCount.set(st.sponsor, (sponsorCount.get(st.sponsor) ?? 0) + 1);
  const sorted = [...studies].sort((a, b) => b.start.localeCompare(a.start));
  return {
    key,
    name: names[0][0],
    variants: names.slice(1).map((n) => n[0]),
    city,
    country,
    registries: REGISTRY_ORDER.filter((r) => regs.has(r)),
    geo,
    studies: sorted,
    observational: sorted.filter((x) => x.type === "OBSERVATIONAL").length,
    interventional: sorted.filter((x) => x.type === "INTERVENTIONAL").length,
    recruitingHere: sorted.filter((x) => x.recruitingHere).length,
    recentStarts: sorted.filter((x) => x.start && Number(x.start.slice(0, 4)) >= recentFrom).length,
    latestStart: sorted[0]?.start ?? "",
    sponsors: [...sponsorCount.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
    industry: sorted.filter((x) => x.sponsorClass === "INDUSTRY").length,
    ...(ror ? { ror } : {}),
  };
}

/** A row formed by the alias list shows the list's name; the registry spellings stay as variants. */
function withAliasName(s: Site): Site {
  if (!s.alias) return s;
  const all = [s.name, ...s.variants];
  const name = s.alias.name;
  return { ...s, name, variants: all.filter((n) => n !== name) };
}

function countrySummary(sites: Site[], unnamed: UnnamedGroup[]): SiteResult["byCountry"] {
  const countryNames = [...new Set([...sites.map((s) => s.country), ...unnamed.map((u) => u.country)])];
  return countryNames
    .map((country) => {
      const cs = sites.filter((s) => s.country === country);
      return {
        country,
        sites: cs.length,
        studies: new Set(cs.flatMap((s) => s.studies.map((x) => x.key))).size,
        unnamedRecords: unnamed.filter((u) => u.country === country).reduce((a, u) => a + u.records, 0),
      };
    })
    .sort((a, b) => b.sites - a.sites || a.country.localeCompare(b.country));
}

/**
 * Groups site records from the studies into institutions. Only locations in the selected countries
 * count (all countries when none is selected). `recentFrom` is the year from which a start counts as
 * recent. Records are grouped by name, city and country (city spellings such as "Roma" and "Rome"
 * alike, a leading city in the name dropped); names in the alias list join their institution.
 */
export function aggregateSites(studies: RegStudy[], countries: string[], recentFrom: number, aliases?: AliasLookup): SiteResult {
  const inScope = (c: string | undefined) => !!c && (countries.length === 0 || countries.includes(c));
  const sites = new Map<string, SiteAcc & { aliasHit?: SiteAliasHit }>();
  const unnamed = new Map<string, UnnamedGroup>();
  let siteRecords = 0;
  let unnamedRecords = 0;
  for (const s of studies) {
    const { sites: locs, ...base } = s;
    for (const l0 of locs) {
      if (!inScope(l0.country)) continue;
      const l = l0.city ? { ...l0, city: cleanCity(l0.city, l0.country) } : l0;
      siteRecords++;
      if (isPlaceholder(l.name)) {
        unnamedRecords++;
        const k = `${l.country}|${cityKey(l.city)}|${base.sponsor}`;
        const g = unnamed.get(k) ?? { country: l.country!, city: l.city ?? "", sponsor: base.sponsor || "Unknown sponsor", records: 0, studies: [] };
        g.records++;
        if (!g.studies.includes(base.key)) g.studies.push(base.key);
        unnamed.set(k, g);
        continue;
      }
      const facility = cleanFacility(l.name!);
      const bare = withoutCityPrefix(facility, l.city);
      const aliasHit = aliases?.(bare, l.city, l.country) ?? (bare !== facility ? aliases?.(facility, l.city, l.country) : undefined);
      const base0 = aliasHit ? `alias:${aliasHit.id}` : `${normaliseName(l.country!)}|${cityNorm(l.city ?? "")}|${normaliseName(bare)}`;
      // The same name in two cities called the same ("Mercy Medical Center, Springfield") stays two institutions. Only in the
      // United States and Canada: elsewhere registries' own coordinates are sometimes wrong ("Milan", "Roma").
      const namesakes = l.country === "United States" || l.country === "Canada";
      let key = base0;
      for (let i = 2; namesakes && !aliasHit && l.geo && sites.get(key)?.geo && distanceKm(sites.get(key)!.geo!, l.geo) > SAME_PLACE_KM; i++) key = `${base0}|${i}`;
      const site: SiteAcc & { aliasHit?: SiteAliasHit } =
        sites.get(key) ??
        ({
          key,
          name: "",
          variants: [],
          city: aliasHit?.city ?? l.city ?? "",
          ...(aliasHit ? { aliasHit } : {}),
          country: l.country!,
          registries: [],
          geo: null,
          studies: [],
          observational: 0,
          interventional: 0,
          recruitingHere: 0,
          recentStarts: 0,
          latestStart: "",
          sponsors: [],
          industry: 0,
          names: new Map(),
          regs: new Set(),
        } as SiteAcc);
      site.names.set(facility, (site.names.get(facility) ?? 0) + 1);
      site.regs.add(l.registry);
      if (!site.geo && l.geo) site.geo = l.geo;
      // One study can list an institution more than once (departments, or both registries): count it once.
      const existing = site.studies.find((x) => x.key === base.key);
      if (!existing) site.studies.push({ ...base, siteStatus: l.status, scope: l.scope, recruitingHere: l.recruiting });
      else {
        existing.recruitingHere ||= l.recruiting;
        // The site's own status is more precise than its country's, which is more precise than the study's.
        if (SCOPE_RANK[l.scope] > SCOPE_RANK[existing.scope]) Object.assign(existing, { siteStatus: l.status, scope: l.scope });
        else if (l.recruiting && existing.scope === l.scope) existing.siteStatus = l.status;
      }
      sites.set(key, site);
    }
  }
  const out: Site[] = [...sites.values()].map((s) => {
    const site = buildSite(s.key, s.names, s.city, s.country, s.regs, s.geo, s.studies, recentFrom);
    return s.aliasHit ? withAliasName({ ...site, alias: s.aliasHit }) : site;
  });
  const byCountry = countrySummary(out, [...unnamed.values()]);
  const aliasRows = [...sites.values()].filter((s) => s.aliasHit);
  return {
    studies: studies.length,
    sites: out,
    ...(aliasRows.length ? { aliased: { rows: aliasRows.length, spellings: aliasRows.reduce((a, s) => a + s.names.size, 0) } } : {}),
    unnamed: [...unnamed.values()].sort((a, b) => b.records - a.records || a.country.localeCompare(b.country)),
    siteRecords,
    unnamedRecords,
    byCountry,
  };
}

export function sortSites(sites: Site[], sort: SiteSort): Site[] {
  const by: Record<SiteSort, (s: Site) => number> = {
    studies: (s) => s.studies.length,
    observational: (s) => s.observational,
    recruiting: (s) => s.recruitingHere,
    recent: (s) => s.recentStarts,
    // The papers are read apart (publications.ts): the page and the CSV reorder by them.
    cowrote: () => 0,
    papers: (s) => s.papers ?? -1,
  };
  return [...sites].sort(
    (a, b) => by[sort](b) - by[sort](a) || b.latestStart.localeCompare(a.latestStart) || b.studies.length - a.studies.length || a.name.localeCompare(b.name),
  );
}

/** Filters of the institutions table (the search itself is `SiteQuery`): the page, its CSV and the map follow them. */
export interface SiteTableFilter {
  /** Words that must all appear in the name, another spelling, the ROR name or the city. */
  find: string;
  /** One of the result's countries, or "" for all. */
  country: string;
  /** Only institutions with at least one study recruiting there now. */
  recruiting: boolean;
  /** Only institutions whose studies of a known type are of this design ("" for any). */
  design: StudyDesign | "";
}

/**
 * An institution's study design from its studies of a known type: observational only, interventional only, or both.
 * Studies whose type the registry does not give are not counted; "unknown" when no study has a known type.
 */
export type StudyDesign = "observational" | "interventional" | "both";
export const STUDY_DESIGNS: Record<StudyDesign, string> = {
  observational: "Observational only",
  interventional: "Interventional only",
  both: "Both observational and interventional",
};
export function studyDesign(s: { observational: number; interventional: number }): StudyDesign | "unknown" {
  if (s.observational > 0) return s.interventional > 0 ? "both" : "observational";
  return s.interventional > 0 ? "interventional" : "unknown";
}

export function parseSiteTableFilter(sp: Record<string, string | string[] | undefined>): SiteTableFilter {
  const one = (k: string) => {
    const v = sp[k];
    return ((Array.isArray(v) ? v[0] : v) ?? "").trim();
  };
  const design = one("design");
  return {
    find: one("find").slice(0, 80),
    country: one("country").slice(0, 60),
    recruiting: one("recruiting") === "1",
    design: Object.hasOwn(STUDY_DESIGNS, design) ? (design as StudyDesign) : "",
  };
}

export const tableFilterActive = (f: SiteTableFilter) => !!(f.find || f.country || f.recruiting || f.design);

const foldText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** The institutions that pass the table's filters, in the order given. */
export function filterSites(sites: Site[], f: SiteTableFilter): Site[] {
  const words = foldText(f.find).split(" ").filter(Boolean);
  return sites.filter((s) => {
    if (f.country && s.country !== f.country) return false;
    if (f.recruiting && s.recruitingHere === 0) return false;
    if (f.design && studyDesign(s) !== f.design) return false;
    if (words.length) {
      const hay = ` ${foldText([s.name, ...s.variants, s.ror?.name ?? "", s.city].join(" "))} `;
      if (!words.every((w) => hay.includes(` ${w}`))) return false;
    }
    return true;
  });
}

/** "Rows 151–300 of 1,263": the page of a long table (1-based; out-of-range pages fall back to the last). */
export function pageOf(total: number, page: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { page: p, pages, from: (p - 1) * size, to: Math.min(total, p * size) };
}

export const csvCell = (v: string | number) => {
  const s = String(v);
  // Guard against spreadsheet formula injection from registry text.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV for the internal team, with each source, its date and our changes stated. */
export function sitesCsv(
  sites: Site[],
  meta: {
    query: string;
    sources: string[];
    retrieved: string;
    papersLabel?: string;
    topicsOf?: (s: Site) => string;
    partnersOf?: (s: Site) => string;
    partnersNote?: string;
    /** The papers an institution co-wrote (null: none found); left out when they could not be read. */
    papersOf?: (s: Site) => { n: number; trials: number; observational: number; unclear: number } | null;
    papersNote?: string;
  },
): string {
  const lines: (string | number)[][] = [
    ...meta.sources.map((src) => [`# Source: ${src}`]),
    ["# Real public registry data; not synthetic; not the BC Platforms partner network. Internal use."],
    [`# Retrieved: ${meta.retrieved}. Search: ${meta.query}`],
    [
      "# Changes made: facility names cleaned (site numbers removed) and grouped by name, city and country across registries; sponsor placeholders such as \"Research Site\" left out; a CTIS trial that records an NCT number is counted once with that study; rows matched to the same ROR organisation combined; CTIS status is the trial's status in the country, not at the site; no investigator names or contact details.",
    ],
    ...(meta.partnersNote ? [[`# ${meta.partnersNote}`]] : []),
    ...(meta.papersNote ? [[`# ${meta.papersNote}`]] : []),
    ["Institution", "Other spellings", "City", "Country", ...(meta.partnersOf ? ["BC partner lists (internal)"] : []), "ROR ID", "ROR name", "Type (Wikidata)", "Beds (Wikidata)", "Beds year", "Registries", "Studies", "Observational", "Interventional", "Recruiting now", "Latest start", ...(meta.papersOf ? ["Papers co-written", "of them interventional", "of them observational", "of them design not stated"] : []), ...(meta.papersLabel ? [meta.papersLabel] : []), ...(meta.topicsOf ? ["Topics (from study titles)"] : []), "Top sponsors", "NCT numbers", "EU CT numbers", "ISRCTN numbers", "DRKS numbers"],
    ...sites.map((s) => [
      s.name,
      s.variants.join("; "),
      s.city,
      s.country,
      ...(meta.partnersOf ? [meta.partnersOf(s)] : []),
      s.ror?.id ?? "",
      s.ror?.name ?? "",
      s.wikidata?.types.join("; ") ?? "",
      s.wikidata?.beds?.n ?? "",
      s.wikidata?.beds?.year ?? "",
      s.registries.map((r) => REGISTRIES[r].label).join("; "),
      s.studies.length,
      s.observational,
      s.interventional,
      s.recruitingHere,
      s.latestStart,
      ...(meta.papersOf ? ((x) => [x?.n ?? 0, x?.trials ?? 0, x?.observational ?? 0, x?.unclear ?? 0])(meta.papersOf(s)) : []),
      ...(meta.papersLabel ? [s.papers ?? ""] : []),
      ...(meta.topicsOf ? [meta.topicsOf(s)] : []),
      s.sponsors.slice(0, 3).map((x) => `${x.name} (${x.n})`).join("; "),
      s.studies.flatMap((x) => (x.nctId ? [x.nctId] : [])).join(" "),
      s.studies.flatMap((x) => (x.euCt ? [x.euCt] : [])).join(" "),
      s.studies.flatMap((x) => (x.isrctn ? [x.isrctn] : [])).join(" "),
      s.studies.flatMap((x) => (x.drks ? [x.drks] : [])).join(" "),
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}

// ---------- ROR (Research Organization Registry, ror.org; data CC0) ----------

/** One candidate from ROR's affiliation matching (`/v2/organizations?affiliation=`), the fields the tool reads. */
export interface RorCandidate {
  score: number;
  chosen: boolean;
  matching_type?: string;
  organization: {
    id: string;
    names: { value: string; types: string[] }[];
    locations?: { geonames_details?: { name?: string; country_name?: string; country_code?: string; lat?: number; lng?: number } }[];
    relationships?: { type: string; label: string; id: string }[];
    links?: { type: string; value: string }[];
  };
}

export interface RorMatch {
  id: string;
  name: string;
  city: string;
  parent?: string;
  score: number;
  /** The organisation's place (GeoNames city coordinates), for the map. */
  lat?: number;
  lon?: number;
  /** Every name ROR gives it (labels, aliases, acronyms), for matching by name (`hospital-match-model.ts`). */
  names?: string[];
}

/** Accepted when ROR chose it or scored it at least this high (and every check below passes). */
export const ROR_MIN_SCORE = 0.9;
/** A lower score is enough when the city agrees and every identifying word is found. */
export const ROR_MIN_SCORE_FULL_NAME = 0.85;
/** ROR files some hospitals under the nearby city (Bron under Lyon): accepted within this distance. */
export const ROR_NEAR_KM = 25;

/** Two places called the same are the same city within this distance; farther apart they are namesakes ("Springfield"). */
export const SAME_PLACE_KM = 60;

/** City names as registries and ROR (English GeoNames names) can differ. */
const CITY_ALIASES: Record<string, string> = {
  muenchen: "munich",
  koeln: "cologne",
  nuernberg: "nuremberg",
  hannover: "hanover",
  wien: "vienna",
  praha: "prague",
  warszawa: "warsaw",
  roma: "rome",
  milano: "milan",
  torino: "turin",
  napoli: "naples",
  firenze: "florence",
  genova: "genoa",
  lisboa: "lisbon",
  bruxelles: "brussels",
  brussel: "brussels",
  antwerpen: "antwerp",
  gent: "ghent",
  kobenhavn: "copenhagen",
  goteborg: "gothenburg",
  "den haag": "the hague",
  "s gravenhage": "the hague",
  athina: "athens",
  bucuresti: "bucharest",
  sevilla: "seville",
  geneve: "geneva",
  luebeck: "lubeck",
};
export const cityNorm = (c: string) => {
  // "Sankt Gallen", "St. Gallen" and "Saint Gallen" alike; "København Ø" is a district of Copenhagen.
  const k = cityKey(c).replace(/^(?:sankt|st|sainte|ste) (?=\S{3})/, "saint ");
  const [, name, district] = k.match(/^(.+?)( \S{1,2})?$/) ?? [k, k, undefined];
  return CITY_ALIASES[k] ?? (district && CITY_ALIASES[name] ? CITY_ALIASES[name] + district : k);
};
const COUNTRY_ALIASES: Record<string, string> = { tuerkiye: "turkey", "turkey tuerkiye": "turkey", "czech republic": "czechia", "korea republic of": "south korea" };
/** A city's key with its usual English spelling ("München" and "Munich" alike). */
export const cityKeyOf = cityNorm;
/** The local spellings of a city ("Munich": "muenchen"), as `CITY_ALIASES` knows them. */
export const citySpellings = (city: string): string[] => Object.entries(CITY_ALIASES).flatMap(([local, en]) => (en === cityNorm(city) ? [local] : []));
const countryNorm = (c: string) => {
  const k = normaliseName(c);
  return COUNTRY_ALIASES[k] ?? k;
};

/** A country name folded for lookup: accents, case, punctuation and a leading or trailing "the" dropped. */
const countryFold = (c: string) =>
  c
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the /, "")
    .replace(/ the$/, "");
/**
 * Spellings registries, catalogues and ROR use that the English names of `Intl.DisplayNames` do not
 * give (ISO 3166 style "Korea, Republic of", ROR's GeoNames "The Netherlands" is covered by the fold).
 */
const COUNTRY_SPELLINGS: Record<string, string> = {
  turkey: "TR", "turkey turkiye": "TR", "czech republic": "CZ", "slovak republic": "SK", holland: "NL", "netherlands kingdom of": "NL",
  "korea republic of": "KR", "republic of korea": "KR", korea: "KR", "korea south": "KR", "korea democratic people s republic of": "KP", "north korea": "KP",
  "russian federation": "RU", "iran islamic republic of": "IR", "viet nam": "VN", "moldova republic of": "MD", "republic of moldova": "MD",
  macedonia: "MK", "macedonia the former yugoslav republic of": "MK", "former yugoslav republic of macedonia": "MK", "syrian arab republic": "SY",
  "lao people s democratic republic": "LA", "tanzania united republic of": "TZ", "bolivia plurinational state of": "BO",
  "venezuela bolivarian republic of": "VE", "congo the democratic republic of": "CD", "democratic republic of the congo": "CD",
  "democratic republic of congo": "CD", congo: "CG", "republic of the congo": "CG", "cote d ivoire": "CI", "ivory coast": "CI",
  "hong kong": "HK", macao: "MO", macau: "MO", "taiwan province of china": "TW", "palestine state of": "PS", palestine: "PS",
  "palestinian territory occupied": "PS", "palestinian territory": "PS", "united states of america": "US", usa: "US", us: "US",
  uk: "GB", "great britain": "GB", england: "GB", scotland: "GB", wales: "GB", "northern ireland": "GB", "brunei darussalam": "BN",
  myanmar: "MM", burma: "MM", "cape verde": "CV", swaziland: "SZ", "micronesia federated states of": "FM", "kyrgyz republic": "KG",
  "holy see vatican city state": "VA", vatican: "VA", "european union": "EU",
};
/** Codes `Intl.DisplayNames` also names that are not current ISO 3166 countries (SU is "Russia", BU "Burma"). */
const NOT_ISO = new Set("AN BU CS DD DY EU EZ FX HV NH NT QO QU RH SU TP UK UN VD YD YU ZR ZZ".split(" "));
let COUNTRY_CODES: Map<string, string> | null = null;
/** The ISO 3166 alpha-2 code of a country name in any of the usual spellings, or "" when not known. */
export function countryCode(name: string): string {
  if (!COUNTRY_CODES) {
    const m = new Map<string, string>();
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    for (let a = 65; a <= 90; a++)
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b);
        if (NOT_ISO.has(code) || (code[0] === "X" && code !== "XK")) continue;
        try {
          const n = names.of(code);
          if (n && n !== code) {
            if (!m.has(countryFold(n))) m.set(countryFold(n), code);
            // "Hong Kong SAR China", "Myanmar (Burma)", "Congo - Kinshasa": the part before the qualifier too.
            const base = countryFold(n.replace(/\s*(\(.*\)|SAR China| - .*)$/, ""));
            if (base && !m.has(base)) m.set(base, code);
          }
        } catch {
          // Not a region code.
        }
      }
    for (const [k, v] of Object.entries(COUNTRY_SPELLINGS)) m.set(countryFold(k), v);
    COUNTRY_CODES = m;
  }
  const f = countryFold(name);
  return COUNTRY_CODES.get(f) ?? COUNTRY_CODES.get(countryFold(name.replace(/\s*\(.*?\)\s*/g, " "))) ?? "";
}
/**
 * Two country names, or a name and ROR's ISO code, are the same country: compared by ISO code, so
 * spellings ("The Netherlands" and "Netherlands", "Russian Federation" and "Russia") never decide;
 * by folded name only when a code is not known.
 */
export function sameCountry(a: string, b: string, bCode?: string): boolean {
  const ca = countryCode(a);
  const cb = bCode?.toUpperCase() || countryCode(b);
  if (ca && cb) return ca === cb;
  return !!countryFold(a) && (countryFold(a) === countryFold(b) || countryNorm(a) === countryNorm(b));
}
/** Same city: equal, or one is the start of the other ("Frankfurt" and "Frankfurt am Main"). */
export function sameCity(a: string, b: string): boolean {
  const x = cityNorm(a);
  const y = cityNorm(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `);
}

/** Words that say what kind of place it is, not which one; they never decide a match. */
const GENERIC = new Set(
  (
    "universitaetsklinikum universitaetsklinik universitaetsmedizin universitaet universitat universite universitaire universitario universitaria universita " +
    "universitair university universiteit uniklinik universitetssjukhus universitetshospital klinikum kliniken klinik fachklinik fachkliniken krankenhaus " +
    "spital hospital hospitals hospitalier hospitaliere hopital hopitaux ospedale ospedaliera azienda policlinico centre center centro centrum medical " +
    "medizinische medicine medizin clinic clinics clinica clinique clinico sjukhus sygehus sykehus ziekenhuis academisch akademisch academic health care " +
    "general regional stiftung campus standort site department dept abteilung service servizio servicio unit unite unidad institut institute instituto istituto " +
    "onkologie oncology oncologia oncologie oncologico haematologie hematology haematology hematologie ematologia pneumologie pneumology pulmonology " +
    "thoraxchirurgie innere internal and und et der des die das dem den am an im in de del della dei di du la le les el los las the of for fuer y e " +
    "i ii iii iv chu chru chr chi chd complejo complexo hospitalario hospitalaria hospitalar ospedaliero ospedaliera universitari universitaris " +
    "consorci consorcio fundacion fundacio foundation fondazione groupe gruppo grupo group hopitaux praxis gemeinschaftspraxis practice private privat " +
    "medisch medische medizinisch medizinisches medico medica medicale umc zorggroep"
  ).split(" "),
);
const tokens = (s: string) => normaliseName(s).split(" ").filter((t) => t.length >= 3 || /\d/.test(t));
const isGeneric = (t: string) => GENERIC.has(t) || (t.endsWith("s") && GENERIC.has(t.slice(0, -1)));
/** Group acronyms such as "APHM" or "LKI" name the group or a ward, not the hospital: never required. */
const acronyms = (name: string) => new Set((name.match(/\b[A-Z]{2,5}\b/g) ?? []).map((a) => a.toLowerCase()));
/** The words of a registry name that identify the institution (not its type, department, group acronym or city). */
export function distinctiveTokens(name: string, city: string, country: string): string[] {
  const place = new Set([...tokens(city), ...tokens(cityNorm(city)), ...tokens(country)]);
  const acr = acronyms(name);
  // A word one letter off the city is the city misspelled ("UMC Groeningen" in Groningen).
  const isPlace = (t: string) => place.has(t) || (t.length >= 6 && [...place].some((p) => p.length >= 6 && oneEditApart(t, p)));
  return [...new Set(tokens(name).filter((t) => !isGeneric(t) && !isPlace(t) && !acr.has(t)))];
}
/** Two words that differ by one letter added, dropped or changed. */
export function oneEditApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
const tokenIn = (t: string, pool: string[]) => pool.some((p) => p === t || (t.length >= 4 && p.length >= 4 && (p.startsWith(t) || t.startsWith(p))));

/** A ROR organisation that is a department or ward, not a hospital. */
const DEPARTMENT = /^(klinik und poliklinik|klinik f(ü|ue)r|department|dept|division|abteilung|servizio|service de|unit[eé]? )/i;
/** Words that say a name is a hospital, and words that say it is a medical university. */
const HOSPITAL = /(hospit|krankenh|\baoup?\b|\basst\b|\basl\b|\bausl\b|h(ô|o)pit|klinik|clinic|ziekenh|ospedal|ospital|sjukhus|sygehus|sykehus|szpital|nemocnice|bolnic|bolnišn|kórház|korhaz|universit(ä|ae|a)tsmedizin|\bchu\b|\bchr\b|\bumc|medisch cent|azienda|policlinic|kliinik|ligonin|slimnīc|ziekenhuis|medical cent(er|re)|klinikum|\bhus\b)/i;
const MEDICAL_SCHOOL = /(medical university|medizinische universit|universit(y|é|à|at|ät) of medicine|medical school|meduni)/i;

const UNIVERSITY = /(universit|college|hochschule|faculty|fakult|school of|universidad|universidade|egyetem|uniwersytet|univerzit|ülikool|yliopisto)/i;
/** A university, college or school that does not say it is a hospital. */
const pureUniversity = (names: string[]) => names.some((n) => UNIVERSITY.test(n)) && !names.some((n) => HOSPITAL.test(n));

/**
 * The same kind of organisation: a hospital is never taken for a university that does not say it is a
 * hospital, nor the reverse ("University Hospital RWTH Aachen" is not RWTH Aachen University; "Umea
 * University Hospital" is not Umeå University); a medical university is not taken for a general one
 * ("Medical University Innsbruck" is not Universität Innsbruck); and a department or ward in ROR is never
 * taken for a hospital.
 */
export function sameKind(name: string, rorNames: string[], display = rorNames[0] ?? ""): boolean {
  if (DEPARTMENT.test(display) && !DEPARTMENT.test(name)) return false;
  const oursHospital = HOSPITAL.test(name);
  const theirsHospital = rorNames.some((n) => HOSPITAL.test(n));
  if (oursHospital && !theirsHospital && pureUniversity(rorNames)) return false;
  if (!oursHospital && pureUniversity([name]) && theirsHospital) return false;
  if (MEDICAL_SCHOOL.test(name) && !oursHospital && !theirsHospital && !rorNames.some((n) => MEDICAL_SCHOOL.test(n))) return false;
  return true;
}

/**
 * Accepts a ROR candidate for a registry institution only when it is the same place and the same
 * institution: the country agrees; the words that identify the institution appear among ROR's names
 * for it (at least three in four, and all of them when there are three or fewer); the city agrees, or
 * the site is within ROR_NEAR_KM of ROR's place and at least two identifying words all match; and ROR
 * chose it or scored it at least ROR_MIN_SCORE (ROR_MIN_SCORE_FULL_NAME when the city agrees and every
 * identifying word is found). So a hospital is not matched to its group, its university, another
 * campus or a namesake elsewhere.
 */
export function acceptRorMatch(site: { name: string; city: string; country: string; geo?: { lat: number; lon: number } | null }, items: RorCandidate[]): RorMatch | null {
  const c = items.find((x) => x.chosen) ?? items[0];
  if (!c) return null;
  const o = c.organization;
  const loc = o.locations?.[0]?.geonames_details;
  if (!loc?.country_name || !sameCountry(site.country, loc.country_name, loc.country_code)) return null;
  const want = distinctiveTokens(site.name, site.city, site.country);
  const pool = o.names.flatMap((n) => tokens(n.value));
  const found = want.filter((t) => tokenIn(t, pool)).length;
  const need = want.length <= 3 ? want.length : Math.ceil(want.length * 0.75);
  if (found < need) return null;
  const allFound = found === want.length;
  const city = !!loc.name && sameCity(site.city, loc.name);
  const near =
    !city && want.length >= 2 && allFound && site.geo && loc.lat !== undefined && loc.lng !== undefined
      ? distanceKm(site.geo, { lat: loc.lat, lon: loc.lng }) <= ROR_NEAR_KM
      : false;
  if (!city && !near) return null;
  const strong = c.chosen || c.score >= ROR_MIN_SCORE;
  const enough = strong || (city && allFound && want.length >= 1 && c.score >= ROR_MIN_SCORE_FULL_NAME);
  if (!enough) return null;
  const m = { ...rorOrganisation(o), score: c.score };
  return sameKind(site.name, o.names.map((n) => n.value), m.name) ? m : null;
}

/** A ROR organisation record as a match (score 1: taken by id, from the alias list). */
export function rorOrganisation(o: RorCandidate["organization"]): RorMatch {
  const loc = o.locations?.[0]?.geonames_details;
  const display = o.names.find((n) => n.types.includes("ror_display"))?.value ?? o.names[0]?.value ?? "";
  const parent = o.relationships?.find((r) => r.type === "parent")?.label;
  return {
    id: o.id,
    name: display,
    city: loc?.name ?? "",
    score: 1,
    ...(parent ? { parent } : {}),
    ...(loc?.lat !== undefined && loc?.lng !== undefined ? { lat: loc.lat, lon: loc.lng } : {}),
    names: [...new Set(o.names.map((n) => n.value))],
  };
}

/**
 * Rows matched to the same ROR organisation become one row (each study once, all spellings kept);
 * the result is otherwise unchanged.
 */
export function mergeByRor(r: SiteResult, matches: Map<string, RorMatch>, recentFrom: number): SiteResult {
  const groups = new Map<string, Site[]>();
  const rest: Site[] = [];
  for (const s of r.sites) {
    const m = matches.get(s.key);
    if (!m) rest.push(s);
    else groups.set(m.id, [...(groups.get(m.id) ?? []), s]);
  }
  const merged: Site[] = [...groups.entries()].map(([id, members]) => {
    members.sort((a, b) => b.studies.length - a.studies.length || a.name.localeCompare(b.name));
    const lead = members[0];
    const names = new Map<string, number>();
    members.forEach((m, i) => [m.name, ...m.variants].forEach((n, j) => names.set(n, Math.max(names.get(n) ?? 0, (members.length - i) * 1000 - j))));
    const studies = new Map<string, SiteStudy>();
    for (const m of members)
      for (const st of m.studies) {
        const ex = studies.get(st.key);
        if (!ex) studies.set(st.key, { ...st });
        else {
          ex.recruitingHere ||= st.recruitingHere;
          if (SCOPE_RANK[st.scope] > SCOPE_RANK[ex.scope]) Object.assign(ex, { siteStatus: st.siteStatus, scope: st.scope });
        }
      }
    const regs = new Set(members.flatMap((m) => m.registries));
    const aliased = members.find((m) => m.alias);
    const site = buildSite(
      members.length > 1 ? `ror:${id}` : lead.key,
      names,
      aliased?.city ?? lead.city,
      lead.country,
      regs,
      lead.geo ?? members.find((m) => m.geo)?.geo ?? null,
      [...studies.values()],
      recentFrom,
      matches.get(lead.key),
    );
    return aliased ? withAliasName({ ...site, alias: aliased.alias }) : site;
  });
  const sites = [...merged, ...rest];
  return { ...r, sites, byCountry: countrySummary(sites, r.unnamed) };
}

// ---------- OpenAlex (openalex.org; data CC0): real-world papers per institution ----------

/** Words that mark a paper as real-world or observational for the count (title or abstract). */
export const RWE_TERMS = ['"real-world"', "observational", "retrospective", "registry", '"cohort study"'];

/**
 * The OpenAlex title-and-abstract search for real-world papers on a condition. Five boolean operators
 * for one name; the disease's other full names add a few (no slower, December 2026). Its short forms are left out: papers spell
 * the name out, and three letters mean many things. Commas would split the filter, so they become spaces.
 */
export function openalexSearch(condition: string | string[]): string {
  const all = [condition].flat();
  const full = shortestNames(all.filter((n) => !isShortForm(n)));
  const names = (full.length ? full : all).slice(0, 5).map((n) => n.replace(/[",]/g, " ").replace(/\s+/g, " ").trim());
  const c = names[0];
  // "small cell lung cancer" is part of "non-small cell lung cancer": papers with the opposite are left out.
  const opposite = /\bnon\b/i.test(c) ? null : /\b(small[- ]cell|hodgkin|cystic fibrosis)/i.exec(c)?.[1].replace("-", " ").toLowerCase();
  return `${names.length > 1 ? `(${names.map((n) => `"${n}"`).join(" OR ")})` : `"${c}"`} AND (${RWE_TERMS.join(" OR ")})${opposite ? ` NOT "non ${opposite}"` : ""}`;
}

/** The works filter for a search, a year range and OpenAlex institution ids (counted with their sub-units). */
export function openalexFilter(condition: string | string[], from: number, to: number, institutionIds: string[]): string {
  return [
    `title_and_abstract.search:${openalexSearch(condition)}`,
    `publication_year:${from}-${to}`,
    `authorships.institutions.lineage:${institutionIds.join("|")}`,
  ].join(",");
}

/** The same papers on openalex.org, for checking a count. */
export const openalexWorksUrl = (condition: string | string[], from: number, to: number, institutionId: string) =>
  `https://openalex.org/works?filter=${encodeURIComponent(openalexFilter(condition, from, to, [institutionId]))}`;


// ---------- ISRCTN registry (isrctn.com; metadata CC0, narrative fields CC BY) ----------

/** One ISRCTN trial, the fields the tool reads. Contact people (names, emails) are never read. */
export interface IsrctnTrial {
  isrctn: string;
  title: string;
  design: string;
  secondaryDesign: string;
  phase: string;
  recruitmentStart: string;
  recruitmentEnd: string;
  overallEnd: string;
  nct: string;
  /** Participants: the target, and the final number once it is known. */
  target?: string;
  final?: string;
  sponsor: string;
  sponsorCommercial: boolean;
  countries: string[];
  centres: { name: string; city: string; country: string }[];
}

const XML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unxml = (s: string) =>
  s
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (XML_ENTITIES[e] ?? m),
    )
    .trim();
const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? unxml(m[1]) : "";
};
const blocks = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "g"))].map((m) => m[1]);

/**
 * Reads the ISRCTN API's XML. Only the <trial> part and the trial's sponsor are read; <contact> blocks
 * (people, emails, phone numbers) are cut out before anything else is looked at.
 */
export function parseIsrctnXml(xml: string): IsrctnTrial[] {
  return blocks(xml, "fullTrial").map((full) => {
    const noContacts = full.replace(/<contact(?:\s[^>]*)?>[\s\S]*?<\/contact>/g, "");
    const trial = blocks(noContacts, "trial")[0] ?? "";
    const description = blocks(trial, "trialDescription")[0] ?? "";
    const design = blocks(trial, "trialDesign")[0] ?? "";
    const participants = blocks(trial, "participants")[0] ?? "";
    const refs = blocks(trial, "externalRefs")[0] ?? "";
    const sponsor = blocks(noContacts, "sponsor").find((b) => b.includes("<organisation")) ?? "";
    return {
      isrctn: `ISRCTN${tag(trial, "isrctn")}`,
      title: tag(description, "title"),
      design: tag(design, "primaryStudyDesign"),
      secondaryDesign: tag(design, "secondaryStudyDesign"),
      phase: tag(design, "phase"),
      recruitmentStart: tag(participants, "recruitmentStart").slice(0, 10),
      recruitmentEnd: tag(participants, "recruitmentEnd").slice(0, 10),
      overallEnd: tag(design, "overallEndDate").slice(0, 10),
      nct: tag(refs, "clinicalTrialsGovNumber"),
      target: tag(participants, "targetEnrolment"),
      final: tag(participants, "totalFinalEnrolment"),
      sponsor: tag(sponsor, "organisation"),
      sponsorCommercial: /^commercial$/i.test(tag(sponsor, "commercialStatus")),
      countries: blocks(blocks(participants, "recruitmentCountries")[0] ?? "", "country").map(unxml),
      centres: blocks(blocks(participants, "trialCentres")[0] ?? "", "trialCentre").map((c) => ({
        name: tag(c, "name"),
        city: tag(c, "city"),
        country: tag(c, "country"),
      })),
    };
  });
}

/** ISRCTN country names as the tool's country list spells them. */
const ISRCTN_COUNTRY: Record<string, string> = {
  England: "United Kingdom",
  Scotland: "United Kingdom",
  Wales: "United Kingdom",
  "Northern Ireland": "United Kingdom",
  "United States of America": "United States",
  "Korea, South": "South Korea",
  "Korea, Republic of": "South Korea",
  "Czech Republic": "Czechia",
  Turkey: "Turkey (Türkiye)",
  Türkiye: "Turkey (Türkiye)",
};
export const isrctnCountry = (c: string) => ISRCTN_COUNTRY[c] ?? c;

/** ISRCTN has no overall status: recruitment dates decide it. */
export function isrctnStatus(t: Pick<IsrctnTrial, "recruitmentStart" | "recruitmentEnd" | "overallEnd">, today: string) {
  if (t.recruitmentStart && t.recruitmentStart > today) return { text: "Not yet recruiting", recruiting: false, active: true };
  if (t.recruitmentStart && (!t.recruitmentEnd || t.recruitmentEnd >= today)) return { text: "Recruiting", recruiting: true, active: true };
  if (t.overallEnd && t.overallEnd >= today) return { text: "Recruitment ended", recruiting: false, active: true };
  return { text: t.recruitmentEnd ? "Ended" : "Status not given", recruiting: false, active: false };
}

export function fromIsrctn(t: IsrctnTrial, today: string): RegStudy {
  const st = isrctnStatus(t, today);
  const nct = t.nct.trim().toUpperCase();
  const nctId = NCT_RE.test(nct) ? nct : undefined;
  return {
    key: nctId ?? t.isrctn,
    nctId,
    isrctn: t.isrctn,
    registries: ["isrctn"],
    title: t.title,
    type: /observational/i.test(t.design) ? "OBSERVATIONAL" : /interventional/i.test(t.design) ? "INTERVENTIONAL" : "",
    patientRegistry: /registry/i.test(t.secondaryDesign),
    phase: t.phase && !/not applicable/i.test(t.phase) ? t.phase : "",
    status: st.text,
    start: t.recruitmentStart,
    sponsor: withoutContacts(t.sponsor),
    sponsorClass: t.sponsorCommercial ? "INDUSTRY" : "OTHER",
    participants: [...peopleOf("isrctn", t.final, "actual"), ...peopleOf("isrctn", t.target, "planned")].slice(0, 1),
    sites: t.centres.map((c) => ({
      name: withoutContacts(c.name),
      city: c.city,
      country: isrctnCountry(c.country),
      status: st.text,
      recruiting: st.recruiting,
      scope: "study" as const,
      registry: "isrctn" as const,
    })),
  };
}

/** Whether an ISRCTN trial fits the status, type and start-year choices (countries are in the query). */
export function isrctnMatches(t: IsrctnTrial, q: SiteQuery, today: string): boolean {
  const st = isrctnStatus(t, today);
  if (naming(namesOf(q), t.title) === "other") return false;
  if (q.status === "recruiting" && !(st.recruiting || st.text === "Not yet recruiting")) return false;
  if (q.status === "active" && !st.active) return false;
  if (q.types.length === 1) {
    const type = /observational/i.test(t.design) ? "OBSERVATIONAL" : /interventional/i.test(t.design) ? "INTERVENTIONAL" : "";
    if (type !== q.types[0]) return false;
  }
  if (q.since && !(t.recruitmentStart && Number(t.recruitmentStart.slice(0, 4)) >= q.since)) return false;
  return true;
}

// ---------- DRKS (German Clinical Trials Register, drks.de, run by BfArM) ----------

/**
 * What the tool keeps of a DRKS record from the bulk JSON export: ids, title, design, status, dates,
 * the primary sponsor's organisation, ICD-10 codes, countries and the institutes (name and city). No
 * summaries and no contact people: `compactDrks` reads only the primary sponsor's affiliation.
 */
export interface DrksRecord {
  id: string;
  nct?: string;
  /** English title (German when there is none): for matching and topics; shown only when `open`. */
  title: string;
  /** CC BY 4.0 under BfArM's terms: registered from 2025, or last updated in 2025 or later. */
  open: boolean;
  type: "INTERVENTIONAL" | "OBSERVATIONAL" | "";
  phase: string;
  /** DRKS recruitment status code (RECRUITING, PENDING ...). */
  status: string;
  start: string;
  sponsor: string;
  icd: string[];
  /** The condition descriptions in English. */
  conditions: string;
  /** ISO alpha-2 codes. */
  countries: string[];
  /** `country` (ISO alpha-2) is set by `placeDrksSites` for institutes of multi-country studies. */
  sites: { name: string; city: string; country?: string }[];
  /** Participants: the target, and how many took part once it is known; null when not given (missing in copies made before December 2026). */
  planned?: number | null;
  took?: number | null;
}

/** The parts of a raw DRKS record (JSON export, schema at drks.de/search/download/jsonschema) the tool reads. */
export interface DrksRaw {
  drksId?: string | null;
  registrationDrks?: string | null;
  lastUpdate?: string | null;
  trialDescriptions?: { idLocale?: { locale?: string } | null; title?: string | null }[] | null;
  studyCharacteristic?: { type?: string | null; phase?: string | null } | null;
  studiedHealthConditions?: { code?: string | null; studiedHealthConditionDescriptions?: { idLocale?: { locale?: string } | null; comment?: string | null }[] | null }[] | null;
  recruitment?: {
    institutes?: { name?: string | null; city?: string | null }[] | null;
    countries?: { idCountry?: { code?: string | null } | null }[] | null;
    status?: string | null;
    actualStartDate?: string | null;
    scheduledStartDate?: string | null;
    plannedParticipants?: number | null;
    totalParticipants?: number | null;
  } | null;
  secondaryIds?: { otherPrimaryRegisterId?: string | null } | null;
  otherSecondaryIds?: { value?: string | null }[] | null;
  trialContacts?: { idContactIdType?: { type?: string | null } | null; contact?: { affiliation?: string | null } | null }[] | null;
}

/** From 2025 (registration or last update) DRKS entries are CC BY 4.0; older ones may be under copyright. */
export const DRKS_OPEN_FROM = "2025-01-01";
const DRKS_ID_RE = /^DRKS\d{8}$/;

export function compactDrks(r: DrksRaw): DrksRecord | null {
  const id = (r.drksId ?? "").trim();
  if (!DRKS_ID_RE.test(id)) return null;
  const desc = r.trialDescriptions ?? [];
  const title = (desc.find((d) => d.idLocale?.locale === "en" && d.title)?.title ?? desc.find((d) => d.title)?.title ?? "").trim();
  const ids = [r.secondaryIds?.otherPrimaryRegisterId, ...(r.otherSecondaryIds ?? []).map((o) => o.value)].filter(Boolean).join(" ");
  const nct = ids.match(/\bNCT\d{8}\b/i)?.[0].toUpperCase();
  const type = r.studyCharacteristic?.type === "INTERVENTIONAL" ? "INTERVENTIONAL" : r.studyCharacteristic?.type === "NON_INTERVENTIONAL" ? "OBSERVATIONAL" : "";
  // Only the primary sponsor's organisation: never names, emails, phones or addresses of people.
  const sponsor = withoutContacts((r.trialContacts ?? []).find((c) => c.idContactIdType?.type === "PRIMARY_SPONSOR")?.contact?.affiliation?.trim() ?? "");
  const conds = r.studiedHealthConditions ?? [];
  return {
    id,
    ...(nct ? { nct } : {}),
    title,
    open: (r.registrationDrks ?? "") >= DRKS_OPEN_FROM || (r.lastUpdate ?? "") >= DRKS_OPEN_FROM,
    type,
    phase: r.studyCharacteristic?.phase ?? "",
    status: r.recruitment?.status ?? "",
    start: r.recruitment?.actualStartDate ?? r.recruitment?.scheduledStartDate ?? "",
    sponsor,
    icd: conds.map((c) => (c.code ?? "").trim().toUpperCase()).filter(Boolean),
    conditions: conds
      .flatMap((c) => (c.studiedHealthConditionDescriptions ?? []).filter((d) => d.idLocale?.locale === "en").map((d) => d.comment ?? ""))
      .filter(Boolean)
      .join("; "),
    countries: [...new Set((r.recruitment?.countries ?? []).map((c) => (c.idCountry?.code ?? "").toUpperCase()).filter(Boolean))],
    sites: (r.recruitment?.institutes ?? [])
      .map((i) => ({ name: withoutContacts((i.name ?? "").trim()), city: (i.city ?? "").trim() }))
      .filter((i) => i.name),
    planned: r.recruitment?.plannedParticipants ?? null,
    took: r.recruitment?.totalParticipants ?? null,
  };
}

/** DRKS recruitment statuses, worded as the DRKS search page words them. */
export const DRKS_STATUS: Record<string, { text: string; recruiting: boolean; notYet: boolean; active: boolean }> = {
  RECRUITING: { text: "Recruiting ongoing", recruiting: true, notYet: false, active: true },
  PENDING: { text: "Recruiting planned", recruiting: false, notYet: true, active: true },
  INVITE_ONLY: { text: "Enrolling by invitation", recruiting: false, notYet: false, active: true },
  COMPLETE_FOLLOW_UP_CONTINUING: { text: "Recruiting complete, study continuing", recruiting: false, notYet: false, active: true },
  SUSPENDED: { text: "Recruiting suspended on temporary hold", recruiting: false, notYet: false, active: false },
  COMPLETE_FOLLOW_UP_COMPLETE: { text: "Recruiting complete, study complete", recruiting: false, notYet: false, active: false },
  DISCONTINUED: { text: "Recruiting stopped after recruiting started", recruiting: false, notYet: false, active: false },
  WITHDRAWN: { text: "Recruiting withdrawn before recruiting started", recruiting: false, notYet: false, active: false },
};
const drksStatus = (code: string) => DRKS_STATUS[code] ?? { text: code ? code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, " ") : "", recruiting: false, notYet: false, active: false };

const DRKS_PHASE: Record<string, string> = {
  PHASE_I: "Phase 1",
  PHASE_I_II: "Phase 1/Phase 2",
  PHASE_II: "Phase 2",
  PHASE_II_III: "Phase 2/Phase 3",
  PHASE_III: "Phase 3",
  PHASE_IV: "Phase 4",
};

/** ISO alpha-2 codes of the countries Site Intelligence offers, to their names as the page spells them. */
export const ISO_COUNTRY: Record<string, string> = {
  AT: "Austria", BE: "Belgium", BG: "Bulgaria", HR: "Croatia", CY: "Cyprus", CZ: "Czechia", DK: "Denmark", EE: "Estonia", FI: "Finland",
  FR: "France", DE: "Germany", GR: "Greece", HU: "Hungary", IS: "Iceland", IE: "Ireland", IT: "Italy", LV: "Latvia", LT: "Lithuania",
  LU: "Luxembourg", MT: "Malta", NL: "Netherlands", NO: "Norway", PL: "Poland", PT: "Portugal", RO: "Romania", SK: "Slovakia",
  SI: "Slovenia", ES: "Spain", SE: "Sweden", CH: "Switzerland", GB: "United Kingdom", TR: "Turkey (Türkiye)", US: "United States",
  CA: "Canada", BR: "Brazil", JP: "Japan", KR: "South Korea", CN: "China", TW: "Taiwan", IN: "India", IL: "Israel", AU: "Australia",
};

/**
 * Whether a DRKS study fits the search. DRKS has no search API, so the condition is matched here: named
 * in the English title or condition text (`naming`), or (for common conditions) an ICD-10 code in its
 * category. Other terms, countries, type, status and start year as for the other registries.
 */
export function drksMatches(r: DrksRecord, q: SiteQuery): boolean {
  // A title is one statement, also when it is typed over several lines.
  const text = `${r.title.replace(/\s+/g, " ")} | ${r.conditions}`;
  const icd = conditionIcd(namesOf(q));
  if (q.terms && !allWordsIn(q.terms, text)) return false;
  if (q.countries.length && !r.countries.some((c) => q.countries.includes(ISO_COUNTRY[c] ?? ""))) return false;
  if (q.types.length === 1 && r.type !== q.types[0]) return false;
  const st = drksStatus(r.status);
  if (q.status === "recruiting" && !(st.recruiting || st.notYet)) return false;
  if (q.status === "active" && !st.active) return false;
  if (q.since && !(r.start && Number(r.start.slice(0, 4)) >= q.since)) return false;
  // Last, because it costs the most.
  if (!(naming(namesOf(q), text) === "named" || (icd.length > 0 && hasIcd(r.icd, icd)))) return false;
  return true;
}

/**
 * DRKS gives countries per study, not per institute. For a multi-country study, an institute gets a
 * country when its city appears, across all of DRKS, in single-country studies of exactly one of the
 * study's countries ("München" only in German ones: Germany). Others stay without a country.
 */
export function placeDrksSites(records: DrksRecord[]): DrksRecord[] {
  const cityCountries = new Map<string, Set<string>>();
  for (const r of records)
    if (r.countries.length === 1)
      for (const s of r.sites) {
        const k = cityNorm(s.city);
        if (k) cityCountries.set(k, (cityCountries.get(k) ?? new Set()).add(r.countries[0]));
      }
  return records.map((r) => {
    if (r.countries.length < 2) return r;
    return {
      ...r,
      sites: r.sites.map((s) => {
        const known = [...(cityCountries.get(cityNorm(s.city)) ?? [])].filter((c) => r.countries.includes(c));
        return known.length === 1 ? { ...s, country: known[0] } : { name: s.name, city: s.city };
      }),
    };
  });
}

/**
 * A DRKS study as a study record. Institutes take the study's country when it has one, else the
 * country `placeDrksSites` found; the rest are left out (`unplacedSites`).
 */
export function fromDrks(r: DrksRecord): RegStudy {
  const st = drksStatus(r.status);
  const only = r.countries.length === 1 ? r.countries[0] : undefined;
  return {
    key: r.nct ?? r.id,
    ...(r.nct ? { nctId: r.nct } : {}),
    drks: r.id,
    registries: ["drks"],
    title: r.title,
    ...(r.open ? {} : { titleHidden: true }),
    type: r.type,
    patientRegistry: false,
    phase: DRKS_PHASE[r.phase] ?? "",
    status: st.text,
    start: r.start,
    sponsor: withoutContacts(r.sponsor.replace(/\s+/g, " ").trim()), // some are written over several lines
    sponsorClass: "",
    participants: [...peopleOf("drks", r.took, "actual"), ...peopleOf("drks", r.planned, "planned")].slice(0, 1),
    sites: r.sites
      .filter((i) => only ?? i.country)
      .map((i) => ({ name: i.name && withoutContacts(i.name.replace(/\s+/g, " ")), city: i.city, country: ISO_COUNTRY[only ?? i.country!] ?? only ?? i.country!, status: st.text, recruiting: st.recruiting, scope: "study" as const, registry: "drks" as const }))
      .filter((i) => i.name),
    covers: r.countries.map((c) => ISO_COUNTRY[c] ?? c),
  };
}
export const unplacedSites = (r: DrksRecord) => (r.countries.length === 1 ? 0 : r.sites.filter((s) => !s.country).length);

/**
 * Splits a streamed top-level JSON array (`[{...},{...}]`) into its objects' text, chunk by chunk,
 * so a large export never has to be in memory at once. Strings and escapes are respected.
 */
export class JsonArraySplitter {
  private depth = 0;
  private inString = false;
  private escape = false;
  private buf = "";
  push(chunk: string): string[] {
    const out: string[] = [];
    let start = this.depth >= 1 && this.buf ? 0 : -1;
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk.charCodeAt(i);
      if (this.inString) {
        if (this.escape) this.escape = false;
        else if (c === 92) this.escape = true;
        else if (c === 34) this.inString = false;
        continue;
      }
      if (c === 34) this.inString = true;
      else if (c === 123 || c === 91) {
        this.depth++;
        if (this.depth === 2) {
          start = i;
          this.buf = "";
        }
      } else if (c === 125 || c === 93) {
        if (this.depth === 2) {
          out.push(this.buf + chunk.slice(start < 0 ? 0 : start, i + 1));
          this.buf = "";
          start = -1;
        }
        this.depth--;
      }
    }
    if (this.depth >= 2) this.buf += chunk.slice(start < 0 ? 0 : start);
    return out;
  }
}

/** The ISRCTN API query (its own search syntax): condition, optional terms, recruitment countries. */
export function isrctnQuery(q: SiteQuery): string {
  const clean = (s: string) => s.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
  const names = [...new Set(shortestNames(namesOf(q).map(clean)).flatMap(spellings))].map((n) => `condition:"${n}"`);
  const parts = [names.length > 1 ? `(${names.join(" OR ")})` : names[0]];
  if (q.terms) parts.push(`"${clean(q.terms)}"`);
  if (q.countries.length) parts.push(`(${q.countries.map((c) => `recruitmentCountry:"${c === "Turkey (Türkiye)" ? "Turkey" : c}"`).join(" OR ")})`);
  return parts.join(" AND ");
}

/**
 * A Site Intelligence search for a synthetic-data question (from the simulator): the
 * indication's name as the condition and the question's countries, where Site Intelligence knows them.
 */
export function sitesSearchHref(condition: string, countryNames: string[]): string {
  const p = new URLSearchParams({ condition });
  for (const c of countryNames) if (ALL_COUNTRIES.includes(c)) p.append("countries", c);
  return `/sites?${p.toString()}`;
}

// ---------- shortlists ----------

export const SHORTLIST_STATUS = {
  candidate: "Candidate",
  contacted: "Contacted",
  interested: "Interested",
  declined: "Declined",
} as const;
export type ShortlistStatus = keyof typeof SHORTLIST_STATUS;

/** The institution's key across searches: its ROR id when matched, else the grouping key. */
export const shortlistKey = (s: Pick<Site, "key" | "ror">) => s.ror?.id ?? s.key;

/** What a shortlist keeps of a row: who it is and what the registries said then. */
export interface SiteSnapshot {
  siteKey: string;
  name: string;
  city: string;
  country: string;
  rorId: string | null;
  studyKeys: string[];
  studies: number;
  recruiting: number;
  papers: number | null;
}

export function siteSnapshot(s: Site): SiteSnapshot {
  return {
    siteKey: shortlistKey(s),
    name: s.name,
    city: s.city,
    country: s.country,
    rorId: s.ror?.id ?? null,
    studyKeys: s.studies.map((x) => x.key).sort(),
    studies: s.studies.length,
    recruiting: s.recruitingHere,
    papers: s.papers ?? null,
  };
}

/** Finds a shortlisted institution in a new result: by key, else by name (or a spelling) in the same city and country. */
export function findSite(entry: Pick<SiteSnapshot, "siteKey" | "name" | "city" | "country">, sites: Site[]): Site | undefined {
  const byKey = sites.find((s) => shortlistKey(s) === entry.siteKey || s.key === entry.siteKey);
  if (byKey) return byKey;
  const n = normaliseName(entry.name);
  return sites.find(
    (s) =>
      s.country === entry.country &&
      (cityKey(s.city) === cityKey(entry.city) || sameCity(s.city, entry.city)) &&
      [s.name, ...s.variants].some((v) => normaliseName(cleanFacility(v)) === n),
  );
}

export interface EntryChange {
  siteKey: string;
  name: string;
  /** False when the institution is no longer in the search's result. */
  found: boolean;
  added: { key: string; title: string; start: string; links: StudyLink[] }[];
  removed: string[];
  recruiting: [number, number];
  papers: [number | null, number | null];
}

/** The registry a study's key belongs to: with it unread, nothing can be said about that study. */
export const registryOfKey = (key: string): Registry => (key.startsWith("NCT") ? "ctgov" : key.startsWith("ISRCTN") ? "isrctn" : key.startsWith("DRKS") ? "drks" : "ctis");
/**
 * What changed for each shortlisted institution since its snapshot (only entries with a change). When a registry was not
 * fully read (`complete` false), only what is new counts: a study or site that is missing may simply not have been read.
 */
export function shortlistChanges(entries: SiteSnapshot[], sites: Site[], unread: Registry[] = []): EntryChange[] {
  const out: EntryChange[] = [];
  const wasRead = (key: string) => !unread.includes(registryOfKey(key));
  for (const e of entries) {
    const s = findSite(e, sites);
    if (!s) {
      if (e.studyKeys.every(wasRead)) out.push({ siteKey: e.siteKey, name: e.name, found: false, added: [], removed: [], recruiting: [e.recruiting, 0], papers: [e.papers, null] });
      continue;
    }
    const before = new Set(e.studyKeys);
    const now = new Set(s.studies.map((x) => x.key));
    const added = s.studies.filter((x) => !before.has(x.key)).map((x) => ({ key: x.key, title: shownTitle(x), start: x.start, links: studyLinks(x) }));
    const removed = e.studyKeys.filter((k) => !now.has(k) && wasRead(k));
    const recruiting = e.studyKeys.every(wasRead) ? s.recruitingHere : Math.max(s.recruitingHere, e.recruiting);
    const papersNow = s.papers ?? null;
    const papersChanged = e.papers !== null && papersNow !== null && e.papers !== papersNow;
    if (added.length || removed.length || recruiting !== e.recruiting || papersChanged)
      out.push({ siteKey: e.siteKey, name: e.name, found: true, added, removed, recruiting: [e.recruiting, recruiting], papers: [e.papers, papersNow] });
  }
  return out;
}

/** "Search: /sites?…", or "Searches: …; …" when a shortlist's entries came from several (separated by newlines in `search`). */
export function searchesLine(search: string): string {
  const all = search.split("\n").filter(Boolean);
  return all.length > 1 ? `Searches: ${all.map((s) => `/sites?${s}`).join("; ")}` : `Search: /sites?${all[0] ?? ""}`;
}

/** CSV of a shortlist for the team, with the sources it came from. */
export function shortlistCsv(
  list: { name: string; purpose: string; search: string },
  entries: (SiteSnapshot & { status: string; notes: string; addedBy: string; addedAt: string })[],
): string {
  const lines: (string | number)[][] = [
    [`# Site Intelligence shortlist: ${list.name}${list.purpose ? ` (${list.purpose})` : ""}. Internal record.`],
    ["# Sources: ClinicalTrials.gov (U.S. National Library of Medicine); EU CTIS (source: European Medicines Agency); ISRCTN registry; DRKS (German Clinical Trials Register, BfArM); ROR (CC0); OpenAlex (CC0)."],
    [`# Counts are as recorded when each site was added or last checked. ${searchesLine(list.search)}`],
    ["Institution", "City", "Country", "ROR ID", "Status", "Notes", "Studies", "Recruiting now", "Real-world papers", "Added by", "Added on"],
    ...entries.map((e) => [
      e.name,
      e.city,
      e.country,
      e.rorId ?? "",
      SHORTLIST_STATUS[e.status as ShortlistStatus] ?? e.status,
      e.notes,
      e.studies,
      e.recruiting,
      e.papers ?? "",
      e.addedBy,
      e.addedAt.slice(0, 10),
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}

// ---------- Wikidata (wikidata.org; data CC0): institution facts through the ROR id ----------

export interface WikidataFacts {
  /** Q-id, e.g. "Q162684". */
  qid: string;
  types: string[];
  /** Hospital beds (P6801) from the latest dated statement; null when none is recent enough. */
  beds: { n: number; year: number | null } | null;
  parents: string[];
}

/** Wikidata types that say nothing about care or research (buildings, legal forms, "organization"). */
const GENERIC_TYPES =
  /^(organi[sz]ation|nonprofit organi[sz]ation|non-profit organi[sz]ation|business|enterprise|company|foundation|legal person|juridical person|facility|building|building complex|skyscraper|structure|architectural structure|hospital building|medical organi[sz]ation|scientific organi[sz]ation|health facility|establishment|institution|private company|public company|association|charitable organi[sz]ation|voluntary association)$/i;

/** Bed counts dated before this year are left out as too old to describe the hospital today. */
export const WIKIDATA_BEDS_FROM = 2010;

/** The SPARQL query for a batch of ROR ids (short form, e.g. "02na8dn90"); one row per statement. */
export function wikidataQuery(rorIds: string[]): string {
  const values = rorIds.filter((r) => /^0[a-z0-9]{6}[0-9]{2}$/.test(r)).map((r) => `"${r}"`).join(" ");
  return `SELECT ?ror ?item ?typeLabel ?beds ?bedsDate ?parentLabel WHERE {
  VALUES ?ror { ${values} }
  ?item wdt:P6782 ?ror .
  OPTIONAL { ?item wdt:P31 ?type . ?type rdfs:label ?typeLabel . FILTER(LANG(?typeLabel) = "en") }
  OPTIONAL { ?item p:P6801 ?bs . ?bs ps:P6801 ?beds . OPTIONAL { ?bs pq:P585 ?bedsDate } }
  OPTIONAL { ?item wdt:P749 ?parent . ?parent rdfs:label ?parentLabel . FILTER(LANG(?parentLabel) = "en") }
}`;
}

type Binding = Record<string, { value: string } | undefined>;

/** Facts per ROR id (short form) from the query's rows. */
export function parseWikidata(bindings: Binding[]): Map<string, WikidataFacts> {
  const acc = new Map<string, { qid: string; types: Set<string>; parents: Set<string>; beds: { n: number; year: number | null }[] }>();
  for (const b of bindings) {
    const ror = b.ror?.value;
    const item = b.item?.value;
    if (!ror || !item) continue;
    const a = acc.get(ror) ?? { qid: item.split("/").pop()!, types: new Set(), parents: new Set(), beds: [] };
    if (b.typeLabel?.value) a.types.add(b.typeLabel.value);
    if (b.parentLabel?.value) a.parents.add(b.parentLabel.value);
    const n = Number(b.beds?.value);
    if (Number.isFinite(n) && n > 0) {
      const year = b.bedsDate?.value ? Number(b.bedsDate.value.slice(0, 4)) : null;
      if (!a.beds.some((x) => x.n === n && x.year === year)) a.beds.push({ n, year });
    }
    acc.set(ror, a);
  }
  const out = new Map<string, WikidataFacts>();
  for (const [ror, a] of acc) {
    // The latest dated count, if recent enough; else an undated one; never an old one.
    const dated = a.beds.filter((x) => x.year !== null).sort((x, y) => (y.year ?? 0) - (x.year ?? 0));
    const beds = dated.length ? (dated[0].year! >= WIKIDATA_BEDS_FROM ? dated[0] : null) : (a.beds[0] ?? null);
    out.set(ror, { qid: a.qid, types: [...a.types].filter((t) => !GENERIC_TYPES.test(t)).sort(), beds, parents: [...a.parents].sort() });
  }
  return out;
}

export const rorShort = (id: string) => id.replace("https://ror.org/", "");

// ---------- topics (content/sites/topics.yaml), read from study titles ----------

export interface TopicDef {
  id: string;
  label: string;
  keywords: string[];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A keyword in capitals (EGFR, MET) matches only in capitals; any other in any case. Whole words only. */
function keywordRe(k: string): RegExp {
  const caseSensitive = k === k.toUpperCase() && /[A-Z]/.test(k);
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(k)}(?![\\p{L}\\p{N}])`, caseSensitive ? "u" : "iu");
}

/** Which topics a title is about. */
export function topicMatcher(topics: TopicDef[]): (title: string) => string[] {
  const compiled = topics.map((t) => ({ id: t.id, res: t.keywords.map(keywordRe) }));
  return (title) => compiled.filter((t) => t.res.some((re) => re.test(title))).map((t) => t.id);
}

/** The topics of a site's studies, most frequent first (each study counts once per topic). */
export function siteTopics(site: Pick<Site, "studies">, match: (title: string) => string[], limit = 4): { id: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const st of site.studies) for (const id of match(st.title)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts.entries()]
    .map(([id, n]) => ({ id, n }))
    .sort((a, b) => b.n - a.n || a.id.localeCompare(b.id))
    .slice(0, limit);
}


// ---------- study and sponsor views of the same search ----------

export interface StudyRow {
  key: string;
  links: StudyLink[];
  title: string;
  type: string;
  phase: string;
  status: string;
  start: string;
  sponsor: string;
  sponsorClass: string;
  registries: Registry[];
  /** Site records in the chosen countries (named or not). */
  sites: number;
  recruitingSites: number;
  countries: string[];
  /** PubMed numbers by what ties them to the study; missing when no registry of the study gives papers. */
  papers?: Record<TrialPaperKind, string[]>;
  /** The participants shown (`studyPeople`), and every registry's number. */
  people?: StudyPeople;
  participants: StudyPeople[];
}

const pmidsOf = (st: RegStudy, kind: TrialPaperKind) => (st.papers ?? []).filter((p) => p.kind === kind).map((p) => p.pmid);
/** Papers of the study itself: those that name its number and those the sponsor gave as its results; not background reading. */
export const linkedPapers = (r: StudyRow): number => (r.papers ? r.papers.named.length + r.papers.sponsor.length : 0);

/** One row per study with at least one site in the chosen countries, latest start first. */
export function studyRows(studies: RegStudy[], countries: string[]): StudyRow[] {
  const inScope = (c: string | undefined) => !!c && (countries.length === 0 || countries.includes(c));
  return studies
    .map((st) => {
      const here = st.sites.filter((l) => inScope(l.country));
      return {
        key: st.key,
        links: studyLinks(st),
        title: shownTitle(st),
        type: st.type,
        phase: st.phase,
        status: st.status,
        start: st.start,
        sponsor: st.sponsor,
        sponsorClass: st.sponsorClass,
        registries: st.registries,
        sites: here.length,
        recruitingSites: here.filter((l) => l.recruiting).length,
        // Without a named institution: where its record says it runs.
        countries: (here.length ? [...new Set(here.map((l) => l.country!))] : (st.covers ?? []).filter(inScope)).sort(),
        people: studyPeople(st),
        participants: st.participants ?? [],
        ...(st.papers ? { papers: { named: pmidsOf(st, "named"), sponsor: pmidsOf(st, "sponsor"), background: pmidsOf(st, "background") } } : {}),
      };
    })
    .filter((r) => r.countries.length > 0)
    .sort((a, b) => b.start.localeCompare(a.start) || a.key.localeCompare(b.key));
}

const SPONSOR_WORDS = /\b(pharmaceuticals?|pharma|inc|incorporated|corporation|corp|company|co|group|international|limited|llc|ltd|gmbh|ag|sa|se|plc|nv|bv|ab|as|kk|holdings?)\b/g;
/** A grouping key for sponsor names: "F. Hoffmann-La Roche AG" and "Hoffmann-La Roche" are one sponsor. */
export function sponsorKey(name: string): string {
  return normaliseName(name)
    .replace(SPONSOR_WORDS, " ")
    .split(" ")
    .filter((t, i) => !(i === 0 && t.length === 1))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface SponsorRow {
  key: string;
  name: string;
  variants: string[];
  industry: boolean;
  studies: number;
  observational: number;
  interventional: number;
  /** Studies with at least one site recruiting in the chosen countries. */
  recruiting: number;
  countries: string[];
  latestStart: string;
  /** Named institutions in the chosen countries with the most of this sponsor's studies. */
  topSites: { name: string; city: string; n: number }[];
  studyKeys: string[];
}

/** One row per lead sponsor (spellings merged), most studies first. */
export function sponsorRows(rows: StudyRow[], sites: Site[]): SponsorRow[] {
  const acc = new Map<string, { names: Map<string, number>; rows: StudyRow[] }>();
  for (const r of rows) {
    if (!r.sponsor) continue;
    const k = sponsorKey(r.sponsor) || normaliseName(r.sponsor);
    const a = acc.get(k) ?? { names: new Map<string, number>(), rows: [] as StudyRow[] };
    a.names.set(r.sponsor, (a.names.get(r.sponsor) ?? 0) + 1);
    a.rows.push(r);
    acc.set(k, a);
  }
  return [...acc.entries()]
    .map(([key, a]) => {
      const names = [...a.names.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
      const keys = new Set(a.rows.map((r) => r.key));
      const topSites = sites
        .map((s) => ({ name: s.name, city: s.city, n: s.studies.filter((st) => keys.has(st.key)).length }))
        .filter((x) => x.n > 0)
        .sort((x, y) => y.n - x.n || x.name.localeCompare(y.name))
        .slice(0, 3);
      return {
        key,
        name: names[0][0],
        variants: names.slice(1).map((n) => n[0]),
        industry: a.rows.some((r) => r.sponsorClass === "INDUSTRY"),
        studies: a.rows.length,
        observational: a.rows.filter((r) => r.type === "OBSERVATIONAL").length,
        interventional: a.rows.filter((r) => r.type === "INTERVENTIONAL").length,
        recruiting: a.rows.filter((r) => r.recruitingSites > 0).length,
        countries: [...new Set(a.rows.flatMap((r) => r.countries))].sort(),
        latestStart: a.rows.map((r) => r.start).filter(Boolean).sort().at(-1) ?? "",
        topSites,
        studyKeys: [...keys],
      };
    })
    .sort((x, y) => y.studies - x.studies || x.name.localeCompare(y.name));
}

/** CSV of the study or sponsor view, with the same source lines as the institutions CSV. */
export function viewCsv(view: "studies" | "sponsors", rows: StudyRow[] | SponsorRow[], meta: { query: string; sources: string[]; retrieved: string }): string {
  const head: (string | number)[][] = [
    ...meta.sources.map((src) => [`# Source: ${src}`]),
    ["# Real public registry data; not synthetic; not the BC Platforms partner network. Internal use."],
    [`# Retrieved: ${meta.retrieved}. Search: ${meta.query}`],
  ];
  const body: (string | number)[][] =
    view === "studies"
      ? [
          ["Study", "Title", "Type", "Phase", "Status", "Start", "Participants (whole study)", "Participants given as", "Lead sponsor", "Registries", "Sites in the chosen countries", "Recruiting sites", "Countries", "Papers that name this study (PubMed numbers, from ClinicalTrials.gov)", "Papers the sponsor entered as results", "Background papers"],
          ...(rows as StudyRow[]).map((r) => [
            r.links.map((l) => l.label).join(" "),
            r.title,
            r.type.toLowerCase(),
            r.phase,
            r.status,
            r.start,
            r.people?.n ?? "not given",
            r.people ? `${peopleKind(r.people) || "not said"} (${REGISTRIES[r.people.registry].label})` : "",
            r.sponsor,
            r.registries.map((x) => REGISTRIES[x].label).join("; "),
            r.sites,
            r.recruitingSites,
            r.countries.join("; "),
            ...(r.papers ? PAPER_KINDS.map((k) => r.papers![k].join(" ") || "none listed") : PAPER_KINDS.map(() => "not given by this registry")),
          ]),
        ]
      : [
          ["Sponsor", "Other spellings", "Industry", "Studies", "Observational", "Interventional", "Recruiting", "Countries", "Latest start", "Top sites", "Studies (ids)"],
          ...(rows as SponsorRow[]).map((r) => [
            r.name,
            r.variants.join("; "),
            r.industry ? "yes" : "no",
            r.studies,
            r.observational,
            r.interventional,
            r.recruiting,
            r.countries.join("; "),
            r.latestStart,
            r.topSites.map((x) => `${x.name}, ${x.city} (${x.n})`).join("; "),
            r.studyKeys.join(" "),
          ]),
        ];
  return [...head, ...body].map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}

/**
 * A site's topics, up to `perGroup` from each topic group (in the groups' order), so one frequent kind
 * (e.g. "advanced") does not crowd out biomarkers or treatments.
 */
export function siteTopicsByGroup(
  site: Pick<Site, "studies">,
  groups: { topics: { id: string }[] }[],
  match: (title: string) => string[],
  perGroup = 2,
): { id: string; n: number }[] {
  const all = siteTopics(site, match, Number.MAX_SAFE_INTEGER);
  return groups.flatMap((g) => {
    const ids = new Set(g.topics.map((t) => t.id));
    return all.filter((t) => ids.has(t.id)).slice(0, perGroup);
  });
}

// ---------- the studies behind a count ----------

/** Which studies a count stands for: every study, observational ones, those recruiting there, those started recently. */
export type StudyWhich = "all" | "observational" | "interventional" | "recruiting" | "recent";
export const STUDY_WHICH: Record<StudyWhich, string> = {
  all: "studies",
  observational: "observational studies",
  interventional: "interventional studies",
  recruiting: "studies recruiting now",
  recent: "studies started recently",
};
export const parseStudyWhich = (v: unknown): StudyWhich => (typeof v === "string" && Object.hasOwn(STUDY_WHICH, v) ? (v as StudyWhich) : "all");

/** One study behind a count, as the count's list shows it: its registry links, title (DRKS rules kept) and facts. */
export interface StudyListItem {
  key: string;
  links: StudyLink[];
  title: string;
  type: string;
  phase: string;
  start: string;
  sponsor: string;
  /** The status the count used, with what it is the status of. */
  status: string;
  /** For a paper: its journal and year, shown instead of a study's facts. */
  note?: string;
}

const typeWords = (st: { type: string; patientRegistry?: boolean }) =>
  st.type === "OBSERVATIONAL" ? (st.patientRegistry ? "observational, registry" : "observational") : st.type.toLowerCase() || "type not given";

/**
 * The studies an institution's count stands for, in the table's order (latest start first): exactly the studies the
 * Studies, Observational, Interventional, Recruiting now and Recent columns count, so the list always has as many as the number shows.
 */
export function siteStudyList(s: Site, which: StudyWhich, recentFrom: number): StudyListItem[] {
  return s.studies
    .filter((st) =>
      which === "observational" || which === "interventional" ? st.type === which.toUpperCase() : which === "recruiting" ? st.recruitingHere : which === "recent" ? !!st.start && Number(st.start.slice(0, 4)) >= recentFrom : true,
    )
    .map((st) => ({
      key: st.key,
      links: studyLinks(st),
      title: shownTitle(st),
      type: typeWords(st),
      phase: st.phase,
      start: st.start,
      sponsor: st.sponsor,
      status: `${st.scope === "site" ? "status at this site" : st.scope === "country" ? "status in this country" : "status of the study"}: ${st.siteStatus ? st.siteStatus.toLowerCase() : "not given"}`,
    }));
}

/** The studies a sponsor row's count stands for (Studies, Observational, Recruiting), as the sponsor view counts them. */
export function sponsorStudyList(rows: StudyRow[], sponsor: SponsorRow, which: StudyWhich): StudyListItem[] {
  const keys = new Set(sponsor.studyKeys);
  return rows
    .filter((r) => keys.has(r.key))
    .filter((r) => (which === "observational" || which === "interventional" ? r.type === which.toUpperCase() : which === "recruiting" ? r.recruitingSites > 0 : true))
    .map((r) => ({
      key: r.key,
      links: r.links,
      title: r.title,
      type: typeWords(r),
      phase: r.phase,
      start: r.start,
      sponsor: r.sponsor,
      status: `status: ${r.status ? r.status.toLowerCase() : "not given"}${r.recruitingSites ? `; recruiting at ${r.recruitingSites} ${r.recruitingSites === 1 ? "site" : "sites"} here` : ""}`,
    }));
}

/** A study known only by its registry number (shortlist snapshots keep NCT, EU CT, ISRCTN or DRKS numbers). */
export const studyRefLinks = (id: string) =>
  studyLinks(/^NCT\d/.test(id) ? { nctId: id } : /^ISRCTN\d/.test(id) ? { isrctn: id } : /^DRKS\d/.test(id) ? { drks: id } : { euCt: id });

/**
 * The search a shortlist entry is checked against: its own (since December 2026), else the shortlist's
 * (registry entries) or overview search (real-world data entries), as stored before entries kept theirs.
 */
export function entrySearch(e: { kind: string; search?: string | null }, list: { search: string; rwdSearch: string }): string {
  return e.search || (e.kind === "rwd" ? list.rwdSearch : list.search);
}

/** A shortlist's entries of one kind grouped by the search they are checked against (entries without one left out). */
export function entriesBySearch<E extends { kind: string; search?: string | null }>(
  entries: E[],
  list: { search: string; rwdSearch: string },
  kind: "registry" | "rwd",
): Map<string, E[]> {
  const out = new Map<string, E[]>();
  for (const e of entries) {
    if ((e.kind === "rwd") !== (kind === "rwd")) continue;
    const s = entrySearch(e, list);
    if (!s) continue;
    out.set(s, [...(out.get(s) ?? []), e]);
  }
  return out;
}
