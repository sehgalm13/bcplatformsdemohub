/**
 * Site Intelligence, real-world data mode: data sources from the HMA-EMA Catalogue of real-world data
 * sources (catalogues.ema.europa.eu, European Medicines Agency). Pure functions, unit-tested. Public
 * catalogue metadata about data sources (no patient data), not the BC Platforms partner network.
 * Contact details and free-text descriptions on the catalogue pages are never read: `parseEmaSource`
 * keeps only the fields listed in `EMA_FIELDS`.
 */
import { ALL_COUNTRIES, allWordsIn, csvCell, distinctiveTokens, normaliseName, rorOrganisation, type RorCandidate, type RorMatch, type SiteAliasDef } from "./site-intel-model";

// ---------- reading catalogue pages ----------

export interface EmaField {
  label: string;
  items: string[];
  links: string[];
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
const text = (h: string) => decode(h.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/** The label/value pairs of a catalogue page (`<dl class="description-list-item">`: label in `<dt>`, values in `<dd>`). */
export function parseEmaFields(html: string): EmaField[] {
  const out: EmaField[] = [];
  for (const m of html.matchAll(/<dl class="description-list-item[^"]*">([\s\S]*?)<\/dl>/g)) {
    const dl = m[1];
    const label = dl.match(/<p class="label[^"]*">([\s\S]*?)<\/p>/);
    const dd = dl.match(/<dd>([\s\S]*?)<\/dd>/);
    if (!label || !dd) continue;
    const items = [...dd[1].matchAll(/<div class="field__item">([\s\S]*?)<\/div>/g)].map((x) => text(x[1])).filter(Boolean);
    const links = [...dd[1].matchAll(/href="([^"]+)"/g)].map((x) => decode(x[1]));
    const whole = text(dd[1]);
    out.push({ label: text(label[1]), items: items.length ? items : whole ? [whole] : [], links });
  }
  return out;
}

/** The page's badges and dates: domain (Human or Veterinary), "Outdated", and the last update. */
export function parseEmaHeader(html: string): { domain: string; outdated: boolean; updated: string; published: string } {
  const badges = [...html.matchAll(/<span class="[^"]*badge[^"]*"><span class="label">([^<]+)<\/span><\/span>/g)].map((x) => text(x[1]));
  const date = (label: string) => {
    const m = html.match(new RegExp(`<label class="form-label">${label}</label>\\s*<span class="field-content">([^<]+)</span>`));
    return m ? dmyToIso(m[1].trim()) : "";
  };
  return {
    domain: badges.includes("Veterinary") ? "Veterinary" : badges.includes("Human") ? "Human" : "",
    outdated: badges.includes("Outdated"),
    updated: date("Last updated"),
    published: date("First published"),
  };
}

/** "17/10/2024" to "2024-10-17"; anything else as given. */
export function dmyToIso(s: string): string {
  const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
}

/** A declared count such as "1.142.728", "29 219" or "2500" (dots and spaces are thousand separators); null when not a whole number. */
export function parseCount(s: string | undefined): number | null {
  if (!s) return null;
  const t = s.trim();
  if (!/^\d{1,3}([.\s ]\d{3})+$|^\d+$/.test(t)) return null;
  return Number(t.replace(/[.\s ]/g, ""));
}

/** Countries as the catalogue spells them, to the names Site Intelligence uses. */
const EMA_COUNTRY: Record<string, string> = {
  Türkiye: "Turkey (Türkiye)",
  Turkey: "Turkey (Türkiye)",
  "Korea, Republic of": "South Korea",
  "Taiwan, Province of China": "Taiwan",
  "United States of America": "United States",
  "Czech Republic": "Czechia",
};
export const emaCountry = (c: string) => {
  const base = c.replace(/\s*\(.*\)\s*$/, "").trim();
  return EMA_COUNTRY[base] ?? base;
};

/** One human data source, the fields the tool keeps. */
export interface EmaSource {
  /** Catalogue data source ID (the /data-source/<id> address). */
  id: string;
  node: string;
  name: string;
  acronym: string;
  holder: string;
  /** Catalogue institution ID of the data holder. */
  holderId: string;
  types: string[];
  settings: string[];
  countries: string[];
  website: string;
  firstCollection: string;
  diseaseFocus: boolean | null;
  diseases: string[];
  diseaseOther: string;
  rare: boolean | null;
  genetic: boolean | null;
  biomarker: boolean | null;
  /** Common data model the source is mapped to ("OMOP", "Sentinel" ...), "" when none, null when not given. */
  cdm: string | null;
  cdmVersion: string;
  cdmStatus: string;
  linkage: boolean | null;
  refresh: string;
  population: number | null;
  activePopulation: number | null;
  /** True when no total was declared and `population` is the largest age group (so the total is at least that). */
  populationIsMin: boolean;
  /** "DARWIN EU data partner?" as declared in the catalogue. */
  darwin: boolean | null;
  outdated: boolean;
  /** Catalogue's "Last updated" (YYYY-MM-DD). */
  updated: string;
  /** Sitemap lastmod when read, to know when to read again. */
  lastmod: string;
}

/** The labels read from the four tabs; everything else (contact details, descriptions) is ignored. */
export const EMA_FIELDS = [
  "Data source ID",
  "Name of data source",
  "Data source acronym",
  "Data holder",
  "Data source type",
  "Care setting",
  "Data source website",
  "Data source countries",
  "Data source time span",
  "Disease information",
  "Disease details",
  "Disease details, other",
  "Rare diseases",
  "Genetic data",
  "Biomarker data",
  "Linkage",
  "Data source refresh",
  "CDM mapping",
  "CDM name",
  "Data source ETL CDM version",
  "Data source ETL status",
  "Population size",
  "Active population size",
  "DARWIN EU data partner?",
] as const;

const yesNo = (v: string | undefined): boolean | null => {
  if (!v) return null;
  if (/^(yes|captured)$/i.test(v)) return true;
  if (/^(no|not captured)$/i.test(v)) return false;
  return null;
};

/** A data source from its four tabs (administrative details, data elements, quantitative descriptors, data flows). */
export function parseEmaSource(
  pages: { admin: string; elements: string; quantitative: string; flows: string },
  meta: { id: string; node: string; lastmod: string },
): EmaSource | null {
  const fields = new Map<string, EmaField>();
  for (const html of [pages.admin, pages.elements, pages.quantitative, pages.flows])
    for (const f of parseEmaFields(html)) if ((EMA_FIELDS as readonly string[]).includes(f.label) && !fields.has(f.label)) fields.set(f.label, f);
  const one = (l: string) => fields.get(l)?.items[0] ?? "";
  const many = (l: string) => fields.get(l)?.items ?? [];
  const header = parseEmaHeader(pages.admin);
  const name = one("Name of data source");
  if (!name || header.domain === "Veterinary") return null;
  const holderLink = fields.get("Data holder")?.links.find((l) => /\/institution\/\d+/.test(l)) ?? "";
  const cdmMapped = yesNo(one("CDM mapping"));
  const span = one("Data source time span").match(/First collection:\s*(\d{2}\/\d{2}\/\d{4})/);
  return {
    id: meta.id,
    node: meta.node,
    name,
    acronym: one("Data source acronym"),
    holder: one("Data holder"),
    holderId: holderLink.match(/\/institution\/(\d+)/)?.[1] ?? "",
    types: many("Data source type").filter((t) => t !== "Other"),
    settings: many("Care setting"),
    countries: [...new Set(many("Data source countries").map(emaCountry))],
    website: fields.get("Data source website")?.links[0] ?? "",
    firstCollection: span ? dmyToIso(span[1]) : "",
    diseaseFocus: yesNo(one("Disease information")),
    diseases: many("Disease details"),
    diseaseOther: one("Disease details, other"),
    rare: yesNo(one("Rare diseases")),
    genetic: yesNo(one("Genetic data")),
    biomarker: yesNo(one("Biomarker data")),
    cdm: cdmMapped === true ? one("CDM name") || "Yes (name not given)" : cdmMapped === false ? "" : null,
    cdmVersion: one("Data source ETL CDM version"),
    cdmStatus: one("Data source ETL status"),
    linkage: yesNo(one("Linkage")),
    refresh: one("Data source refresh"),
    population: parseCount(one("Population size")),
    activePopulation: parseCount(one("Active population size")),
    populationIsMin: false,
    darwin: yesNo(one("DARWIN EU data partner?")),
    outdated: header.outdated,
    updated: header.updated,
    lastmod: meta.lastmod,
  };
}

/** A data holder's institution page: the fields the tool keeps. */
export interface EmaInstitution {
  id: string;
  name: string;
  countries: string[];
  type: string;
  website: string;
  ror?: RorMatch | null;
}

export function parseEmaInstitution(html: string, id: string): EmaInstitution | null {
  const f = new Map(parseEmaFields(html).map((x) => [x.label, x]));
  const name = f.get("Institution full name and acronym")?.items[0] ?? "";
  if (!name) return null;
  return {
    id,
    name,
    countries: (f.get("Institution countries")?.items ?? []).map(emaCountry),
    type: f.get("Type of institution")?.items[0] ?? "",
    website: f.get("Institution website")?.links[0] ?? f.get("Institution website")?.items[0] ?? "",
  };
}

/** The sitemap's data source addresses with their last change. */
export function parseEmaSitemap(xml: string): { id: string; lastmod: string }[] {
  return [...xml.matchAll(/<loc>https:\/\/catalogues\.ema\.europa\.eu\/data-source\/(\d+)<\/loc>\s*(?:<lastmod>([^<]+)<\/lastmod>)?/g)].map((m) => ({ id: m[1], lastmod: m[2] ?? "" }));
}

/**
 * Pages to read: data sources that are new, or changed on a later day than the copy we hold (veterinary
 * ones are remembered and skipped). Days are compared, as the export gives dates and the sitemap times.
 */
export function emaToRead(listed: { id: string; lastmod: string }[], known: Record<string, { lastmod: string }>): string[] {
  return listed.filter((l) => !known[l.id] || l.lastmod.slice(0, 10) > known[l.id].lastmod.slice(0, 10)).map((l) => l.id);
}

// ---------- the catalogue's own export (.xlsx, downloaded by a person from its search page) ----------

/** Columns of the export's "Data_sources" sheet the tool reads; contact columns are never read. */
export const EXPORT_COLUMNS = [
  "Data Source ID",
  "Data source name",
  "Data source acronym",
  "Data holder",
  "Data source domain",
  "Data source type",
  "Care setting",
  "Data source countries",
  "Data Source website",
  "First collection",
  "Disease information",
  "Disease information collected",
  "Disease information collected, other",
  "Rare diseases",
  "Genetic data",
  "Biomarker data",
  "Data source refresh",
  "DARWIN EU data partner?",
  "Outdated",
  "Date of last update",
  "Last published",
] as const;

const split = (v: string | undefined) =>
  (v ?? "")
    .split(/;\s*/)
    .map((x) => x.trim())
    .filter(Boolean);

/** Population from the age-group sheet: a declared total (no group, or "All"), else the largest group (a lower bound). */
function populationOf(groups: { group: string; size: number | null; active: number | null }[]): { population: number | null; active: number | null; isMin: boolean } {
  const total = groups.find((g) => !g.group || /^all$/i.test(g.group));
  if (total && total.size !== null) return { population: total.size, active: total.active, isMin: false };
  const sizes = groups.map((g) => g.size).filter((x): x is number => x !== null);
  const actives = groups.map((g) => g.active).filter((x): x is number => x !== null);
  if (!sizes.length) return { population: null, active: null, isMin: false };
  return { population: Math.max(...sizes), active: actives.length ? Math.max(...actives) : null, isMin: true };
}

/**
 * Data sources from the catalogue's export workbook (sheets Data_sources, CDM_Mapping,
 * Data_source_linkage, Population_Size_By_Age_Group). Reads only EXPORT_COLUMNS and the data model,
 * linkage and population columns: contact names and emails in the export are never read. Veterinary
 * rows are left out. Data holders get a name key (the export has no institution ID).
 */
export function fromEmaExport(sheets: Map<string, string[][]>): { sources: EmaSource[]; problems: string[] } {
  const problems: string[] = [];
  const main = sheets.get("Data_sources");
  if (!main || main.length < 2) return { sources: [], problems: ["The workbook has no Data_sources sheet: is this the HMA-EMA catalogue's data source export?"] };
  const head = main[0].map((h) => h.trim());
  const missing = EXPORT_COLUMNS.filter((c) => !head.includes(c) && c !== "Last published");
  if (missing.length) return { sources: [], problems: [`The Data_sources sheet lacks these columns: ${missing.join(", ")}.`] };
  const col = (row: string[], name: string) => (row[head.indexOf(name)] ?? "").trim();
  const byId = <T,>(sheet: string, f: (row: string[], h: string[]) => T): Map<string, T[]> => {
    const rows = sheets.get(sheet) ?? [];
    const h = (rows[0] ?? []).map((x) => x.trim());
    const out = new Map<string, T[]>();
    const idCol = h.indexOf("Data Source ID");
    if (idCol < 0) return out;
    for (const r of rows.slice(1)) {
      const id = (r[idCol] ?? "").trim();
      if (id) out.set(id, [...(out.get(id) ?? []), f(r, h)]);
    }
    return out;
  };
  const cell = (r: string[], h: string[], name: string) => (r[h.indexOf(name)] ?? "").trim();
  const cdms = byId("CDM_Mapping", (r, h) => ({
    mapped: yesNo(cell(r, h, "CDM mapping")),
    name: cell(r, h, "CDM name"),
    other: cell(r, h, "CDM name (other)"),
    version: cell(r, h, "Data source ETL CDM version"),
    status: cell(r, h, "Data source ETL status"),
  }));
  const links = byId("Data_source_linkage", (r, h) => yesNo(cell(r, h, "Linkage")));
  const pops = byId("Population_Size_By_Age_Group", (r, h) => ({ group: cell(r, h, "Age group"), size: parseCount(cell(r, h, "Population size")), active: parseCount(cell(r, h, "Active population size")) }));
  const blank = (v: string) => !v || /^(undefined|not applicable|other|other cdm)$/i.test(v);
  const sources: EmaSource[] = [];
  for (const r of main.slice(1)) {
    const id = col(r, "Data Source ID");
    const name = col(r, "Data source name");
    if (!id || !name) continue;
    if (!/^human$/i.test(col(r, "Data source domain"))) continue;
    const c = cdms.get(id) ?? [];
    const mappedRows = c.filter((x) => x.mapped);
    const cdmNames = [...new Set(mappedRows.map((x) => (blank(x.name) ? (blank(x.other) ? "" : x.other) : x.name)).filter(Boolean))];
    const firstWith = (k: "version" | "status") => mappedRows.map((x) => x[k]).find((v) => v && !/^undefined$/i.test(v)) ?? "";
    const pop = populationOf(pops.get(id) ?? []);
    const holder = col(r, "Data holder");
    const dates = [dmyToIso(col(r, "Date of last update")), dmyToIso(col(r, "Last published"))].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    const updated = dates[dates.length - 1] ?? "";
    const lk = (links.get(id) ?? []).filter((x) => x !== null);
    sources.push({
      id,
      node: "",
      name,
      acronym: col(r, "Data source acronym"),
      holder,
      holderId: holder ? `h:${normaliseName(holder).replace(/ /g, "-").slice(0, 80)}` : "",
      types: split(col(r, "Data source type")).filter((t) => t !== "Other"),
      settings: split(col(r, "Care setting")),
      countries: [...new Set(split(col(r, "Data source countries")).map(emaCountry))],
      website: col(r, "Data Source website").split(/[\s;]+/)[0] ?? "",
      firstCollection: dmyToIso(col(r, "First collection")).slice(0, 10),
      diseaseFocus: yesNo(col(r, "Disease information")),
      diseases: split(col(r, "Disease information collected")),
      diseaseOther: col(r, "Disease information collected, other"),
      rare: yesNo(col(r, "Rare diseases")),
      genetic: yesNo(col(r, "Genetic data")),
      biomarker: yesNo(col(r, "Biomarker data")),
      cdm: mappedRows.length ? cdmNames.join("; ") || "Yes (name not given)" : c.length ? "" : null,
      cdmVersion: firstWith("version"),
      cdmStatus: firstWith("status"),
      linkage: lk.length ? lk.some(Boolean) : null,
      refresh: col(r, "Data source refresh"),
      population: pop.population,
      activePopulation: pop.active,
      populationIsMin: pop.isMin,
      darwin: yesNo(col(r, "DARWIN EU data partner?")),
      outdated: /^yes$/i.test(col(r, "Outdated")),
      updated,
      lastmod: updated,
    });
  }
  if (!sources.length) problems.push("No human data sources were found in the export.");
  return { sources, problems };
}

/** A name-keyed institution for each data holder of exported sources (countries and website taken from its sources). */
export function holdersFromSources(sources: EmaSource[]): Record<string, EmaInstitution> {
  const out: Record<string, EmaInstitution> = {};
  for (const s of sources) {
    if (!s.holderId.startsWith("h:")) continue;
    const e = (out[s.holderId] ??= { id: s.holderId, name: s.holder, countries: [], type: "", website: s.website });
    for (const c of s.countries) if (!e.countries.includes(c)) e.countries.push(c);
  }
  return out;
}

// ---------- the data holder in ROR ----------

const host = (u: string) => {
  try {
    return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/^www\d?\./, "");
  } catch {
    return "";
  }
};
/** Same website: equal hosts, or one a subdomain of the other ("chu-bordeaux.fr" and "www.chu-bordeaux.fr"). */
export function sameSite(a: string, b: string): boolean {
  const x = host(a);
  const y = host(b);
  return !!x && !!y && (x === y || x.endsWith(`.${y}`) || y.endsWith(`.${x}`));
}

/**
 * Accepts a ROR candidate for a catalogue institution. The catalogue gives no city, so instead of the
 * city the institution's website must be the ROR organisation's website; without a website, ROR must
 * have chosen it with a score of at least 0.95 and every identifying word of the name must be among
 * ROR's names. The country always has to agree.
 */
export function acceptRorForInstitution(inst: Pick<EmaInstitution, "name" | "countries" | "website">, items: RorCandidate[]): RorMatch | null {
  for (const c of items.slice(0, 5)) {
    const o = c.organization;
    const country = o.locations?.[0]?.geonames_details?.country_name ?? "";
    const countryOk = inst.countries.some((k) => normaliseName(emaCountry(k)) === normaliseName(emaCountry(country)) || normaliseName(k) === normaliseName(country));
    if (!countryOk) continue;
    const site = (o.links ?? []).filter((l) => l.type === "website").map((l) => l.value);
    if (inst.website && site.some((s) => sameSite(s, inst.website))) return { ...rorOrganisation(o), score: c.score };
  }
  const c = items.find((x) => x.chosen);
  if (!c || c.score < 0.95) return null;
  const o = c.organization;
  const country = o.locations?.[0]?.geonames_details?.country_name ?? "";
  if (!inst.countries.some((k) => normaliseName(emaCountry(k)) === normaliseName(emaCountry(country)))) return null;
  if (inst.website && (o.links ?? []).some((l) => l.type === "website") && !(o.links ?? []).some((l) => l.type === "website" && sameSite(l.value, inst.website))) return null;
  const want = distinctiveTokens(inst.name.replace(/\(.*?\)/g, " "), "", inst.countries[0] ?? "");
  const pool = o.names.flatMap((n) => normaliseName(n.value).split(" "));
  if (!want.length || !want.every((t) => pool.some((p) => p === t || (t.length >= 4 && (p.startsWith(t) || t.startsWith(p)))))) return null;
  return { ...rorOrganisation(o), score: c.score };
}

/**
 * A data holder found in the team's alias list (content/sites/aliases.yaml) by name and country: the
 * catalogue gives no city, so only the entry's name or an exact spelling counts (not "*" prefixes),
 * and the entry must have a ROR id. Curated, so it is tried before ROR's own matching.
 */
export function aliasRorForHolder(defs: SiteAliasDef[], holder: string, countries: string[]): RorMatch | null {
  const key = (x: string) => normaliseName(x.replace(/\(.*?\)/g, " ")).replace(/([aou])e/g, "$1");
  const k = key(holder);
  const kFull = normaliseName(holder).replace(/([aou])e/g, "$1");
  for (const d of defs) {
    if (!d.ror || !countries.some((c) => normaliseName(emaCountry(c)) === normaliseName(d.country))) continue;
    const names = [d.name, ...d.spellings.filter((x) => !x.trim().endsWith("*"))].map((x) => normaliseName(x).replace(/([aou])e/g, "$1"));
    if (names.includes(k) || names.includes(kFull)) return { id: `https://ror.org/${d.ror}`, name: d.name, city: d.city, score: 1 };
  }
  return null;
}

// ---------- the search ----------

export type CdmChoice = "any" | "omop" | "cdm";
export interface RwdQuery {
  condition: string;
  countries: string[];
  types: string[];
  cdm: CdmChoice;
  genetic: boolean;
  biomarker: boolean;
  minPopulation: number | null;
  /** Keep sources without a disease focus (EHR, claims, primary care): they may hold any condition. */
  general: boolean;
  /** Keep records EMA marks "Outdated" (not reviewed by their holder in the last twelve months). */
  outdated: boolean;
  /** Only this data holder's sources (catalogue institution ID), from registry mode's cross-reference. */
  holder: string;
  /** Only sources whose record says they are a DARWIN EU data partner. */
  darwin: boolean;
}

export class RwdQueryError extends Error {}
const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+]*$/u;

export function parseRwdQuery(q: Record<string, string | string[] | undefined>): RwdQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const condition = one("condition").trim();
  if (condition.length > 120 || !TEXT_RE.test(condition)) throw new RwdQueryError("Condition can use letters, digits, spaces and . , ' ( ) - / + only (120 characters at most).");
  const countries = [...new Set(many("countries"))];
  for (const c of countries) if (!ALL_COUNTRIES.includes(c)) throw new RwdQueryError(`Unknown country: ${c}`);
  const types = [...new Set(many("rtypes"))];
  for (const t of types) if (t.length > 80 || !TEXT_RE.test(t)) throw new RwdQueryError("Unknown data source type.");
  const cdm = (one("cdm") || "any") as CdmChoice;
  if (!["any", "omop", "cdm"].includes(cdm)) throw new RwdQueryError("Unknown data model choice.");
  const minRaw = one("minpop");
  const minPopulation = minRaw ? Number(minRaw) : null;
  if (minPopulation !== null && (!Number.isInteger(minPopulation) || minPopulation < 0)) throw new RwdQueryError("Minimum population must be a whole number.");
  const holder = one("holder").trim();
  if (holder && !/^(\d{1,12}|h:[a-z0-9-]{1,80})$/.test(holder)) throw new RwdQueryError("Unknown data holder.");
  return { condition, countries, types, cdm, genetic: one("genetic") === "1", biomarker: one("biomarker") === "1", minPopulation, general: one("general") !== "0", outdated: one("outdated") !== "0", holder, darwin: one("darwin") === "1" };
}

/** How a source answers the condition: its disease focus names it, or it has no disease focus (may hold any condition). */
export type RwdMatchKind = "disease" | "general";

export function rwdMatch(s: EmaSource, q: RwdQuery): RwdMatchKind | null {
  if (q.holder && s.holderId !== q.holder) return null;
  if (q.darwin && s.darwin !== true) return null;
  if (q.countries.length && !s.countries.some((c) => q.countries.includes(c))) return null;
  if (q.types.length && !s.types.some((t) => q.types.includes(t))) return null;
  if (q.cdm === "omop" && !/omop/i.test(s.cdm ?? "")) return null;
  if (q.cdm === "cdm" && !s.cdm) return null;
  if (q.genetic && s.genetic !== true) return null;
  if (q.biomarker && s.biomarker !== true) return null;
  if (q.minPopulation !== null && !(s.population !== null && s.population >= q.minPopulation)) return null;
  if (!q.outdated && s.outdated) return null;
  if (!q.condition) return s.diseaseFocus ? "disease" : q.general ? "general" : null;
  const named = allWordsIn(q.condition, [...s.diseases, s.diseaseOther, s.name, s.acronym].join(" ; "));
  if (named) return "disease";
  if (s.diseaseFocus === true) return null;
  return q.general ? "general" : null;
}

export interface RwdRow extends EmaSource {
  match: RwdMatchKind;
  holderRor?: RorMatch | null;
  holderType: string;
}

/** The matching sources, those naming the condition first, then by population size. */
export function rwdRows(sources: EmaSource[], institutions: Record<string, EmaInstitution>, q: RwdQuery): RwdRow[] {
  const rows: RwdRow[] = [];
  for (const s of sources) {
    const match = rwdMatch(s, q);
    if (!match) continue;
    const inst = institutions[s.holderId];
    rows.push({ ...s, match, holderRor: inst?.ror ?? null, holderType: inst?.type ?? "" });
  }
  return rows.sort((a, b) => (a.match === b.match ? 0 : a.match === "disease" ? -1 : 1) || (b.population ?? -1) - (a.population ?? -1) || a.name.localeCompare(b.name));
}

/** The source types present in the catalogue, most frequent first (the form's choices). */
export function rwdTypes(sources: EmaSource[]): { type: string; n: number }[] {
  const c = new Map<string, number>();
  for (const s of sources) for (const t of s.types) c.set(t, (c.get(t) ?? 0) + 1);
  return [...c.entries()].map(([type, n]) => ({ type, n })).sort((a, b) => b.n - a.n || a.type.localeCompare(b.type));
}

/** Data sources per ROR organisation of their holder, for the cross-reference in registry mode. */
export function sourcesByRor(sources: EmaSource[], institutions: Record<string, EmaInstitution>): Map<string, { holderId: string; names: string[] }> {
  const out = new Map<string, { holderId: string; names: string[] }>();
  for (const s of sources) {
    const ror = institutions[s.holderId]?.ror?.id;
    if (!ror) continue;
    const e = out.get(ror) ?? { holderId: s.holderId, names: [] };
    e.names.push(s.acronym || s.name);
    out.set(ror, e);
  }
  return out;
}

export const emaSourceUrl = (id: string) => `https://catalogues.ema.europa.eu/data-source/${id}`;
export const cdmLabel = (s: Pick<EmaSource, "cdm" | "cdmVersion" | "cdmStatus">) =>
  s.cdm === null ? "Not given" : s.cdm === "" ? "None" : [s.cdm, s.cdmVersion, s.cdmStatus && s.cdmStatus.toLowerCase()].filter(Boolean).join(" ");
const yn = (v: boolean | null) => (v === null ? "Not given" : v ? "Captured" : "Not captured");

export function rwdCsv(rows: RwdRow[], meta: { query: string; source: string }): string {
  const lines: (string | number)[][] = [
    [`Source: ${meta.source}`],
    ["Real public catalogue metadata (declared by data holders), not patient data and not the BC Platforms partner network. Internal use only."],
    [`Search: ${meta.query}`],
    [],
    ["Data source", "Acronym", "EMA catalogue ID", "Link", "Matches the condition", "Data holder", "Holder ROR ID", "Holder type", "Data source types", "Care settings", "Countries", "Population size", "Population size is", "Active population size", "First collection", "Common data model", "Genetic data", "Biomarker data", "Linkage", "Refresh", "Disease details", "DARWIN EU data partner", "Outdated (EMA)", "Last updated"],
    ...rows.map((r) => [
      r.name,
      r.acronym,
      r.id,
      emaSourceUrl(r.id),
      r.match === "disease" ? "Names it" : "General source (no disease focus)",
      r.holder,
      r.holderRor?.id ?? "",
      r.holderType,
      r.types.join("; "),
      r.settings.join("; "),
      r.countries.join("; "),
      r.population ?? "",
      r.population === null ? "" : r.populationIsMin ? "at least (largest age group; no total declared)" : "declared total",
      r.activePopulation ?? "",
      r.firstCollection,
      cdmLabel(r),
      yn(r.genetic),
      yn(r.biomarker),
      r.linkage === null ? "Not given" : r.linkage ? "Yes" : "No",
      r.refresh,
      [...r.diseases, r.diseaseOther].filter(Boolean).join("; "),
      r.darwin === null ? "Not given" : r.darwin ? "Yes" : "No",
      r.outdated ? "Yes" : "No",
      r.updated,
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
