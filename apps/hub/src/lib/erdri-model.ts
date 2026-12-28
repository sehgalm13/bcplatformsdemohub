/**
 * Site Intelligence, real-world data mode: rare disease registries from ERDRI.dor, the European
 * Commission's (JRC) European Directory of Registries on rare diseases (eu-rd-platform.jrc.ec.europa.eu/erdridor).
 * Pure functions, unit-tested. One row per registry: its rare diseases (Orphacodes), medical area, types,
 * holder organisation (institution, facility, department, city), cases, recruitment, ERN membership and
 * biobanks. Every person is left out: the responsible person's name, title, position, phone and email,
 * the record's owner, and street addresses are never read into the copy; an organisation field that names
 * a person (a title, an "@", or the responsible person's name) is dropped. The description is kept only
 * as distinct words, for matching.
 */
import { orgsInText } from "./ema-studies-model";
import { sameKind } from "./ern-model";
import { textWords } from "./hdruk-model";
import { looksLikePerson } from "./hdhfr-model";
import { emaCountry } from "./rwd-model";
import { allWordsIn, naming, queryNames } from "./disease-names";
import { acceptRorMatch, csvCell, normaliseName, type RorCandidate, type RorMatch } from "./site-intel-model";

export interface ErdriOrpha {
  code: string;
  name: string;
}

export interface ErdriRegistry {
  id: string;
  name: string;
  acronym: string;
  /** "Pediatric Neurology" (as entered). */
  area: string;
  types: string[];
  homepage: string;
  country: string;
  orpha: ErdriOrpha[];
  /** Distinct words of the description (matching only, never shown). */
  descWords: string;
  institution: string;
  facility: string;
  department: string;
  city: string;
  /** Holder key ("r:..."), the institution (else facility) in its country. */
  holderId: string;
  /** Organisations named as sponsors. */
  sponsors: string[];
  cases: number | null;
  casesAt: string;
  recruitStart: string;
  recruitEnd: string;
  /** "national", "regional", "international" ... */
  scope: string;
  dataSources: string[];
  ern: string[];
  biobanks: number;
  cancers: boolean;
  dataElements: number | null;
  created: string;
}

const str = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : null);
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).slice(0, 10) : "");

/** A web address only when it is one. */
function webAddress(u: string): string {
  if (!u || /\s|@/.test(u)) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    return url.hostname.includes(".") ? url.toString() : "";
  } catch {
    return "";
  }
}

const PERSON_TITLE = /(^|[\s(,.-])(prof|professor|dr|doc|pd|mr|mrs|ms|md|phd|msc|mudr|univ\.-prof|priv\.-doz)\.?(\s|,|$)/i;
/**
 * An organisation field kept only when it does not name a person: no title, no "@" or phone number, and
 * not the responsible person's or owner's name (given here only to compare, never kept).
 */
export function orgField(raw: unknown, people: string[]): string {
  const s = str(raw).replace(/[.,;:\s]+$/, "");
  if (!s || s.length > 200 || /@/.test(s) || /\+?\d[\d ()/-]{7,}\d/.test(s) || PERSON_TITLE.test(` ${s} `) || looksLikePerson(s, people)) return "";
  if (/^(na|n\/a|none|-|\/|other|unknown|tbd)$/i.test(s)) return "";
  return s;
}

export const erdriHolderKey = (name: string, country: string) => `r:${normaliseName(`${name} ${country}`).replace(/ /g, "-").slice(0, 100)}`;

/** "ERN RITA" / "ERN-EYE" / "Endo-ERN" as the ERN tool's codes ("RITA", "ERN-EYE", "Endo-ERN"). */
export function ernCode(raw: string, known: string[] = []): string {
  const c = str(raw);
  if (!c) return "";
  const k = known.find((x) => normaliseName(x) === normaliseName(c));
  if (k) return k;
  const bare = c.replace(/^ERN[\s-]+/i, "");
  return known.find((x) => normaliseName(x) === normaliseName(bare) || normaliseName(x) === normaliseName(`ERN ${bare}`)) ?? bare;
}

/**
 * One registry from ERDRI's search row (`summary`) and its detail record (`detail`, may be missing):
 * only the fields above. People are read only to be compared against, then dropped.
 */
export function compactErdri(summary: Record<string, unknown>, detail: Record<string, unknown> | null | undefined, ernCodes: string[] = []): ErdriRegistry | null {
  const d = detail ?? {};
  const id = String(summary.oid ?? d.oid ?? "").trim();
  const name = str(summary.name) || str(d.name);
  if (!/^\d{1,10}$/.test(id) || !name) return null;
  if (summary.enabled === false || d.enabled === false) return null;
  const people = [
    [d.respFirstName, d.respLastName].map(str).join(" "),
    str(d.respLastName),
    str(d.ownerFullName).split(",").reverse().join(" "),
    str(d.ownerFullName).split(",")[0] ?? "",
  ].filter((p) => p.trim().length >= 4);
  const country = emaCountry(str((d.country as { name?: string } | undefined)?.name) || str((summary.country as { name?: string } | undefined)?.name));
  const institution = orgField(d.institution, people);
  const facility = orgField(d.facility, people);
  const orpha = (((summary.rareDisease ?? d.rareDisease) as { orphaCodes?: { code?: unknown; name?: unknown }[] } | undefined)?.orphaCodes ?? [])
    .map((o) => ({ code: str(o.code), name: str(o.name) }))
    .filter((o) => /^\d{1,7}$/.test(o.code));
  const holder = institution || facility;
  return {
    id,
    name,
    acronym: str(summary.acronym) || str(d.acronym),
    area: str(summary.medicalArea) || str(d.medicalArea),
    types: strs(summary.registryTypes ?? d.registryTypes),
    homepage: webAddress(str(summary.homepage) || str(d.homepage)),
    country,
    orpha: [...new Map(orpha.map((o) => [o.code, o])).values()],
    descWords: textWords(str(summary.description) || str(d.description)),
    institution,
    facility: facility === institution ? "" : facility,
    department: orgField(d.department, people),
    city: orgField(d.city, people),
    holderId: holder ? erdriHolderKey(holder, country) : "",
    sponsors: orgsInText(str(d.sponsors)).filter((s) => !looksLikePerson(s, people)),
    cases: num(d.numberOfCases),
    casesAt: day(d.numberOfCasesAt),
    recruitStart: day(d.recruitmentStart),
    recruitEnd: day(d.recruitmentEnd),
    scope: str(d.recruitmentArea),
    dataSources: strs(d.dataSources),
    ern: [...new Set(((d.erns as { code?: unknown }[] | undefined) ?? []).map((e) => ernCode(str(e.code), ernCodes)).filter(Boolean))],
    biobanks: Array.isArray(d.bioBanks) ? d.bioBanks.length : 0,
    cancers: d.dealsWithCancers === true,
    dataElements: num(d.numberOfDataElements),
    created: day(d.created),
  };
}

/** Fields of a detail record that are never read into the copy (people, contact, street address). */
export const ERDRI_NEVER = ["respTitle", "respAcademicTitle", "respFirstName", "respLastName", "respPosition", "respPhone", "respEmail", "owner", "ownerFullName", "ownerEmail", "streetNr", "postcode", "spiderCenterId"];

/**
 * Accepts a ROR candidate for a registry's holder: the registry rule (`acceptRorMatch`) with the
 * registry's city: the same country and city (or within 25 km) and the identifying words of the name;
 * then the same kind of organisation (`sameKind`: a university hospital is not its university).
 */
export function acceptRorForErdri(r: Pick<ErdriRegistry, "institution" | "facility" | "city" | "country">, items: RorCandidate[]): RorMatch | null {
  const name = (r.institution || r.facility).replace(/\(.*?\)/g, " ");
  if (!name || !r.city) return null;
  const m = acceptRorMatch({ name, city: r.city, country: r.country }, items);
  const o = m && items.find((c) => c.organization.id === m.id)?.organization;
  return m && o && sameKind(name, o.names.map((n) => n.value), m.name) ? m : null;
}

// ---------- the search ----------

export interface ErdriQuery {
  condition: string;
  /** All names of the disease (`withAllNames`). */
  names?: string[];
  countries: string[];
  types: string[];
  /** Keep registries whose description only mentions the condition. */
  description: boolean;
  /** Keep broad registries (more than BROAD_DISEASES rare diseases) that list the condition among many. */
  broad: boolean;
  ernOnly: boolean;
  biobank: boolean;
  minCases: number | null;
  /** One holder (its key), from a registry row or registry mode's cross-reference. */
  holder: string;
}

export class ErdriQueryError extends Error {}
const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+&:]*$/u;

export function parseErdriQuery(q: Record<string, string | string[] | undefined>): ErdriQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const condition = one("condition").trim();
  if (condition.length > 120 || !TEXT_RE.test(condition)) throw new ErdriQueryError("Condition can use letters, digits, spaces and . , ' ( ) - / + & only (120 characters at most).");
  const countries = [...new Set(many("countries"))];
  const types = [...new Set(many("types"))];
  for (const c of [...countries, ...types]) if (c.length > 80 || !TEXT_RE.test(c)) throw new ErdriQueryError("Unknown country or registry type.");
  const min = one("mincases").trim();
  if (min && !/^\d{1,9}$/.test(min)) throw new ErdriQueryError("Minimum cases must be a whole number.");
  const holder = one("holder").trim();
  if (holder && !/^r:[a-z0-9-]{1,100}$/.test(holder)) throw new ErdriQueryError("Unknown data holder.");
  return { condition, countries, types, description: one("desc") !== "0", broad: one("broad") !== "0", ernOnly: one("ern") === "1", biobank: one("biobank") === "1", minCases: min ? Number(min) : null, holder };
}

export type ErdriMatch = "orpha" | "named" | "broad" | "description" | "any";

/** A registry listing more rare diseases than this is broad (national or all-disease registries). */
export const BROAD_DISEASES = 50;

/** Orphacode given directly ("ORPHA:558" or "558"). */
const orphaCodeOf = (s: string) => s.match(/^(?:orpha(?:code)?[:\s]*)?(\d{2,7})$/i)?.[1] ?? "";

/**
 * How a registry matches the condition: "orpha" when the condition is one of its Orphanet diseases' names
 * (all words) or its Orphacode; "broad" when so but the registry lists more than BROAD_DISEASES diseases
 * (a national or all-rare-disease registry); "named" when it is in the registry's name, acronym or medical area;
 * "description" when only its description mentions it; "any" without a condition.
 */
export function erdriMatch(r: ErdriRegistry, condition: string | string[]): ErdriMatch | null {
  const names = [condition].flat().filter(Boolean);
  if (!names.length) return "any";
  const code = orphaCodeOf(names[0].trim());
  const broad = r.orpha.length > BROAD_DISEASES;
  if (code) return r.orpha.some((o) => o.code === code) ? (broad ? "broad" : "orpha") : null;
  if (r.orpha.some((o) => naming(names, o.name) === "named")) return broad ? "broad" : "orpha";
  const own = naming(names, `${r.name} ; ${r.acronym} ; ${r.area}`);
  // Only the opposite, or another type of it, is another disease.
  if (own !== "unnamed") return own === "named" ? "named" : null;
  if (allWordsIn(names, r.descWords)) return "description";
  return null;
}

export interface ErdriRow extends ErdriRegistry {
  match: ErdriMatch;
  /** The registry's Orphanet diseases that name the condition. */
  orphaHits: ErdriOrpha[];
  holderRor: RorMatch | null;
}

const RANK: Record<ErdriMatch, number> = { orpha: 0, named: 1, broad: 2, description: 3, any: 4 };

/** Registries that match: Orphanet diseases first, then the name, then broad registries, then the description; then by cases. */
export function erdriRows(regs: ErdriRegistry[], ror: Record<string, RorMatch | null | undefined>, q: ErdriQuery): ErdriRow[] {
  const rows: ErdriRow[] = [];
  const code = orphaCodeOf(q.condition.trim());
  for (const r of regs) {
    if (q.holder && r.holderId !== q.holder) continue;
    if (q.countries.length && !q.countries.includes(r.country)) continue;
    if (q.types.length && !r.types.some((t) => q.types.includes(t))) continue;
    if (q.ernOnly && !r.ern.length) continue;
    if (q.biobank && !r.biobanks) continue;
    if (q.minCases !== null && (r.cases ?? -1) < q.minCases) continue;
    const match = erdriMatch(r, queryNames(q));
    if (!match || (match === "description" && !q.description) || (match === "broad" && !q.broad)) continue;
    const orphaHits = q.condition ? r.orpha.filter((o) => (code ? o.code === code : naming(queryNames(q), o.name) === "named")) : [];
    rows.push({ ...r, match, orphaHits, holderRor: r.holderId ? (ror[r.holderId] ?? null) : null });
  }
  return rows.sort((a, b) => RANK[a.match] - RANK[b.match] || (b.cases ?? -1) - (a.cases ?? -1) || a.name.localeCompare(b.name));
}

/** The form's choices from the data: countries and registry types with counts. */
export function erdriChoices(regs: ErdriRegistry[]): { countries: { v: string; n: number }[]; types: { v: string; n: number }[] } {
  const c = new Map<string, number>();
  const t = new Map<string, number>();
  for (const r of regs) {
    c.set(r.country, (c.get(r.country) ?? 0) + 1);
    for (const x of r.types) t.set(x, (t.get(x) ?? 0) + 1);
  }
  const list = (m: Map<string, number>) => [...m.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n || a.v.localeCompare(b.v));
  return { countries: list(c), types: list(t) };
}

/** Distinct holders (key, name, city, country) for ROR matching. */
export function erdriHolders(regs: ErdriRegistry[]): { holderId: string; institution: string; facility: string; city: string; country: string }[] {
  const out = new Map<string, { holderId: string; institution: string; facility: string; city: string; country: string }>();
  for (const r of regs) if (r.holderId && !out.has(r.holderId)) out.set(r.holderId, { holderId: r.holderId, institution: r.institution, facility: r.facility, city: r.city, country: r.country });
  return [...out.values()];
}

/** Registries per ROR organisation, for registry mode's cross-reference. */
export function erdriByRor(regs: ErdriRegistry[], ror: Record<string, RorMatch | null | undefined>): Map<string, { holderId: string; names: string[] }> {
  const out = new Map<string, { holderId: string; names: string[] }>();
  for (const r of regs) {
    const id = r.holderId ? ror[r.holderId]?.id : undefined;
    if (!id) continue;
    const ex = out.get(id) ?? { holderId: r.holderId, names: [] };
    ex.names.push(r.acronym || r.name);
    out.set(id, ex);
  }
  return out;
}

export const erdriRegistryUrl = (acronym: string, id: string) => `https://eu-rd-platform.jrc.ec.europa.eu/erdridor/detail/${encodeURIComponent(acronym || id)}`;

export const erdriMatchLabel = (r: Pick<ErdriRow, "match" | "orphaHits" | "orpha">) =>
  r.match === "orpha" || r.match === "broad"
    ? `${r.match === "broad" ? "Broad registry: lists it" : "Rare disease listed"} (${r.orphaHits.length} of ${r.orpha.length} Orphanet ${r.orpha.length === 1 ? "disease" : "diseases"})`
    : r.match === "named"
      ? "In name or medical area"
      : r.match === "description"
        ? "In description only"
        : "";

export function erdriCsv(rows: ErdriRow[], meta: { query: string; source: string }): string {
  const lines: (string | number)[][] = [
    [`Source: ${meta.source}`],
    ["Real public information (registry metadata, organisations only): rare disease registries in ERDRI.dor. Not the BC Platforms partner network. Internal use only."],
    [`Search: ${meta.query}`],
    [],
    [
      "Registry",
      "Acronym",
      "ERDRI link",
      "Match",
      "Country",
      "Institution",
      "Facility",
      "Department",
      "City",
      "Medical area",
      "Registry types",
      "Cases",
      "Cases as of",
      "Recruitment start",
      "Recruitment end",
      "Scope",
      "ERNs",
      "Biobanks",
      "Orphacodes matching",
      "Orphacodes (all)",
      "Sponsors",
      "Homepage",
      "ROR ID",
      "ROR name",
    ],
    ...rows.map((r) => [
      r.name,
      r.acronym,
      erdriRegistryUrl(r.acronym, r.id),
      erdriMatchLabel(r),
      r.country,
      r.institution,
      r.facility,
      r.department,
      r.city,
      r.area,
      r.types.join("; "),
      r.cases ?? "",
      r.casesAt,
      r.recruitStart,
      r.recruitEnd,
      r.scope,
      r.ern.join("; "),
      r.biobanks || "",
      r.orphaHits.map((o) => `ORPHA:${o.code} ${o.name}`).join("; "),
      r.orpha.map((o) => `ORPHA:${o.code}`).join("; "),
      r.sponsors.join("; "),
      r.homepage,
      r.holderRor?.id ?? "",
      r.holderRor?.name ?? "",
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
