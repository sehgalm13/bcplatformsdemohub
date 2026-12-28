/**
 * Site Intelligence, real-world data mode: datasets from the HDR UK Innovation Gateway
 * (healthdatagateway.org, Health Data Research UK). Pure functions, unit-tested. Public catalogue
 * metadata declared by data custodians (no patient data), not the BC Platforms partner network.
 * `compactHdr` keeps only the fields listed in its comment: it never reads the dataset's contact point,
 * the resource creators (people), the access rights text or any other free text except the abstract and
 * description, which are reduced to their distinct words (emails and web addresses removed) for condition matching and
 * never shown.
 */
import { allWordsIn, naming, queryNames } from "./disease-names";
import { ALL_COUNTRIES, csvCell, normaliseName, type RorCandidate, type RorMatch } from "./site-intel-model";
import { acceptRorForInstitution } from "./rwd-model";

/** One active Gateway dataset, the fields the tool keeps. */
export interface HdrDataset {
  /** Gateway dataset ID (the /en/dataset/<id> address). */
  id: string;
  title: string;
  /** The publisher (data custodian) as named on the Gateway. */
  publisher: string;
  /** The publisher's key (from its name, "h:..."). */
  holderId: string;
  /** "Health and disease", "Treatments/Interventions", "Registry" ... */
  types: string[];
  /** Disease areas and other sub-types ("Cancer", "Respiratory" ...). */
  subTypes: string[];
  keywords: string[];
  /** Distinct words of the abstract and description (emails and web addresses removed): for matching only, never shown. */
  descWords: string;
  countries: string[];
  /** Places named in the coverage that are not countries (nations of the UK, regions, boroughs). */
  areas: string[];
  /** Declared population size (persons), null when not given. */
  population: number | null;
  /** Data standards the dataset conforms to ("OMOP", "NHS DATA DICTIONARY", "LOCAL" ...). */
  standards: string[];
  /** How the data is accessed ("TRE/SDE", "Direct access", "Varies based on project" ...). */
  access: string;
  start: string;
  end: string;
  /** How often it is updated ("Static", "Monthly" ...). */
  periodicity: string;
  /** The Gateway's last change of the dataset (YYYY-MM-DD). */
  updated: string;
}

/** A publisher: name and the countries of its datasets, and its ROR organisation once matched. */
export interface HdrInstitution {
  id: string;
  name: string;
  countries: string[];
  ror?: RorMatch | null;
}

/** The Gateway's raw dataset (v2 list with metadata), the parts `compactHdr` reads. */
export interface HdrRaw {
  id: number | string;
  status?: string;
  updated?: string;
  latest_metadata?: { metadata?: { metadata?: HdrMeta } | null } | null;
}
interface HdrMeta {
  summary?: { title?: string; publisher?: { name?: string } | null; datasetType?: string | null; datasetSubType?: string | null; keywords?: string | null; abstract?: string | null; description?: string | null; populationSize?: number | null };
  coverage?: { spatial?: string | null } | null;
  provenance?: { temporal?: { startDate?: string | null; endDate?: string | null; accrualPeriodicity?: string | null } | null } | null;
  accessibility?: { access?: { accessServiceCategory?: string | null } | null; formatAndStandards?: { conformsTo?: string | null } | null } | null;
  observations?: { observedNode?: string; measuredProperty?: string; measuredValue?: number | null }[] | null;
}

/** The Gateway separates several values with ";,;" (and keywords sometimes with commas). */
const multi = (v: string | null | undefined) =>
  (v ?? "")
    .split(/;,;/)
    .map((x) => x.trim())
    .filter(Boolean);
const NOT_A_VALUE = /^(none|null|not applicable|others?|n\/a|-)$/i;

const UK_PARTS = /^(united kingdom( of great britain and northern ireland)?|uk|great britain|gb|england|scotland|wales|northern ireland)$/i;
const UK_NATIONS = /^(england|scotland|wales|northern ireland)$/i;
const US_PARTS = /^(us|usa|united states( of america)?)$/i;
/** Countries outside the search form's list that the Gateway names (shown, but not offered as filters). */
const OTHER_COUNTRIES = new Set([
  "Pakistan", "Malaysia", "Bangladesh", "Sri Lanka", "Nepal", "Nigeria", "Kenya", "South Africa", "Uganda", "Ghana", "Malawi", "Tanzania",
  "Ethiopia", "Zambia", "Zimbabwe", "Vietnam", "Indonesia", "Philippines", "Thailand", "Mexico", "Argentina", "Chile", "Colombia", "Peru",
  "New Zealand", "Singapore", "Hong Kong", "Saudi Arabia", "Egypt", "Jersey", "Guernsey", "Isle of Man",
]);

/** A coverage part: a geonames address becomes its place name ("west-midlands" to "West Midlands"). */
function placeName(part: string): string {
  const m = part.match(/geonames\.org\/\d+\/([a-z0-9-]+)\.html/i);
  if (!m) return part.trim();
  return m[1]
    .split("-")
    .map((w) => (["of", "and", "the"].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/**
 * Countries and other places from the Gateway's spatial coverage ("United Kingdom,England,West
 * Midlands;,;US", geonames addresses). The UK's nations count as the United Kingdom and are kept as
 * areas too; places that are not countries are areas. Nothing is guessed: a dataset that names only a
 * region has no country.
 */
export function hdrPlaces(spatial: string | null | undefined): { countries: string[]; areas: string[] } {
  const countries: string[] = [];
  const areas: string[] = [];
  const add = (list: string[], x: string) => {
    if (!list.includes(x)) list.push(x);
  };
  for (const raw of multi(spatial).flatMap((x) => (/geonames\.org/i.test(x) ? [x] : x.split(",")))) {
    const p = placeName(raw);
    if (!p || NOT_A_VALUE.test(p) || /^national$/i.test(p) || /^https?:/i.test(p)) continue;
    // UK statistical area codes (GSS: E, W, S or N and eight digits, as in "E08000035") name a UK area.
    if (/^[EWSN]\d{8}$/.test(p)) {
      add(countries, "United Kingdom");
      continue;
    }
    if (UK_PARTS.test(p)) {
      add(countries, "United Kingdom");
      if (UK_NATIONS.test(p)) add(areas, p.replace(/\b\w/g, (c) => c.toUpperCase()));
    } else if (US_PARTS.test(p)) add(countries, "United States");
    else if (ALL_COUNTRIES.includes(p) || OTHER_COUNTRIES.has(p)) add(countries, p);
    else if (/^punjab \(india\)$/i.test(p)) {
      add(countries, "India");
      add(areas, "Punjab");
    } else if (p.length <= 80) add(areas, p);
  }
  return { countries, areas };
}

/** Distinct words of a free text, with emails and web addresses removed first (for matching only). */
export function textWords(s: string | null | undefined): string {
  const clean = (s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\S+@\S+/g, " ")
    .replace(/\b(https?:\/\/|www\.)\S+/gi, " ");
  const seen = new Set<string>();
  for (const w of clean.split(/[^\p{L}\p{N}]+/u)) if (w && w.length <= 40) seen.add(w);
  return [...seen].join(" ");
}

const isoDay = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : "");

/**
 * The fields the tool keeps from a Gateway dataset: ID, title, publisher name, dataset type and
 * sub-type, keywords, the distinct words of the abstract and description (matching only), spatial coverage, population size
 * (or the declared count of persons), data standards, access category, start and end, update
 * frequency and the last change. Never read: the contact point, resource creators, access rights and
 * other free text. Null for a dataset that is not active or has no title.
 */
export function compactHdr(r: HdrRaw): HdrDataset | null {
  if (r.status && r.status !== "ACTIVE") return null;
  const m = r.latest_metadata?.metadata?.metadata;
  const s = m?.summary;
  const title = (s?.title ?? "").trim();
  if (!m || !s || !title) return null;
  const publisher = (s.publisher?.name ?? "").trim();
  const { countries, areas } = hdrPlaces(m.coverage?.spatial);
  const persons = (m.observations ?? [])
    .filter((o) => /^persons$/i.test(o.observedNode ?? "") && /^count$/i.test(o.measuredProperty ?? "") && typeof o.measuredValue === "number" && o.measuredValue > 0)
    .map((o) => o.measuredValue as number);
  const declared = typeof s.populationSize === "number" && s.populationSize > 0 ? s.populationSize : null;
  return {
    id: String(r.id),
    title,
    publisher,
    holderId: publisher ? `h:${normaliseName(publisher).replace(/ /g, "-").slice(0, 80)}` : "",
    types: multi(s.datasetType).filter((t) => !NOT_A_VALUE.test(t)),
    subTypes: [...new Set(multi(s.datasetSubType).filter((t) => !NOT_A_VALUE.test(t)))],
    keywords: [
      ...new Set(
        multi(s.keywords)
          .flatMap((k) => k.split(/\s*[·,]\s*/))
          .map((k) => k.trim())
          .filter((k) => k && !/^syndicated_import$/i.test(k) && !/@|https?:/i.test(k) && k.length <= 80),
      ),
    ],
    descWords: textWords(`${s.abstract ?? ""} ${s.description ?? ""}`),
    countries,
    areas,
    population: declared ?? (persons.length ? Math.max(...persons) : null),
    standards: [...new Set(multi(m.accessibility?.formatAndStandards?.conformsTo).filter((x) => !/^none$/i.test(x)))],
    access: (m.accessibility?.access?.accessServiceCategory ?? "").trim().replace(/^null$/i, ""),
    start: isoDay(m.provenance?.temporal?.startDate),
    end: isoDay(m.provenance?.temporal?.endDate),
    periodicity: (m.provenance?.temporal?.accrualPeriodicity ?? "").trim().replace(/^(other|null|none)$/i, ""),
    updated: isoDay(r.updated),
  };
}

/** A publisher for each holder key (countries from its datasets). */
export function hdrHolders(datasets: HdrDataset[]): Record<string, HdrInstitution> {
  const out: Record<string, HdrInstitution> = {};
  for (const d of datasets) {
    if (!d.holderId) continue;
    const e = (out[d.holderId] ??= { id: d.holderId, name: d.publisher, countries: [] });
    for (const c of d.countries) if (!e.countries.includes(c)) e.countries.push(c);
  }
  return out;
}

const NAME_STOP = new Set(["the", "of", "and", "for", "in", "at", "nhs", "s"]);
/**
 * Accepts a ROR candidate for a Gateway publisher: the catalogue rule (`acceptRorForInstitution`,
 * without a website) and, in addition, every word of the publisher's name (brackets aside) among the
 * organisation's names, so "University College London Hospital" is not taken for University College
 * London. Publishers whose datasets name no country are asked within the United Kingdom.
 */
export function acceptRorForCustodian(inst: Pick<HdrInstitution, "name" | "countries">, items: RorCandidate[]): RorMatch | null {
  const countries = inst.countries.length ? inst.countries : ["United Kingdom"];
  const m = acceptRorForInstitution({ name: inst.name, countries, website: "" }, items);
  if (!m) return null;
  const o = items.find((c) => c.organization.id === m.id)?.organization;
  if (!o) return null;
  const pool = new Set(o.names.flatMap((n) => normaliseName(n.value).split(" ")));
  const want = normaliseName(inst.name.replace(/\(.*?\)/g, " "))
    .split(" ")
    .filter((w) => w && !NAME_STOP.has(w));
  const has = (w: string) => pool.has(w) || [...pool].some((p) => w.length >= 4 && p.length >= 4 && (p.startsWith(w) || w.startsWith(p)));
  return want.every(has) ? m : null;
}

// ---------- the search ----------

export interface HdrQuery {
  condition: string;
  /** All names of the disease (`withAllNames`). */
  names?: string[];
  countries: string[];
  types: string[];
  /** "omop": conforms to OMOP. */
  standard: "any" | "omop";
  access: string[];
  minPopulation: number | null;
  /** Keep datasets whose abstract or description mentions the condition but whose title, keywords and sub-type do not. */
  description: boolean;
  holder: string;
}

export class HdrQueryError extends Error {}
const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+&]*$/u;

export function parseHdrQuery(q: Record<string, string | string[] | undefined>): HdrQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const condition = one("condition").trim();
  if (condition.length > 120 || !TEXT_RE.test(condition)) throw new HdrQueryError("Condition can use letters, digits, spaces and . , ' ( ) - / + & only (120 characters at most).");
  const text = (list: string[], what: string) => {
    for (const x of list) if (x.length > 80 || !TEXT_RE.test(x)) throw new HdrQueryError(`Unknown ${what}.`);
    return [...new Set(list)];
  };
  const countries = text(many("countries"), "country");
  const types = text(many("htypes"), "dataset type");
  const access = many("access");
  for (const a of access) if (a.length > 80 || !/^[\p{L}\p{N} .,'()\-/+]*$/u.test(a)) throw new HdrQueryError("Unknown access category.");
  const standard = (one("std") || "any") as HdrQuery["standard"];
  if (!["any", "omop"].includes(standard)) throw new HdrQueryError("Unknown data standard choice.");
  const minRaw = one("minpop");
  const minPopulation = minRaw ? Number(minRaw) : null;
  if (minPopulation !== null && (!Number.isInteger(minPopulation) || minPopulation < 0)) throw new HdrQueryError("Minimum population must be a whole number.");
  const holder = one("holder").trim();
  if (holder && !/^h:[a-z0-9-]{1,80}$/.test(holder)) throw new HdrQueryError("Unknown data custodian.");
  return { condition, countries, types, standard, access: [...new Set(access)], minPopulation, description: one("desc") !== "0", holder };
}

/** How a dataset answers the condition: named in its title, keywords or sub-type, or only in its abstract or description; "any" when no condition was given. */
export type HdrMatchKind = "named" | "description" | "any";

export function hdrMatch(d: HdrDataset, q: HdrQuery): HdrMatchKind | null {
  if (q.holder && d.holderId !== q.holder) return null;
  // A dataset that names no country is kept (its coverage names only a region): the page says so.
  if (q.countries.length && d.countries.length && !d.countries.some((c) => q.countries.includes(c))) return null;
  if (q.types.length && !d.types.some((t) => q.types.includes(t))) return null;
  if (q.standard === "omop" && !d.standards.some((x) => /omop/i.test(x))) return null;
  if (q.access.length && !q.access.includes(d.access)) return null;
  if (q.minPopulation !== null && !(d.population !== null && d.population >= q.minPopulation)) return null;
  if (!q.condition) return "any";
  const own = naming(queryNames(q), [d.title, ...d.keywords, ...d.subTypes].join(" ; "));
  // Only the opposite, or another type of it, is another disease.
  if (own !== "unnamed") return own === "named" ? "named" : null;
  if (q.description && allWordsIn(queryNames(q), d.descWords)) return "description";
  return null;
}

export interface HdrRow extends HdrDataset {
  match: HdrMatchKind;
  holderRor?: RorMatch | null;
}

const RANK: Record<HdrMatchKind, number> = { named: 0, description: 1, any: 0 };

/** The matching datasets: named first, then mentioned in the description; then by population size. */
export function hdrRows(datasets: HdrDataset[], institutions: Record<string, HdrInstitution>, q: HdrQuery): HdrRow[] {
  const rows: HdrRow[] = [];
  for (const d of datasets) {
    const match = hdrMatch(d, q);
    if (!match) continue;
    rows.push({ ...d, match, holderRor: institutions[d.holderId]?.ror ?? null });
  }
  return rows.sort((a, b) => RANK[a.match] - RANK[b.match] || (b.population ?? -1) - (a.population ?? -1) || a.title.localeCompare(b.title));
}

/** Values present in the copy, most frequent first (the form's choices). */
export function hdrChoices(datasets: HdrDataset[]): { types: { v: string; n: number }[]; access: { v: string; n: number }[]; countries: { v: string; n: number }[] } {
  const count = (f: (d: HdrDataset) => string[]) => {
    const c = new Map<string, number>();
    for (const d of datasets) for (const v of new Set(f(d))) if (v) c.set(v, (c.get(v) ?? 0) + 1);
    return [...c.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n || a.v.localeCompare(b.v));
  };
  return { types: count((d) => d.types), access: count((d) => [d.access]), countries: count((d) => d.countries) };
}

/** Datasets per ROR organisation of their publisher, for the cross-reference in registry mode. */
export function hdrByRor(datasets: HdrDataset[], institutions: Record<string, HdrInstitution>): Map<string, { holderId: string; names: string[] }> {
  const out = new Map<string, { holderId: string; names: string[] }>();
  for (const d of datasets) {
    const ror = institutions[d.holderId]?.ror?.id;
    if (!ror) continue;
    const e = out.get(ror) ?? { holderId: d.holderId, names: [] };
    e.names.push(d.title);
    out.set(ror, e);
  }
  return out;
}

export const hdrDatasetUrl = (id: string) => `https://healthdatagateway.org/en/dataset/${encodeURIComponent(id)}`;
export const hdrStandardLabel = (d: Pick<HdrDataset, "standards">) => (d.standards.length ? d.standards.join("; ") : "Not given");
export const hdrPeriod = (d: Pick<HdrDataset, "start" | "end">) => (d.start || d.end ? `${d.start.slice(0, 4) || "?"}–${d.end.slice(0, 4) || "ongoing"}` : "");

export function hdrCsv(rows: HdrRow[], meta: { query: string; source: string }): string {
  const lines: (string | number)[][] = [
    [`Source: ${meta.source}`],
    ["Real public catalogue metadata (declared by data custodians), not patient data and not the BC Platforms partner network. Internal use only."],
    [`Search: ${meta.query}`],
    [],
    ["Dataset", "Gateway ID", "Link", "Matches the condition", "Data custodian (publisher)", "Custodian ROR ID", "Dataset types", "Sub-types", "Countries", "Areas", "Population size", "Data standards", "Access", "Start", "End", "Update frequency", "Last updated"],
    ...rows.map((r) => [
      r.title,
      r.id,
      hdrDatasetUrl(r.id),
      r.match === "named" ? "Names it (title, keywords or sub-type)" : r.match === "description" ? "Mentioned in its description only" : "",
      r.publisher,
      r.holderRor?.id ?? "",
      r.types.join("; "),
      r.subTypes.join("; "),
      r.countries.join("; ") || "Not stated",
      r.areas.join("; "),
      r.population ?? "",
      r.standards.join("; "),
      r.access,
      r.start,
      r.end,
      r.periodicity,
      r.updated,
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
