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

export const STATUS_SETS = {
  recruiting: { label: "Recruiting or not yet recruiting", values: ["RECRUITING", "NOT_YET_RECRUITING"] },
  active: { label: "Recruiting, active or enrolling", values: ["RECRUITING", "NOT_YET_RECRUITING", "ACTIVE_NOT_RECRUITING", "ENROLLING_BY_INVITATION"] },
  any: { label: "Any status", values: [] as string[] },
} as const;
export type StatusSet = keyof typeof STATUS_SETS;

export interface SiteQuery {
  condition: string;
  terms: string;
  countries: string[];
  types: ("INTERVENTIONAL" | "OBSERVATIONAL")[];
  status: StatusSet;
  since: number | null;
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
  return { condition, terms, countries: [...new Set(countries)], types: [...new Set(typesRaw)] as SiteQuery["types"], status, since };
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
  /^[A-Z]{2,6}\s*\d{1,6}$/,
  /^[\d\s#.:-]+$/,
];
export const isPlaceholder = (facility: string | undefined) => {
  const f = facility ? cleanFacility(facility) : "";
  return !f || PLACEHOLDER_RES.some((re) => re.test(f));
};

const LEGAL = /\b(ggmbh|gmbh|ag|e\s?v|inc|llc|ltd|plc|sa|sas|srl|spa|bv|nv|ab|oy|as|aps|kg|ug|s\.?l\.?|s\.?r\.?o\.?)\b/g;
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
const cityKey = (c: string | undefined) => normaliseName(c ?? "");

export interface SiteStudy {
  nctId: string;
  title: string;
  type: string;
  registry: boolean;
  phases: string[];
  status: string;
  siteStatus: string;
  start: string;
  sponsor: string;
  sponsorClass: string;
}

export interface Site {
  key: string;
  name: string;
  variants: string[];
  city: string;
  country: string;
  geo: { lat: number; lon: number } | null;
  studies: SiteStudy[];
  observational: number;
  interventional: number;
  recruitingHere: number;
  recentStarts: number;
  latestStart: string;
  sponsors: { name: string; n: number }[];
  industry: number;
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
  unnamed: UnnamedGroup[];
  siteRecords: number;
  unnamedRecords: number;
  byCountry: { country: string; sites: number; studies: number; unnamedRecords: number }[];
}

export type SiteSort = "studies" | "observational" | "recruiting" | "recent";
export const SORTS: Record<SiteSort, string> = {
  studies: "Most studies",
  observational: "Most observational studies",
  recruiting: "Most recruiting here now",
  recent: "Most recent start",
};

/**
 * Groups site records from the studies into institutions. Only locations in the selected countries
 * count (all countries when none is selected). `recentFrom` is the year from which a start counts as
 * recent.
 */
export function aggregateSites(studies: CtStudy[], countries: string[], recentFrom: number): SiteResult {
  const inScope = (c: string | undefined) => !!c && (countries.length === 0 || countries.includes(c));
  const sites = new Map<string, Site & { names: Map<string, number> }>();
  const unnamed = new Map<string, UnnamedGroup>();
  let siteRecords = 0;
  let unnamedRecords = 0;
  for (const s of studies) {
    const ps = s.protocolSection;
    const base = {
      nctId: ps.identificationModule.nctId,
      title: ps.identificationModule.briefTitle ?? "",
      type: ps.designModule?.studyType ?? "",
      registry: !!ps.designModule?.patientRegistry,
      phases: ps.designModule?.phases ?? [],
      status: ps.statusModule?.overallStatus ?? "",
      start: ps.statusModule?.startDateStruct?.date ?? "",
      sponsor: ps.sponsorCollaboratorsModule?.leadSponsor?.name ?? "",
      sponsorClass: ps.sponsorCollaboratorsModule?.leadSponsor?.class ?? "",
    };
    const seen = new Set<string>();
    for (const l of ps.contactsLocationsModule?.locations ?? []) {
      if (!inScope(l.country)) continue;
      siteRecords++;
      if (isPlaceholder(l.facility)) {
        unnamedRecords++;
        const k = `${l.country}|${cityKey(l.city)}|${base.sponsor}`;
        const g = unnamed.get(k) ?? { country: l.country!, city: l.city ?? "", sponsor: base.sponsor || "Unknown sponsor", records: 0, studies: [] };
        g.records++;
        if (!g.studies.includes(base.nctId)) g.studies.push(base.nctId);
        unnamed.set(k, g);
        continue;
      }
      const facility = cleanFacility(l.facility!);
      const key = `${normaliseName(l.country!)}|${cityKey(l.city)}|${normaliseName(facility)}`;
      // One study can list the same institution more than once (departments); count the study once.
      const studyKey = `${key}|${base.nctId}`;
      const site =
        sites.get(key) ??
        ({ key, name: "", variants: [], city: l.city ?? "", country: l.country!, geo: null, studies: [], observational: 0, interventional: 0, recruitingHere: 0, recentStarts: 0, latestStart: "", sponsors: [], industry: 0, names: new Map() } as Site & {
          names: Map<string, number>;
        });
      site.names.set(facility, (site.names.get(facility) ?? 0) + 1);
      if (!site.geo && l.geoPoint) site.geo = { lat: l.geoPoint.lat, lon: l.geoPoint.lon };
      if (!seen.has(studyKey)) {
        seen.add(studyKey);
        site.studies.push({ ...base, siteStatus: l.status ?? "" });
      } else if (l.status === "RECRUITING") {
        const st = site.studies.find((x) => x.nctId === base.nctId);
        if (st) st.siteStatus = "RECRUITING";
      }
      sites.set(key, site);
    }
  }
  const out: Site[] = [...sites.values()].map((s) => {
    const names = [...s.names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const sponsorCount = new Map<string, number>();
    for (const st of s.studies) if (st.sponsor) sponsorCount.set(st.sponsor, (sponsorCount.get(st.sponsor) ?? 0) + 1);
    const latest = s.studies.map((x) => x.start).filter(Boolean).sort().at(-1) ?? "";
    s.studies.sort((a, b) => b.start.localeCompare(a.start));
    return {
      key: s.key,
      name: names[0][0],
      variants: names.slice(1).map((n) => n[0]),
      city: s.city,
      country: s.country,
      geo: s.geo,
      studies: s.studies,
      observational: s.studies.filter((x) => x.type === "OBSERVATIONAL").length,
      interventional: s.studies.filter((x) => x.type === "INTERVENTIONAL").length,
      recruitingHere: s.studies.filter((x) => x.siteStatus === "RECRUITING").length,
      recentStarts: s.studies.filter((x) => x.start && Number(x.start.slice(0, 4)) >= recentFrom).length,
      latestStart: latest,
      sponsors: [...sponsorCount.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
      industry: s.studies.filter((x) => x.sponsorClass === "INDUSTRY").length,
    };
  });
  const countryNames = [...new Set([...out.map((s) => s.country), ...[...unnamed.values()].map((u) => u.country)])];
  const byCountry = countryNames
    .map((country) => {
      const cs = out.filter((s) => s.country === country);
      return {
        country,
        sites: cs.length,
        studies: new Set(cs.flatMap((s) => s.studies.map((x) => x.nctId))).size,
        unnamedRecords: [...unnamed.values()].filter((u) => u.country === country).reduce((a, u) => a + u.records, 0),
      };
    })
    .sort((a, b) => b.sites - a.sites || a.country.localeCompare(b.country));
  return {
    studies: studies.length,
    sites: out,
    unnamed: [...unnamed.values()].sort((a, b) => b.records - a.records || a.country.localeCompare(b.country)),
    siteRecords,
    unnamedRecords,
    byCountry,
  };
}

export function sortSites(sites: Site[], sort: SiteSort): Site[] {
  const by: Record<SiteSort, (s: Site) => [number, string]> = {
    studies: (s) => [s.studies.length, s.latestStart],
    observational: (s) => [s.observational, s.latestStart],
    recruiting: (s) => [s.recruitingHere, s.latestStart],
    recent: (s) => [s.recentStarts, s.latestStart],
  };
  return [...sites].sort((a, b) => {
    const [na, la] = by[sort](a);
    const [nb, lb] = by[sort](b);
    return nb - na || lb.localeCompare(la) || b.studies.length - a.studies.length || a.name.localeCompare(b.name);
  });
}

const csvCell = (v: string | number) => {
  const s = String(v);
  // Guard against spreadsheet formula injection from registry text.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV for the internal team, with the source, its processing date and our changes stated. */
export function sitesCsv(sites: Site[], meta: { query: string; dataTimestamp: string; retrieved: string }): string {
  const lines = [
    ["# Source: ClinicalTrials.gov (U.S. National Library of Medicine). Real public registry data; not synthetic; not the BC Platforms partner network."],
    [`# Data processed by ClinicalTrials.gov: ${meta.dataTimestamp}. Retrieved: ${meta.retrieved}. Search: ${meta.query}`],
    ["# Changes made: facility names normalised (accents, case, punctuation, legal suffixes) and grouped by name, city and country; sponsor placeholders such as \"Research Site\" left out; no contact details. Internal use."],
    ["Institution", "Other spellings", "City", "Country", "Studies", "Observational", "Interventional", "Recruiting here now", "Latest start", "Top sponsors", "NCT IDs"],
    ...sites.map((s) => [
      s.name,
      s.variants.join("; "),
      s.city,
      s.country,
      s.studies.length,
      s.observational,
      s.interventional,
      s.recruitingHere,
      s.latestStart,
      s.sponsors.slice(0, 3).map((x) => `${x.name} (${x.n})`).join("; "),
      s.studies.map((x) => x.nctId).join(" "),
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
