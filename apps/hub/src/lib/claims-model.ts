/**
 * Site Intelligence, real-world data mode, "Claims and administrative data": claims databases by country,
 * from two places kept visibly apart: the HMA-EMA catalogue's sources of the type "Administrative
 * healthcare records (e.g., claims)" (the uploaded export) and the team's curated list
 * (content/sites/claims.yaml: every fact a verbatim statement from the holder's own page). A curated entry
 * that names the catalogue record (`ema_id`) is shown once, with both. Pure functions, unit-tested.
 *
 * Claims data are not described by condition in either place, so there is no condition search: the rows
 * cover a country, and whether they hold a condition well enough is for the study team to check.
 */
import type { RwdRow } from "./rwd-model";
import { cdmLabel, emaSourceUrl } from "./rwd-model";
import { ALL_COUNTRIES, csvCell, type RorMatch } from "./site-intel-model";

/** The catalogue's own wording of the source type. */
export const CLAIMS_TYPE = "Administrative healthcare records (e.g., claims)";

export type ClaimsKind = "national" | "regional" | "insurers" | "commercial" | "other";
export const KIND_LABEL: Record<ClaimsKind, string> = {
  national: "National, public",
  regional: "Regional",
  insurers: "Health insurance funds",
  commercial: "Commercial",
  other: "Other organisation",
};

export interface ClaimsStatement {
  about: "data" | "holder" | "coverage" | "period" | "access" | "use";
  text: string;
  lang: string;
  en?: string;
  url: string;
}

/** One entry of the curated list (content/sites/claims.yaml). */
export interface CuratedClaims {
  id: string;
  name: string;
  name_en?: string;
  countries: string[];
  holder: string;
  kind: ClaimsKind;
  website: string;
  ema_id?: string;
  retrieved: string;
  statements: ClaimsStatement[];
}

export const ABOUT_LABEL: Record<ClaimsStatement["about"], string> = {
  data: "Data",
  holder: "Holder",
  coverage: "Coverage",
  period: "Period",
  access: "Access",
  use: "Permitted use",
};

// ---------- the query ----------

export type ClaimsSourceChoice = "all" | "curated" | "ema";
export interface ClaimsQuery {
  countries: string[];
  /** Both places, the curated list only, or the EMA catalogue only. */
  src: ClaimsSourceChoice;
}

export class ClaimsQueryError extends Error {}

export function parseClaimsQuery(q: Record<string, string | string[] | undefined>): ClaimsQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const countries = [...new Set(many("countries"))];
  for (const c of countries) if (!ALL_COUNTRIES.includes(c)) throw new ClaimsQueryError(`Unknown country: ${c}`);
  const src = (one("src") || "all") as ClaimsSourceChoice;
  if (!["all", "curated", "ema"].includes(src)) throw new ClaimsQueryError("Unknown source choice.");
  return { countries, src };
}

// ---------- the rows ----------

export interface ClaimsEmaPart {
  id: string;
  url: string;
  name: string;
  holder: string;
  population: number | null;
  populationIsMin: boolean;
  dataModel: string;
  types: string[];
  outdated: boolean;
  updated: string;
}

export interface ClaimsRow {
  /** "c:<curated id>" (with or without its EMA record) or "e:<EMA data source ID>". */
  key: string;
  name: string;
  nameEn: string;
  countries: string[];
  holder: string;
  holderRor: RorMatch | null;
  /** From the curated list; null for catalogue records (the catalogue does not classify holders this way). */
  kind: ClaimsKind | null;
  curated: CuratedClaims | null;
  ema: ClaimsEmaPart | null;
  /** The main link: the holder's page for curated entries, else the catalogue record. */
  url: string;
}

function emaPart(r: RwdRow): ClaimsEmaPart {
  return {
    id: r.id,
    url: emaSourceUrl(r.id),
    name: r.acronym && r.acronym !== r.name ? `${r.name} (${r.acronym})` : r.name,
    holder: r.holder,
    population: r.population,
    populationIsMin: r.populationIsMin,
    dataModel: cdmLabel(r),
    types: r.types,
    outdated: r.outdated,
    updated: r.updated,
  };
}

/** Every row before the query's filters: curated entries (merged with their catalogue record), then the catalogue's other claims sources. */
export function allClaimsRows(curated: CuratedClaims[], emaRows: RwdRow[]): ClaimsRow[] {
  const byId = new Map(emaRows.map((r) => [r.id, r]));
  const used = new Set<string>();
  const rows: ClaimsRow[] = [];
  for (const d of curated) {
    const e = d.ema_id ? byId.get(d.ema_id) : undefined;
    if (e) used.add(e.id);
    rows.push({
      key: `c:${d.id}`,
      name: d.name,
      nameEn: d.name_en ?? "",
      countries: d.countries,
      holder: d.holder,
      holderRor: e?.holderRor ?? null,
      kind: d.kind,
      curated: d,
      ema: e ? emaPart(e) : null,
      url: d.website,
    });
  }
  for (const r of emaRows) {
    if (used.has(r.id) || !r.types.includes(CLAIMS_TYPE)) continue;
    const e = emaPart(r);
    rows.push({ key: `e:${r.id}`, name: e.name, nameEn: "", countries: r.countries, holder: r.holder, holderRor: r.holderRor ?? null, kind: null, curated: null, ema: e, url: e.url });
  }
  return rows;
}

/**
 * The rows for the query: in a chosen country (any of them), from the chosen place. Ordered by country
 * (the chosen countries' order, else alphabetical), curated entries first within a country (they say how
 * access works), then by declared population, then name.
 */
export function claimsRows(all: ClaimsRow[], q: ClaimsQuery): ClaimsRow[] {
  const chosen = new Set(q.countries);
  const rows = all.filter((r) => (!chosen.size || r.countries.some((c) => chosen.has(c))) && (q.src === "all" || (q.src === "curated" ? !!r.curated : !!r.ema)));
  const home = (r: ClaimsRow) => (chosen.size ? (q.countries.find((c) => r.countries.includes(c)) ?? r.countries[0]) : [...r.countries].sort()[0]) ?? "";
  const order = (c: string) => (chosen.size ? q.countries.indexOf(c) : 0);
  return rows.sort(
    (a, b) =>
      order(home(a)) - order(home(b)) ||
      home(a).localeCompare(home(b)) ||
      Number(!!b.curated) - Number(!!a.curated) ||
      (b.ema?.population ?? -1) - (a.ema?.population ?? -1) ||
      a.name.localeCompare(b.name),
  );
}

/** Countries with at least one row, with their counts (the form's choices). */
export function claimsCountries(all: ClaimsRow[]): { v: string; n: number }[] {
  const c = new Map<string, number>();
  for (const r of all) for (const x of new Set(r.countries)) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => a.v.localeCompare(b.v));
}

const nf = (n: number) => n.toLocaleString("en-GB");
export const emaPopulation = (e: ClaimsEmaPart) => (e.population === null ? "" : `${e.populationIsMin ? "≥ " : ""}${nf(e.population)} people`);

/** The statements of one kind, in the order the list gives them. */
export const statementsAbout = (d: CuratedClaims, about: ClaimsStatement["about"]) => d.statements.filter((s) => s.about === about);

// ---------- CSV ----------

export function claimsCsv(rows: ClaimsRow[], meta: { query: string; sourceLines: string[] }): string {
  const quote = (s: ClaimsStatement) => `${s.text}${s.en ? ` [our translation: ${s.en}]` : ""} (${s.url})`;
  const lines: (string | number)[][] = [
    ["Real public information about claims and administrative databases, not patient data and not the BC Platforms partner network. Internal use only."],
    ...meta.sourceLines.map((l) => [`Source: ${l}`]),
    [`Search: ${meta.query}`],
    ["Curated statements are quoted verbatim from the holders' own pages; translations are ours. Claims data are not described by condition."],
    [],
    [
      "Database",
      "Name in English",
      "Countries",
      "Holder",
      "Holder ROR ID",
      "Kind (curated list)",
      "In the curated list",
      "EMA catalogue ID",
      "EMA catalogue link",
      "Population size (EMA, declared)",
      "Data model (EMA)",
      "Outdated (EMA)",
      "Website",
      "Data, coverage and period (quoted)",
      "Access and use (quoted)",
      "Read on",
    ],
    ...rows.map((r) => [
      r.name,
      r.nameEn,
      r.countries.join("; "),
      r.holder,
      r.holderRor?.id ?? "",
      r.kind ? KIND_LABEL[r.kind] : "",
      r.curated ? "yes" : "",
      r.ema?.id ?? "",
      r.ema?.url ?? "",
      r.ema ? emaPopulation(r.ema) : "",
      r.ema?.dataModel ?? "",
      r.ema ? (r.ema.outdated ? "Yes" : "No") : "",
      r.curated?.website ?? "",
      r.curated ? r.curated.statements.filter((s) => ["data", "holder", "coverage", "period"].includes(s.about)).map(quote).join(" | ") : "",
      r.curated ? r.curated.statements.filter((s) => s.about === "access" || s.about === "use").map(quote).join(" | ") : "",
      r.curated?.retrieved ?? "",
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
