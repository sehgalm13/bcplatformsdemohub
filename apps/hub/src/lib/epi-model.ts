import type { EpiCondition } from "@demo-hub/content";
import { csvRows } from "./ema-studies-model";
import { ALL_COUNTRIES, COUNTRY_GROUPS, csvCell, sameCountry } from "./site-intel-model";

/**
 * Site Intelligence, disease epidemiology mode (pure, unit-tested): what four open public sources publish
 * about a condition in the chosen countries, plus the EU and world totals where a source gives them.
 * Each source keeps its own figures, definitions and years: nothing is added up, blended or compared
 * across sources. Which statistic belongs to a condition comes from the mapping file
 * (content/sites/epidemiology.yaml), never from a guess; rare diseases are looked up in Orphanet by
 * their exact name or ORPHAcode.
 */

export type EpiSource = "eurostat" | "oecd" | "who" | "orpha";
/** The order the sources are shown in. */
export const EPI_SOURCES: EpiSource[] = ["eurostat", "oecd", "who", "orpha"];
export const EPI_SOURCE_NAME: Record<EpiSource, string> = {
  eurostat: "Eurostat",
  oecd: "OECD Health Statistics",
  who: "WHO Global Health Observatory",
  orpha: "Orphanet (Orphadata)",
};
export const EPI_SOURCE_HINT: Record<EpiSource, string> = {
  eurostat: "European countries and the EU",
  oecd: "OECD and partner countries",
  who: "countries, WHO Europe and the world",
  orpha: "rare diseases",
};

export interface EpiQuery {
  condition: string;
  countries: string[];
  sources: EpiSource[];
}
export class EpiQueryError extends Error {}

const list = (v: string | string[] | undefined): string[] => (Array.isArray(v) ? v : v ? [v] : []).map((x) => x.trim()).filter(Boolean);

/** The search a request names, or null before a search (no condition). Absent tick groups mean all of them. */
export function parseEpiQuery(sp: Record<string, string | string[] | undefined>): EpiQuery | null {
  const condition = (list(sp.condition)[0] ?? "").slice(0, 120);
  if (!condition) return null;
  const countries = list(sp.countries);
  for (const c of countries) if (!ALL_COUNTRIES.includes(c)) throw new EpiQueryError(`Unknown country "${c}".`);
  const sources = list(sp.sources);
  for (const s of sources) if (!EPI_SOURCES.includes(s as EpiSource)) throw new EpiQueryError(`Unknown source "${s}".`);
  return {
    condition,
    countries: countries.length ? ALL_COUNTRIES.filter((c) => countries.includes(c)) : [...ALL_COUNTRIES],
    sources: sources.length ? EPI_SOURCES.filter((s) => sources.includes(s)) : [...EPI_SOURCES],
  };
}

// ---------- conditions ----------

export const foldText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** The mapping entry the typed condition names (its name or one of its spellings, case and accents ignored). */
export function matchCondition(typed: string, conditions: EpiCondition[]): EpiCondition | null {
  const t = foldText(typed);
  return conditions.find((c) => [c.name, ...c.spellings].some((s) => foldText(s) === t)) ?? null;
}

/** An ORPHAcode typed as "ORPHA:586", "orpha 586" or "586". */
export function orphaCodeOf(typed: string): number | null {
  const m = /^(?:orpha\s*:?\s*)?(\d{1,7})$/i.exec(typed.trim());
  return m ? Number(m[1]) : null;
}

// ---------- areas ----------

/** ISO 3166 alpha-3 codes of the countries Site Intelligence offers (WHO and OECD use them). */
export const ISO3: Record<string, string> = {
  Austria: "AUT", Belgium: "BEL", Bulgaria: "BGR", Croatia: "HRV", Cyprus: "CYP", Czechia: "CZE", Denmark: "DNK", Estonia: "EST",
  Finland: "FIN", France: "FRA", Germany: "DEU", Greece: "GRC", Hungary: "HUN", Iceland: "ISL", Ireland: "IRL", Italy: "ITA",
  Latvia: "LVA", Lithuania: "LTU", Luxembourg: "LUX", Malta: "MLT", Netherlands: "NLD", Norway: "NOR", Poland: "POL", Portugal: "PRT",
  Romania: "ROU", Slovakia: "SVK", Slovenia: "SVN", Spain: "ESP", Sweden: "SWE", Switzerland: "CHE", "United Kingdom": "GBR",
  "Turkey (Türkiye)": "TUR", "United States": "USA", Canada: "CAN", Brazil: "BRA", Japan: "JPN", "South Korea": "KOR", China: "CHN",
  Taiwan: "TWN", India: "IND", Israel: "ISR", Australia: "AUS",
};
/** Eurostat's geo codes: ISO alpha-2, except Greece (EL) and the United Kingdom (UK). Only European countries are asked. */
const EUROSTAT_EXCEPT: Record<string, string> = { Greece: "EL", "United Kingdom": "UK", "Turkey (Türkiye)": "TR" };
const EUROPE = new Set([...COUNTRY_GROUPS[0].countries, ...COUNTRY_GROUPS[1].countries]);
const ISO2: Record<string, string> = {
  Austria: "AT", Belgium: "BE", Bulgaria: "BG", Croatia: "HR", Cyprus: "CY", Czechia: "CZ", Denmark: "DK", Estonia: "EE", Finland: "FI",
  France: "FR", Germany: "DE", Hungary: "HU", Iceland: "IS", Ireland: "IE", Italy: "IT", Latvia: "LV", Lithuania: "LT", Luxembourg: "LU",
  Malta: "MT", Netherlands: "NL", Norway: "NO", Poland: "PL", Portugal: "PT", Romania: "RO", Slovakia: "SK", Slovenia: "SI", Spain: "ES",
  Sweden: "SE", Switzerland: "CH",
};
export const eurostatGeo = (country: string): string | null => (EUROPE.has(country) ? EUROSTAT_EXCEPT[country] ?? ISO2[country] ?? null : null);

/** The totals each source can give, as shown. */
export const TOTALS = { eu: "European Union (27 countries)", who_eur: "WHO European Region", world: "World" } as const;

export interface Area {
  name: string;
  total: boolean;
}

// ---------- figures ----------

export type Sex = "T" | "F" | "M";
export interface EpiFigure {
  source: EpiSource;
  /** Groups figures into one column (same statistic, same definition). */
  series: string;
  label: string;
  area: string;
  total: boolean;
  year: string;
  value: number;
  /** How the value is written: "%", "per 100 000", "" (a count). */
  unit: string;
  low?: number;
  high?: number;
  sex: Sex;
  /** Flags the source attaches (e.g. Eurostat's "provisional"). */
  note?: string;
}

/** Keep the figures for both sexes where a statistic has them; a statistic given only by sex keeps one column per sex. */
export function bySex(figs: EpiFigure[]): EpiFigure[] {
  const withTotal = new Set(figs.filter((f) => f.sex === "T").map((f) => f.series));
  return figs.flatMap((f) => {
    if (f.sex === "T") return [f];
    if (withTotal.has(f.series)) return [];
    const who = f.sex === "F" ? "women" : "men";
    return [{ ...f, series: `${f.series}|${f.sex}`, label: `${f.label} (${who})` }];
  });
}

const n = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x)) ? Number(x) : null);

// --- WHO GHO ---

export interface GhoRow {
  SpatialDimType?: string | null;
  SpatialDim?: string | null;
  TimeDim?: number | string | null;
  Dim1Type?: string | null;
  Dim1?: string | null;
  Dim2Type?: string | null;
  Dim2?: string | null;
  Dim3Type?: string | null;
  Dim3?: string | null;
  NumericValue?: number | null;
  Low?: number | null;
  High?: number | null;
}

/** "AGEGROUP_YEARS18-PLUS" as "aged 18+", "DATANATURE_MODELLED" as "modelled". */
export function ghoDimLabel(code: string): string {
  let m = /^AGEGROUP_YEARS(\d+)-PLUS$/.exec(code);
  if (m) return `aged ${m[1]}+`;
  m = /^AGEGROUP_YEARS(\d+)-(\d+)$/.exec(code);
  if (m) return `aged ${m[1]}–${m[2]}`;
  m = /^AGEGROUP_YEARSUNDER(\d+)$/.exec(code);
  if (m) return `aged under ${m[1]}`;
  return code.replace(/^[A-Z]+_/, "").replace(/_/g, " ").toLowerCase();
}

const GHO_SEX: Record<string, Sex> = { SEX_BTSX: "T", SEX_FMLE: "F", SEX_MLE: "M" };

/** Which of our areas a GHO spatial code is: a chosen country (ISO3), WHO's European Region or the world. */
export function ghoArea(code: string | null | undefined, countries: string[]): Area | null {
  if (code === "GLOBAL") return { name: TOTALS.world, total: true };
  if (code === "EUR") return { name: TOTALS.who_eur, total: true };
  const c = countries.find((x) => ISO3[x] === code);
  return c ? { name: c, total: false } : null;
}

export function fromGho(ind: { code: string; name: string }, rows: GhoRow[], countries: string[]): EpiFigure[] {
  const out: EpiFigure[] = [];
  for (const r of rows) {
    const value = n(r.NumericValue);
    const area = ghoArea(r.SpatialDim, countries);
    if (value === null || !area || r.TimeDim == null) continue;
    let sex: Sex = "T";
    const extra: string[] = [];
    for (const [t, d] of [
      [r.Dim1Type, r.Dim1],
      [r.Dim2Type, r.Dim2],
      [r.Dim3Type, r.Dim3],
    ] as const) {
      if (!d) continue;
      if (t === "SEX" || d.startsWith("SEX_")) sex = GHO_SEX[d] ?? "T";
      else extra.push(d);
    }
    const low = n(r.Low);
    const high = n(r.High);
    out.push({
      source: "who",
      series: [ind.code, ...extra].join("|"),
      label: extra.length ? `${ind.name} (${extra.map(ghoDimLabel).join(", ")})` : ind.name,
      area: area.name,
      total: area.total,
      year: String(r.TimeDim),
      value,
      unit: "",
      ...(low !== null ? { low } : {}),
      ...(high !== null ? { high } : {}),
      sex,
    });
  }
  return bySex(out);
}

// --- Eurostat (JSON-stat 2.0) ---

export interface JsonStat {
  id: string[];
  size: number[];
  value: Record<string, number> | number[];
  status?: Record<string, string> | string[];
  dimension: Record<string, { category: { index: Record<string, number> | string[]; label?: Record<string, string> } }>;
  updated?: string;
  label?: string;
}

/** Eurostat's observation flags, in words. */
export const EUROSTAT_FLAGS: Record<string, string> = {
  b: "break in time series",
  c: "confidential",
  d: "definition differs",
  e: "estimated",
  f: "forecast",
  n: "not significant",
  p: "provisional",
  r: "revised",
  s: "Eurostat estimate",
  u: "low reliability",
  z: "not applicable",
};
export const flagWords = (flags: string) =>
  [...new Set(flags.replace(/[^a-z]/g, "").split(""))]
    .map((f) => EUROSTAT_FLAGS[f])
    .filter(Boolean)
    .join(", ");

const indexOf = (idx: Record<string, number> | string[]): string[] => {
  if (Array.isArray(idx)) return idx;
  const out: string[] = [];
  for (const [k, i] of Object.entries(idx)) out[i] = k;
  return out;
};

/** Every observation of a JSON-stat dataset with its category per dimension. */
export function jsonStatCells(js: JsonStat): { cat: Record<string, string>; value: number; flags: string }[] {
  const cats = js.id.map((d) => indexOf(js.dimension[d]?.category.index ?? []));
  const total = js.size.reduce((a, b) => a * b, 1);
  const get = (src: Record<string, unknown> | unknown[] | undefined, i: number) => (src ? (Array.isArray(src) ? src[i] : (src as Record<string, unknown>)[String(i)]) : undefined);
  const out: { cat: Record<string, string>; value: number; flags: string }[] = [];
  const keys = Array.isArray(js.value) ? js.value.map((_, i) => i) : Object.keys(js.value).map(Number);
  for (const i of keys) {
    if (i >= total) continue;
    const value = n(get(js.value, i));
    if (value === null) continue;
    const cat: Record<string, string> = {};
    let rest = i;
    for (let d = js.id.length - 1; d >= 0; d--) {
      const size = js.size[d];
      cat[js.id[d]] = cats[d][rest % size];
      rest = Math.floor(rest / size);
    }
    out.push({ cat, value, flags: String(get(js.status, i) ?? "") });
  }
  return out;
}

export function eurostatArea(geo: string, countries: string[]): Area | null {
  if (geo === "EU27_2020") return { name: TOTALS.eu, total: true };
  const c = countries.find((x) => eurostatGeo(x) === geo);
  return c ? { name: c, total: false } : null;
}

export function fromEurostat(js: JsonStat, def: { series: string; label: string; unit: string }, countries: string[]): EpiFigure[] {
  const out: EpiFigure[] = [];
  for (const c of jsonStatCells(js)) {
    const area = eurostatArea(c.cat.geo ?? "", countries);
    if (!area || !c.cat.time) continue;
    const note = flagWords(c.flags);
    const sex = (c.cat.sex as Sex) ?? "T";
    out.push({ source: "eurostat", series: def.series, label: def.label, area: area.name, total: area.total, year: c.cat.time, value: c.value, unit: def.unit, sex: ["T", "F", "M"].includes(sex) ? sex : "T", ...(note ? { note } : {}) });
  }
  return bySex(out);
}

// --- OECD (SDMX CSV, codes only) ---

export const OECD_SERIES: Record<string, { label: string; unit: string }> = {
  "DT|_Z": { label: "Deaths (number)", unit: "" },
  "DT_10P5HB|STANDARD": { label: "Deaths per 100 000 inhabitants, age-standardised (OECD)", unit: "per 100 000" },
  "DT_10P5HB|CRUDE": { label: "Deaths per 100 000 inhabitants, crude", unit: "per 100 000" },
  "CS_10P5PS|_Z": { label: "New cancer cases per 100 000 persons (incidence)", unit: "per 100 000" },
};

/** The two OECD tables the mode reads, uploaded by an admin (OECD refuses the hub's server address). */
export type OecdFlow = "DF_COM" | "DF_C";
export const OECD_FLOWS: OecdFlow[] = ["DF_COM", "DF_C"];
/** One figure of an uploaded OECD table: area (ISO3), series key, cause or cancer site code, sex, year, value, status. */
export type OecdRow = [area: string, series: string, code: string, sex: string, year: string, value: number, status: string];

const OBS_NOTE: Record<string, string> = { E: "estimated", P: "provisional", B: "break in time series", D: "definition differs" };

/**
 * Reads an OECD SDMX CSV file (the Data Explorer's or the API's download, with or without labels) into compact rows.
 * The table is told from its DATAFLOW or STRUCTURE_ID column; only the series the mode shows are kept.
 */
export function oecdCompact(text: string): { flow: OecdFlow | null; rows: OecdRow[]; problems: string[] } {
  const it = csvRows(text.replace(/^\uFEFF/, ""));
  const head = it.next();
  if (head.done) return { flow: null, rows: [], problems: ["The file is empty."] };
  const col = (name: string) => head.value.indexOf(name);
  const [iflow, isid, ia, iu, ic, is, iy, iv, io, icause, isite] = ["DATAFLOW", "STRUCTURE_ID", "REF_AREA", "UNIT_MEASURE", "CALC_METHODOLOGY", "SEX", "TIME_PERIOD", "OBS_VALUE", "OBS_STATUS", "DEATH_CAUSE", "CANCER_SITE"].map(col);
  if (ia < 0 || iv < 0 || iy < 0 || iu < 0)
    return { flow: null, rows: [], problems: ["This is not an OECD data file: the columns REF_AREA, UNIT_MEASURE, TIME_PERIOD and OBS_VALUE were not found. Download it again with the link on this page."] };
  let flow: OecdFlow | null = null;
  const rows: OecdRow[] = [];
  for (const r of it) {
    const f = (r[iflow >= 0 ? iflow : isid] ?? "").match(/@(DF_COM|DF_C)\b/)?.[1] as OecdFlow | undefined;
    if (f && !flow) flow = f;
    if (f && f !== flow) return { flow: null, rows: [], problems: ["The file mixes two OECD tables: download each table on its own."] };
    const value = n(r[iv]);
    const key = `${r[iu] ?? ""}|${(ic >= 0 && r[ic]) || "_Z"}`;
    if (value === null || !OECD_SERIES[key] || !r[iy] || !r[ia]) continue;
    const code = (flow === "DF_C" ? r[isite] : r[icause]) ?? "";
    rows.push([r[ia], key, code, (is >= 0 && r[is]) || "_T", r[iy], value, io >= 0 ? (r[io] ?? "") : ""]);
  }
  if (!flow) return { flow: null, rows: [], problems: ["The file is not one of the two OECD tables the mode reads (Causes of mortality, DF_COM; Cancer incidence, DF_C)."] };
  if (!rows.length) return { flow, rows: [], problems: ["No figure in the file is one the mode shows (deaths, death rates, cancer incidence per 100 000)."] };
  return { flow, rows, problems: [] };
}

/** The figures of an uploaded table for one cause or cancer site code and the chosen countries. */
export function oecdFigures(rows: OecdRow[], code: string, countries: string[]): EpiFigure[] {
  const out: EpiFigure[] = [];
  for (const [area, key, c, sx, year, value, status] of rows) {
    if (c !== code) continue;
    const country = countries.find((x) => ISO3[x] === area);
    const def = OECD_SERIES[key];
    if (!country || !def) continue;
    const sex = (sx === "_T" ? "T" : sx) as Sex;
    out.push({
      source: "oecd",
      series: key,
      label: def.label,
      area: country,
      total: false,
      year,
      value,
      unit: def.unit,
      sex: ["T", "F", "M"].includes(sex) ? sex : "T",
      ...(OBS_NOTE[status] ? { note: OBS_NOTE[status] } : {}),
    });
  }
  return bySex(out);
}

/** The countries (ISO3) and years an uploaded table covers, for its status line. */
export function oecdCoverage(rows: OecdRow[]): { countries: number; first: string; last: string } {
  const years = rows.map((r) => r[4]).sort();
  return { countries: new Set(rows.map((r) => r[0])).size, first: years[0] ?? "", last: years.at(-1) ?? "" };
}

/**
 * The OECD API download of one table, for the admin's own browser (the hub never calls it): every country, the
 * codes the mapping uses, totals for both sexes and all ages, mortality from 12 years back, cancer incidence every year.
 */
export function oecdDownloadUrl(flow: OecdFlow, codes: string[], fromYear: number): string {
  const list = [...new Set(codes)].sort().join("+");
  const key = flow === "DF_COM" ? sdmxKey(13, { 2: "A", 3: "CSEM", 5: "_T", 6: "_T", 8: list }) : sdmxKey(13, { 2: "A", 3: "CNCR", 5: "_T", 6: "_T", 13: list });
  return `https://sdmx.oecd.org/public/rest/data/OECD.ELS.HD,DSD_HEALTH_STAT@${flow},1.1/${key}?${flow === "DF_COM" ? `startPeriod=${fromYear}&` : ""}dimensionAtObservation=AllDimensions&format=csvfile`;
}

/** An SDMX data key with values at given positions (1-based dimension positions, `size` dimensions). */
export function sdmxKey(size: number, at: Record<number, string>): string {
  return Array.from({ length: size }, (_, i) => at[i + 1] ?? "").join(".");
}

// --- Orphadata ---

export interface OrphaPrevalence {
  PrevalenceClass?: string | null;
  PrevalenceGeographic?: string | null;
  PrevalenceQualification?: string | null;
  PrevalenceType?: string | null;
  PrevalenceValidationStatus?: string | null;
  Source?: string | null;
  ValMoy?: string | number | null;
}
export interface OrphaRecord {
  ORPHAcode: number;
  "Preferred term": string;
  OrphanetURL?: string;
  Prevalence?: OrphaPrevalence[];
}
export interface OrphaRow {
  area: string;
  total: boolean;
  type: string;
  cls: string;
  /** The mean value per 100 000, only when it lies inside the class's range (Orphanet gives no unit). */
  per100k: number | null;
  qualification: string;
  validated: boolean;
  refs: { text: string; url: string }[];
}

/** A class such as "1-5 / 10 000" as a range per 100 000 ("<1 / 1 000 000" from 0); null when not a range. */
export function orphaClassRange(cls: string): [number, number] | null {
  const m = /^\s*(>|<)?\s*([\d.]+)\s*(?:-\s*([\d.]+))?\s*\/\s*([\d\s]+)$/.exec(cls);
  if (!m) return null;
  const per = Number(m[4].replace(/\s/g, ""));
  if (!per) return null;
  const k = 100000 / per;
  const a = Number(m[2]) * k;
  if (m[1] === "<") return [0, a];
  if (m[1] === ">") return [a, Infinity];
  return [a, (m[3] ? Number(m[3]) + 1 : Number(m[2]) + 1) * k];
}

/** "18442953[PMID]" as a PubMed link; other references as given. */
export function orphaRefs(source: string): { text: string; url: string }[] {
  return source
    .split(/[_,;]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(\d+)\[PMID\]$/.exec(s);
      return m ? { text: `PMID ${m[1]}`, url: `https://pubmed.ncbi.nlm.nih.gov/${m[1]}/` } : { text: s, url: "" };
    });
}

export function orphaArea(geo: string, countries: string[]): Area | null {
  const g = geo.trim();
  if (!g) return { name: "Area not stated", total: true };
  if (/^worldwide$/i.test(g)) return { name: TOTALS.world, total: true };
  if (/^europe$/i.test(g)) return { name: "Europe", total: true };
  const titled = g.toLowerCase().replace(/\b[a-z]/g, (x) => x.toUpperCase());
  const c = countries.find((x) => sameCountry(x, titled));
  return c ? { name: c, total: false } : null;
}

export function fromOrpha(rec: OrphaRecord, countries: string[]): { rows: OrphaRow[]; elsewhere: number } {
  const rows: OrphaRow[] = [];
  let elsewhere = 0;
  for (const p of rec.Prevalence ?? []) {
    const area = orphaArea(p.PrevalenceGeographic ?? "", countries);
    if (!area) {
      elsewhere++;
      continue;
    }
    const cls = (p.PrevalenceClass ?? "").trim();
    const mean = n(p.ValMoy);
    const range = orphaClassRange(cls);
    const per100k = mean !== null && range && mean >= range[0] && mean < range[1] ? mean : null;
    rows.push({
      area: area.name,
      total: area.total,
      type: (p.PrevalenceType ?? "").trim() || "Not stated",
      cls: cls || "Not stated",
      per100k,
      qualification: (p.PrevalenceQualification ?? "").trim(),
      validated: (p.PrevalenceValidationStatus ?? "") === "Validated",
      refs: orphaRefs(p.Source ?? ""),
    });
  }
  const order = (r: OrphaRow) => (r.total ? countries.length + (r.area === TOTALS.world ? 0 : r.area === "Europe" ? 1 : 2) : countries.indexOf(r.area));
  rows.sort((a, b) => order(a) - order(b) || a.type.localeCompare(b.type));
  return { rows, elsewhere };
}

// ---------- tables ----------

export interface EpiTable {
  series: { key: string; label: string; unit: string }[];
  rows: { area: string; total: boolean; cells: Record<string, EpiFigure | undefined> }[];
}

/** One row per chosen country (with or without figures), then the totals the source gave; each cell the latest year with a value. */
export function epiTable(figs: EpiFigure[], countries: string[]): EpiTable {
  const series: EpiTable["series"] = [];
  for (const f of figs) if (!series.some((s) => s.key === f.series)) series.push({ key: f.series, label: f.label, unit: f.unit });
  const latest = new Map<string, EpiFigure>();
  for (const f of figs) {
    const k = `${f.area}\u0000${f.series}`;
    const was = latest.get(k);
    if (!was || f.year > was.year) latest.set(k, f);
  }
  const areas: Area[] = [...countries.map((c) => ({ name: c, total: false }))];
  for (const f of figs) if (f.total && !areas.some((a) => a.name === f.area)) areas.push({ name: f.area, total: true });
  return {
    series,
    rows: areas.map((a) => ({ area: a.name, total: a.total, cells: Object.fromEntries(series.map((s) => [s.key, latest.get(`${a.name}\u0000${s.key}`)])) })),
  };
}

/** The countries with no figure at all (rows left out of the table to keep it short, then named once). */
export const emptyCountries = (t: EpiTable) => t.rows.filter((r) => !r.total && Object.values(r.cells).every((c) => !c)).map((r) => r.area);

const nf1 = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
/** A value as written in the tables: counts without decimals, rates and shares to one decimal, with the interval when given. */
export function formatValue(f: Pick<EpiFigure, "value" | "unit" | "low" | "high">): string {
  const fmt = (x: number) => (Number.isInteger(x) && Math.abs(x) >= 100 ? nf0.format(x) : nf1.format(x));
  const v = fmt(f.value);
  const ci = f.low !== undefined && f.high !== undefined ? ` [${fmt(f.low)}–${fmt(f.high)}]` : "";
  return `${v}${f.unit === "%" ? "%" : ""}${ci}`;
}

// ---------- CSV ----------

export function epiCsv(meta: { query: string; condition: string; covers: string; sourceLines: string[] }, figs: EpiFigure[], orpha: OrphaRow[]): string {
  const lines: (string | number)[][] = [
    ["Real public aggregate statistics (no patient data), not the BC Platforms partner network. Internal use only; never on slides, decks, account pages or the home page."],
    ...meta.sourceLines.map((l) => [`Source: ${l}`]),
    [`Search: ${meta.query}`],
    [`Statistics for: ${meta.condition}. What they count: ${meta.covers}`],
    ["Each source keeps its own definitions, standardisation and years: do not add up or compare figures across sources. Selected fields; changes made: regrouped by area, latest years and older years both listed."],
    [],
    ["Source", "Statistic", "Area", "Total (not a country)", "Year", "Value", "Unit", "Lower bound", "Upper bound", "Sex", "Flags"],
    ...figs.map((f) => [EPI_SOURCE_NAME[f.source], f.label, f.area, f.total ? "Yes" : "No", f.year, f.value, f.unit, f.low ?? "", f.high ?? "", f.sex === "T" ? "Both sexes" : f.sex === "F" ? "Women" : "Men", f.note ?? ""]),
  ];
  if (orpha.length) {
    lines.push([], ["Orphanet", "Type", "Area", "Class", "Mean value per 100 000 (when inside its class)", "Qualification", "Validated", "References"]);
    for (const r of orpha) lines.push(["Orphanet", r.type, r.area, r.cls, r.per100k ?? "", r.qualification, r.validated ? "Yes" : "No", r.refs.map((x) => (x.url ? `${x.text} ${x.url}` : x.text)).join("; ")]);
  }
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
