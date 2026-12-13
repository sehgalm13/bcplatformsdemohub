/**
 * Site Intelligence: candidate sites for an RWE study from ClinicalTrials.gov study records.
 * Pure functions, unit-tested. Real public registry data (not synthetic, no patient data): facility
 * names are normalised and grouped by name, city and country; sponsor placeholders ("Research
 * Site", "Novartis Investigative Site") are kept apart, since they do not name an institution.
 * No contact details are read or shown.
 */

/** The study fields the tool asks ClinicalTrials.gov for (no contacts). */
export const CTGOV_FIELDS = [
  "NCTId",
  "BriefTitle",
  "OverallStatus",
  "Phase",
  "StudyType",
  "PatientRegistry",
  "LeadSponsorName",
  "LeadSponsorClass",
  "StartDate",
  "LastUpdatePostDate",
  "EnrollmentCount",
  "LocationFacility",
  "LocationCity",
  "LocationCountry",
  "LocationStatus",
  "LocationGeoPoint",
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

export type Registry = "ctgov" | "ctis" | "isrctn";
export const REGISTRIES: Record<Registry, { label: string; short: string }> = {
  ctgov: { label: "ClinicalTrials.gov", short: "CT.gov" },
  ctis: { label: "EU CTIS", short: "CTIS" },
  isrctn: { label: "ISRCTN", short: "ISRCTN" },
};
export const REGISTRY_ORDER: Registry[] = ["ctgov", "ctis", "isrctn"];
/** How precise a status is: the site's own, the trial's in that country, or the study's. */
export type StatusScope = "site" | "country" | "study";
const SCOPE_RANK: Record<StatusScope, number> = { site: 3, country: 2, study: 1 };
export type StatusSet = keyof typeof STATUS_SETS;

export interface SiteQuery {
  condition: string;
  terms: string;
  countries: string[];
  types: ("INTERVENTIONAL" | "OBSERVATIONAL")[];
  status: StatusSet;
  since: number | null;
  /** Registries to search; both when none is chosen. */
  registries: Registry[];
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
  if (!(status in STATUS_SETS)) throw new SiteQueryError(`Unknown status: ${status}`);
  const sinceRaw = one("since");
  const since = sinceRaw ? Number(sinceRaw) : null;
  if (since !== null && (!Number.isInteger(since) || since < 1990 || since > 2100)) throw new SiteQueryError("Start year must be between 1990 and 2100.");
  const regs = many("registries");
  for (const r of regs) if (!(r in REGISTRIES)) throw new SiteQueryError(`Unknown registry: ${r}`);
  const registries = (regs.length ? REGISTRY_ORDER.filter((r) => regs.includes(r)) : [...REGISTRY_ORDER]) as Registry[];
  const topic = one("topic").trim() || null;
  if (topic && !/^[a-z0-9-]{1,40}$/.test(topic)) throw new SiteQueryError("Unknown topic.");
  return { condition, terms, countries: [...new Set(countries)], types: [...new Set(typesRaw)] as SiteQuery["types"], status, since, registries, topic };
}

const quoteArea = (v: string) => `"${v.replace(/"/g, "")}"`;

/** The ClinicalTrials.gov API v2 query parameters for a search (without paging). */
export function ctgovParams(q: SiteQuery): URLSearchParams {
  const p = new URLSearchParams();
  p.set("query.cond", q.condition);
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
    identificationModule: { nctId: string; briefTitle?: string };
    statusModule?: { overallStatus?: string; startDateStruct?: { date?: string }; lastUpdatePostDateStruct?: { date?: string } };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string; class?: string } };
    designModule?: { studyType?: string; phases?: string[]; patientRegistry?: boolean; enrollmentInfo?: { count?: number } };
    contactsLocationsModule?: { locations?: CtLocation[] };
  };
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
  /^[\d\s#.:-]+$/,
];
export const isPlaceholder = (facility: string | undefined) => {
  const f = facility ? cleanFacility(facility) : "";
  return !f || PLACEHOLDER_RES.some((re) => re.test(f));
};

const LEGAL = /\b(aoer|koer|kdoer|ggmbh|gmbh|ag|e\s?v|inc|llc|ltd|plc|sa|sas|srl|spa|bv|nv|ab|oy|as|aps|kg|ug|s\.?l\.?|s\.?r\.?o\.?)\b/g;
/** A grouping key for a facility name: transliterated, lower case, no punctuation or legal suffixes. */
export function normaliseName(name: string): string {
  return name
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
const cityKey = (c: string | undefined) => normaliseName((c ?? "").replace(/\(.*?\)/g, " "));

/**
 * A name that starts with its own city ("Caen - CHU", "Lyon - Centre Léon Bérard"), as some sponsors
 * register sites: the name without the city, for grouping. Other names are returned as they are.
 */
export function withoutCityPrefix(facility: string, city: string | undefined): string {
  const m = facility.match(/^(.+?)\s+[-–]\s+(.+)$/);
  return m && city && sameCity(m[1], city) ? m[2].trim() : facility;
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
  registries: Registry[];
  title: string;
  type: string;
  patientRegistry: boolean;
  phase: string;
  status: string;
  /** YYYY-MM or YYYY-MM-DD. */
  start: string;
  sponsor: string;
  sponsorClass: string;
  sites: RegSite[];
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

export function fromCtgov(s: CtStudy): RegStudy {
  const ps = s.protocolSection;
  const nctId = ps.identificationModule.nctId;
  return {
    key: nctId,
    nctId,
    registries: ["ctgov"],
    title: ps.identificationModule.briefTitle ?? "",
    type: ps.designModule?.studyType ?? "",
    patientRegistry: !!ps.designModule?.patientRegistry,
    phase: ctgovPhase(ps.designModule?.phases),
    status: ctgovStatus(ps.statusModule?.overallStatus),
    start: ps.statusModule?.startDateStruct?.date ?? "",
    sponsor: ps.sponsorCollaboratorsModule?.leadSponsor?.name ?? "",
    sponsorClass: ps.sponsorCollaboratorsModule?.leadSponsor?.class ?? "",
    sites: (ps.contactsLocationsModule?.locations ?? []).map((l) => ({
      name: l.facility,
      city: l.city,
      country: l.country,
      status: ctgovStatus(l.status),
      recruiting: l.status === "RECRUITING",
      scope: "site",
      registry: "ctgov",
      geo: l.geoPoint ? { lat: l.geoPoint.lat, lon: l.geoPoint.lon } : undefined,
    })),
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
  /** "Germany:5": a member state and the trial's status code there. */
  trialCountries?: string[];
  trialPhase?: string;
  decisionDateOverall?: string;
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
        name: ts.organisationAddressInfo?.organisation?.name,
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
    sponsor: sponsor?.organisation?.name ?? "",
    sponsorClass: sponsor?.isCommercial || sponsor?.organisation?.type === "Pharmaceutical company" ? "INDUSTRY" : "OTHER",
    sites,
  };
}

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
export function mergeStudies(...lists: RegStudy[][]): RegStudy[] {
  const out: RegStudy[] = [];
  const byNct = new Map<string, RegStudy>();
  for (const list of lists)
    for (const st of list) {
      const match = st.nctId ? byNct.get(st.nctId) : undefined;
      if (match) {
        match.euCt ??= st.euCt;
        match.isrctn ??= st.isrctn;
        match.registries = REGISTRY_ORDER.filter((r) => match.registries.includes(r) || st.registries.includes(r));
        match.sites.push(...st.sites);
      } else {
        const copy = { ...st, sites: [...st.sites], registries: [...st.registries] };
        out.push(copy);
        if (st.nctId) byNct.set(st.nctId, copy);
      }
    }
  return out;
}

export const studyLinks = (s: { nctId?: string; euCt?: string; isrctn?: string }) => [
  ...(s.nctId ? [{ label: s.nctId, href: `https://clinicaltrials.gov/study/${s.nctId}` }] : []),
  ...(s.euCt ? [{ label: s.euCt, href: `https://euclinicaltrials.eu/ctis-public/view/${s.euCt}` }] : []),
  ...(s.isrctn ? [{ label: s.isrctn, href: `https://www.isrctn.com/${s.isrctn}` }] : []),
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

export type SiteSort = "studies" | "observational" | "recruiting" | "recent" | "papers";
export const SORTS: Record<SiteSort, string> = {
  studies: "Most studies",
  observational: "Most observational studies",
  recruiting: "Most recruiting now",
  recent: "Most recent start",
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
    for (const l of locs) {
      if (!inScope(l.country)) continue;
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
      const key = aliasHit ? `alias:${aliasHit.id}` : `${normaliseName(l.country!)}|${cityNorm(l.city ?? "")}|${normaliseName(bare)}`;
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
    papers: (s) => s.papers ?? -1,
  };
  return [...sites].sort(
    (a, b) => by[sort](b) - by[sort](a) || b.latestStart.localeCompare(a.latestStart) || b.studies.length - a.studies.length || a.name.localeCompare(b.name),
  );
}

const csvCell = (v: string | number) => {
  const s = String(v);
  // Guard against spreadsheet formula injection from registry text.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV for the internal team, with each source, its date and our changes stated. */
export function sitesCsv(
  sites: Site[],
  meta: { query: string; sources: string[]; retrieved: string; papersLabel?: string; topicsOf?: (s: Site) => string },
): string {
  const lines: (string | number)[][] = [
    ...meta.sources.map((src) => [`# Source: ${src}`]),
    ["# Real public registry data; not synthetic; not the BC Platforms partner network. Internal use."],
    [`# Retrieved: ${meta.retrieved}. Search: ${meta.query}`],
    [
      "# Changes made: facility names cleaned (site numbers removed) and grouped by name, city and country across registries; sponsor placeholders such as \"Research Site\" left out; a CTIS trial that records an NCT number is counted once with that study; rows matched to the same ROR organisation combined; CTIS status is the trial's status in the country, not at the site; no investigator names or contact details.",
    ],
    ["Institution", "Other spellings", "City", "Country", "ROR ID", "ROR name", "Type (Wikidata)", "Beds (Wikidata)", "Beds year", "Registries", "Studies", "Observational", "Interventional", "Recruiting now", "Latest start", ...(meta.papersLabel ? [meta.papersLabel] : []), ...(meta.topicsOf ? ["Topics (from study titles)"] : []), "Top sponsors", "NCT numbers", "EU CT numbers", "ISRCTN numbers"],
    ...sites.map((s) => [
      s.name,
      s.variants.join("; "),
      s.city,
      s.country,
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
      ...(meta.papersLabel ? [s.papers ?? ""] : []),
      ...(meta.topicsOf ? [meta.topicsOf(s)] : []),
      s.sponsors.slice(0, 3).map((x) => `${x.name} (${x.n})`).join("; "),
      s.studies.flatMap((x) => (x.nctId ? [x.nctId] : [])).join(" "),
      s.studies.flatMap((x) => (x.euCt ? [x.euCt] : [])).join(" "),
      s.studies.flatMap((x) => (x.isrctn ? [x.isrctn] : [])).join(" "),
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
    locations?: { geonames_details?: { name?: string; country_name?: string; lat?: number; lng?: number } }[];
    relationships?: { type: string; label: string; id: string }[];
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
}

/** Accepted when ROR chose it or scored it at least this high (and every check below passes). */
export const ROR_MIN_SCORE = 0.9;
/** A lower score is enough when the city agrees and every identifying word is found. */
export const ROR_MIN_SCORE_FULL_NAME = 0.85;
/** ROR files some hospitals under the nearby city (Bron under Lyon): accepted within this distance. */
export const ROR_NEAR_KM = 25;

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
const cityNorm = (c: string) => {
  const k = cityKey(c);
  return CITY_ALIASES[k] ?? k;
};
const COUNTRY_ALIASES: Record<string, string> = { tuerkiye: "turkey", "turkey tuerkiye": "turkey", "czech republic": "czechia", "korea republic of": "south korea" };
const countryNorm = (c: string) => {
  const k = normaliseName(c);
  return COUNTRY_ALIASES[k] ?? k;
};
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
    "consorci consorcio fundacion fundacio foundation fondazione groupe gruppo grupo group hopitaux praxis gemeinschaftspraxis practice private privat"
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
  return [...new Set(tokens(name).filter((t) => !isGeneric(t) && !place.has(t) && !acr.has(t)))];
}
/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
const tokenIn = (t: string, pool: string[]) => pool.some((p) => p === t || (t.length >= 4 && p.length >= 4 && (p.startsWith(t) || t.startsWith(p))));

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
  if (!loc?.country_name || countryNorm(loc.country_name) !== countryNorm(site.country)) return null;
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
  return { ...rorOrganisation(o), score: c.score };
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
 * at most (OpenAlex slows searches with more); commas would split the filter, so they become spaces.
 */
export function openalexSearch(condition: string): string {
  const c = condition.replace(/[",]/g, " ").replace(/\s+/g, " ").trim();
  return `"${c}" AND (${RWE_TERMS.join(" OR ")})`;
}

/** The works filter for a search, a year range and OpenAlex institution ids (counted with their sub-units). */
export function openalexFilter(condition: string, from: number, to: number, institutionIds: string[]): string {
  return [
    `title_and_abstract.search:${openalexSearch(condition)}`,
    `publication_year:${from}-${to}`,
    `authorships.institutions.lineage:${institutionIds.join("|")}`,
  ].join(",");
}

/** The same papers on openalex.org, for checking a count. */
export const openalexWorksUrl = (condition: string, from: number, to: number, institutionId: string) =>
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
    sponsor: t.sponsor,
    sponsorClass: t.sponsorCommercial ? "INDUSTRY" : "OTHER",
    sites: t.centres.map((c) => ({
      name: c.name,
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
  if (q.status === "recruiting" && !(st.recruiting || st.text === "Not yet recruiting")) return false;
  if (q.status === "active" && !st.active) return false;
  if (q.types.length === 1) {
    const type = /observational/i.test(t.design) ? "OBSERVATIONAL" : /interventional/i.test(t.design) ? "INTERVENTIONAL" : "";
    if (type !== q.types[0]) return false;
  }
  if (q.since && !(t.recruitmentStart && Number(t.recruitmentStart.slice(0, 4)) >= q.since)) return false;
  return true;
}

/** The ISRCTN API query (its own search syntax): condition, optional terms, recruitment countries. */
export function isrctnQuery(q: SiteQuery): string {
  const clean = (s: string) => s.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
  const parts = [`condition:"${clean(q.condition)}"`];
  if (q.terms) parts.push(`"${clean(q.terms)}"`);
  if (q.countries.length) parts.push(`(${q.countries.map((c) => `recruitmentCountry:"${c === "Turkey (Türkiye)" ? "Turkey" : c}"`).join(" OR ")})`);
  return parts.join(" AND ");
}

/**
 * A Site Intelligence search for a synthetic-data question (storyline request, simulator): the
 * indication's name as the condition and the question's countries, where Site Intelligence knows them.
 */
export function sitesSearchHref(condition: string, countryNames: string[]): string {
  const p = new URLSearchParams({ condition });
  for (const c of countryNames) if (ALL_COUNTRIES.includes(c)) p.append("countries", c);
  return `/sites?${p.toString()}`;
}

/** One institution on the map: the registry's coordinates, else the ROR organisation's place. */
export interface MapPoint {
  key: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  studies: number;
  recruiting: number;
  /** "site": the registry's own coordinates; "city": the organisation's city (ROR). */
  precision: "site" | "city";
}

export function mapPoints(sites: Site[], limit: number): { points: MapPoint[]; withoutPlace: number } {
  const points: MapPoint[] = [];
  let withoutPlace = 0;
  for (const s of sites.slice(0, limit)) {
    const geo = s.geo ?? (s.ror?.lat !== undefined && s.ror?.lon !== undefined ? { lat: s.ror.lat, lon: s.ror.lon } : null);
    if (!geo) {
      withoutPlace++;
      continue;
    }
    points.push({
      key: s.key,
      name: s.name,
      city: s.city,
      country: s.country,
      lat: geo.lat,
      lon: geo.lon,
      studies: s.studies.length,
      recruiting: s.recruitingHere,
      precision: s.geo ? "site" : "city",
    });
  }
  return { points, withoutPlace };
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
  added: { key: string; title: string; start: string; links: { label: string; href: string }[] }[];
  removed: string[];
  recruiting: [number, number];
  papers: [number | null, number | null];
}

/** What changed for each shortlisted institution since its snapshot (only entries with a change). */
export function shortlistChanges(entries: SiteSnapshot[], sites: Site[]): EntryChange[] {
  const out: EntryChange[] = [];
  for (const e of entries) {
    const s = findSite(e, sites);
    if (!s) {
      out.push({ siteKey: e.siteKey, name: e.name, found: false, added: [], removed: [], recruiting: [e.recruiting, 0], papers: [e.papers, null] });
      continue;
    }
    const before = new Set(e.studyKeys);
    const now = new Set(s.studies.map((x) => x.key));
    const added = s.studies.filter((x) => !before.has(x.key)).map((x) => ({ key: x.key, title: x.title, start: x.start, links: studyLinks(x) }));
    const removed = e.studyKeys.filter((k) => !now.has(k));
    const papersNow = s.papers ?? null;
    const papersChanged = e.papers !== null && papersNow !== null && e.papers !== papersNow;
    if (added.length || removed.length || s.recruitingHere !== e.recruiting || papersChanged)
      out.push({ siteKey: e.siteKey, name: e.name, found: true, added, removed, recruiting: [e.recruiting, s.recruitingHere], papers: [e.papers, papersNow] });
  }
  return out;
}

/** CSV of a shortlist for the team, with the sources it came from. */
export function shortlistCsv(
  list: { name: string; purpose: string; search: string },
  entries: (SiteSnapshot & { status: string; notes: string; addedBy: string; addedAt: string })[],
): string {
  const lines: (string | number)[][] = [
    [`# Site Intelligence shortlist: ${list.name}${list.purpose ? ` (${list.purpose})` : ""}. Internal record.`],
    ["# Sources: ClinicalTrials.gov (U.S. National Library of Medicine); EU CTIS (source: European Medicines Agency); ISRCTN registry; ROR (CC0); OpenAlex (CC0)."],
    [`# Counts are as recorded when each site was added or last checked. Search: /sites?${list.search}`],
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
  links: { label: string; href: string }[];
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
}

/** One row per study with at least one site in the chosen countries, latest start first. */
export function studyRows(studies: RegStudy[], countries: string[]): StudyRow[] {
  const inScope = (c: string | undefined) => !!c && (countries.length === 0 || countries.includes(c));
  return studies
    .map((st) => {
      const here = st.sites.filter((l) => inScope(l.country));
      return {
        key: st.key,
        links: studyLinks(st),
        title: st.title,
        type: st.type,
        phase: st.phase,
        status: st.status,
        start: st.start,
        sponsor: st.sponsor,
        sponsorClass: st.sponsorClass,
        registries: st.registries,
        sites: here.length,
        recruitingSites: here.filter((l) => l.recruiting).length,
        countries: [...new Set(here.map((l) => l.country!))].sort(),
      };
    })
    .filter((r) => r.sites > 0)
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
          ["Study", "Title", "Type", "Phase", "Status", "Start", "Lead sponsor", "Registries", "Sites in the chosen countries", "Recruiting sites", "Countries"],
          ...(rows as StudyRow[]).map((r) => [
            r.links.map((l) => l.label).join(" "),
            r.title,
            r.type.toLowerCase(),
            r.phase,
            r.status,
            r.start,
            r.sponsor,
            r.registries.map((x) => REGISTRIES[x].label).join("; "),
            r.sites,
            r.recruitingSites,
            r.countries.join("; "),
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
