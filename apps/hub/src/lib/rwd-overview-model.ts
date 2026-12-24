/**
 * Site Intelligence, real-world data mode, "All sources" overview: one condition and one set of countries
 * searched across every real-world data source the hub holds, using each source's own search (so every
 * count equals what that source's tab shows with the same search), then the holders combined across
 * sources where they share a ROR organisation. Pure functions, unit-tested; the server part
 * (`rwd-overview.ts`) runs the searches.
 *
 * Principles: nothing is ranked by a made-up score; matches keep each source's own wording; strong and
 * weaker matches stay apart; records only count where the source's own filter puts them; sources that
 * cover one country only are skipped when that country is not chosen; ERN membership and EHDEN data
 * partnership say nothing about a condition, so they are badges, never evidence.
 */
import type { BbmriRow } from "./bbmri-model";
import { bbmriCollectionUrl } from "./bbmri-model";
import type { ErdriRow } from "./erdri-model";
import { erdriRegistryUrl } from "./erdri-model";
import type { ErnBadgeInfo } from "./ern-model";
import type { HdhRow } from "./hdhfr-model";
import type { HdrRow } from "./hdruk-model";
import { hdrDatasetUrl } from "./hdruk-model";
import type { HriRow } from "./hri-model";
import { hriDatasetUrl, hriHolderName } from "./hri-model";
import type { RwdRow } from "./rwd-model";
import { emaSourceUrl } from "./rwd-model";
import type { StudyRow } from "./ema-studies-model";
import { emaStudyUrl, nameKey } from "./ema-studies-model";
import { ALL_COUNTRIES, csvCell, type RorMatch } from "./site-intel-model";

// ---------- the sources ----------

export type EvidenceSource = "ema" | "emaStudies" | "hdruk" | "hdhfr" | "hri" | "bbmri" | "erdri";
export type OverviewSourceId = EvidenceSource | "ern" | "ehden" | "claims";

export interface OverviewSourceDef {
  id: OverviewSourceId;
  /** As on the source's tab. */
  label: string;
  /** Short name for chips and CSV columns. */
  short: string;
  unit: [string, string];
  /** What the records are, in one line. */
  what: string;
  /** The one country a national catalogue covers (skipped when it is not chosen). */
  country?: string;
  /** No condition: ERN and EHDEN are badges on institutions, never evidence. */
  attribute?: boolean;
  /** No condition and no institutions: a reference list by country (claims databases), shown on its card only. */
  reference?: boolean;
}

export const OVERVIEW_SOURCES: OverviewSourceDef[] = [
  { id: "ema", label: "HMA-EMA catalogue: data sources", short: "EMA data sources", unit: ["data source", "data sources"], what: "Real-world data sources registered by their holders (Europe), from the last uploaded export." },
  { id: "emaStudies", label: "HMA-EMA catalogue: studies", short: "EMA studies", unit: ["study", "studies"], what: "Real-world studies registered in the catalogue (formerly the EU PAS Register), from the last uploaded export." },
  { id: "hdruk", label: "HDR UK Innovation Gateway", short: "HDR UK", unit: ["dataset", "datasets"], what: "Datasets published by UK data custodians.", country: "United Kingdom" },
  { id: "hdhfr", label: "French national catalogue (Health Data Hub)", short: "French catalogue", unit: ["dataset", "datasets"], what: "Datasets described by French data controllers.", country: "France" },
  { id: "hri", label: "Health-RI catalogue (Netherlands)", short: "Health-RI", unit: ["dataset", "datasets"], what: "Datasets described by Dutch data holders.", country: "Netherlands" },
  { id: "bbmri", label: "BBMRI-ERIC Directory (biobanks)", short: "BBMRI-ERIC", unit: ["sample collection", "sample collections"], what: "Sample collections of European biobanks." },
  { id: "erdri", label: "ERDRI (rare disease registries)", short: "ERDRI", unit: ["rare disease registry", "rare disease registries"], what: "Rare disease registries in Europe (EU directory)." },
  { id: "ern", label: "European Reference Networks (hospitals)", short: "ERN", unit: ["member hospital", "member hospitals"], what: "Hospitals with expert teams for rare and complex diseases. No condition: shown as a badge.", attribute: true },
  { id: "ehden", label: "EHDEN data partners (OMOP)", short: "EHDEN", unit: ["data partner", "data partners"], what: "Institutions EHDEN lists as mapping their data to OMOP. No condition: shown as a badge.", attribute: true },
  {
    id: "claims",
    label: "Claims and administrative data",
    short: "Claims",
    unit: ["claims or administrative database", "claims or administrative databases"],
    what: "By country: the EMA catalogue's claims-type sources and the team's curated list. Not described by condition.",
    attribute: true,
    reference: true,
  },
];
export const sourceDef = (id: OverviewSourceId) => OVERVIEW_SOURCES.find((s) => s.id === id)!;
export const EVIDENCE_SOURCES = OVERVIEW_SOURCES.filter((s) => !s.attribute).map((s) => s.id as EvidenceSource);

// ---------- the query ----------

export interface OverviewQuery {
  condition: string;
  countries: string[];
  /** Count weaker matches (general sources, description-only, broad, ICD-10 block) in the institution table. */
  weak: boolean;
  /** Leave out institutions whose only evidence is conducting studies (often companies and CROs). */
  holdersOnly: boolean;
}

export class OverviewQueryError extends Error {}
const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+]*$/u;

export function parseOverviewQuery(q: Record<string, string | string[] | undefined>): OverviewQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const condition = one("condition").trim();
  if (condition.length > 120 || !TEXT_RE.test(condition)) throw new OverviewQueryError("Condition can use letters, digits, spaces and . , ' ( ) - / + only (120 characters at most).");
  const countries = [...new Set(many("countries"))];
  for (const c of countries) if (!ALL_COUNTRIES.includes(c)) throw new OverviewQueryError(`Unknown country: ${c}`);
  return { condition, countries, weak: one("weak") === "1", holdersOnly: one("holders") === "1" };
}

/** A national catalogue is searched only when its country is chosen (or no country is). */
export const inScope = (def: OverviewSourceDef, q: Pick<OverviewQuery, "countries">) => !def.country || !q.countries.length || q.countries.includes(def.country);

/** The query string for a source's tab with the same search (plus `extra`, e.g. a holder). */
export function tabParams(id: OverviewSourceId, q: Pick<OverviewQuery, "condition" | "countries">, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  p.set("mode", "rwd");
  const cat: Partial<Record<OverviewSourceId, string>> = { hdruk: "hdruk", hdhfr: "hdhfr", hri: "hri", bbmri: "bbmri", erdri: "erdri", ern: "ern", ehden: "ehden", claims: "claims" };
  if (cat[id]) p.set("cat", cat[id]!);
  if (id === "emaStudies") p.set("view", "studies");
  if (id !== "ern" && id !== "ehden" && id !== "claims") {
    p.set("go", "1");
    if (q.condition) p.set("condition", q.condition);
  }
  // The claims tab has no condition search; it keeps the condition only to carry it back to the other tabs.
  if (id === "claims" && q.condition) p.set("condition", q.condition);
  // The national catalogues have no country filter: they cover one country.
  if (id !== "hdhfr" && id !== "hri") for (const c of q.countries) p.append("countries", c);
  for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
  return p.toString();
}

/** The parameter each tab uses to show one holder. */
export const HOLDER_PARAM: Record<EvidenceSource, string> = { ema: "holder", emaStudies: "inst", hdruk: "holder", hdhfr: "holder", hri: "holder", bbmri: "biobank", erdri: "holder" };

// ---------- normalised records ----------

/** How a record matches, in its source's own words; `strong` when the condition is named in the record. */
export interface MatchKind {
  key: string;
  label: string;
  strong: boolean;
}

const KINDS: Record<EvidenceSource, Record<string, MatchKind>> = {
  ema: {
    disease: { key: "disease", label: "Names it", strong: true },
    general: { key: "general", label: "General sources (no disease focus; may hold it, not checked)", strong: false },
  },
  emaStudies: { named: { key: "named", label: "Names it", strong: true }, description: { key: "description", label: "In description only", strong: false } },
  hdruk: { named: { key: "named", label: "Names it", strong: true }, description: { key: "description", label: "In description only", strong: false } },
  hdhfr: { named: { key: "named", label: "Names it", strong: true }, description: { key: "description", label: "In description only", strong: false } },
  hri: { named: { key: "named", label: "Names it", strong: true }, description: { key: "description", label: "In description only", strong: false } },
  bbmri: {
    named: { key: "named", label: "Name or list it (name, diagnosis or ICD-10 category)", strong: true },
    block: { key: "block", label: "In a related ICD-10 block", strong: false },
    broad: { key: "broad", label: "Broad collections (over 50 diagnoses)", strong: false },
    description: { key: "description", label: "In description only", strong: false },
  },
  erdri: {
    orpha: { key: "orpha", label: "List it among their rare diseases", strong: true },
    named: { key: "named", label: "Name it (name or medical area)", strong: true },
    broad: { key: "broad", label: "Broad registries (over 50 diseases)", strong: false },
    description: { key: "description", label: "In description only", strong: false },
  },
};
const ANY: MatchKind = { key: "any", label: "All records (no condition given)", strong: true };
export const matchKind = (source: EvidenceSource, key: string): MatchKind => (key === "any" ? ANY : (KINDS[source][key] ?? { key, label: key, strong: false }));

/** One matching record of a source (one row of its tab). */
export interface OverviewRecord {
  source: EvidenceSource;
  id: string;
  title: string;
  /** The holder as shown ("" when the source names none). */
  holder: string;
  kind: MatchKind;
  /** The record in its own catalogue. */
  url: string;
  /** A size as declared, for the top of the card ("12,000 individuals"), else "". */
  size: string;
  /** What the record's metadata states, normalised across sources (for the feasibility coverage matrix). */
  meta?: PublicMeta;
}

/** What one public record states (null: the source does not say). Silence is never read as yes or no. */
export interface PublicMeta {
  countries: string[];
  /** strong: names the condition; weak: only a weaker match (description, general source, broad). */
  conditionMatch: "strong" | "weak";
  dataModel: string | null;
  genomic: boolean | null;
  linkage: boolean | null;
  periodFrom: string | null;
  periodTo: string | null;
  ageMin: number | null;
  ageMax: number | null;
  size: string;
}
const blank = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
const meta = (m: Partial<PublicMeta> & Pick<PublicMeta, "countries" | "conditionMatch" | "size">): PublicMeta => ({
  dataModel: null, genomic: null, linkage: null, periodFrom: null, periodTo: null, ageMin: null, ageMax: null, ...m,
});

/** One record held (or, for studies, conducted) by one holder: the unit the institution table counts. */
export interface HolderLink {
  source: EvidenceSource;
  recordId: string;
  strong: boolean;
  holder: string;
  /** The holder's key in its source (the tab's holder parameter value). */
  holderKey: string;
  ror: RorMatch | null;
  /** The holder's country when the source says it ("" when it does not, e.g. a study's institution). */
  country: string;
}

const nf = (n: number) => n.toLocaleString("en-GB");

export function fromEmaRows(rows: RwdRow[]): { records: OverviewRecord[]; links: HolderLink[] } {
  return {
    records: rows.map((r) => ({
      source: "ema" as const,
      id: r.id,
      title: r.acronym && r.acronym !== r.name ? `${r.name} (${r.acronym})` : r.name,
      holder: r.holder,
      kind: matchKind("ema", r.match),
      url: emaSourceUrl(r.id),
      size: r.population !== null ? `${r.populationIsMin ? "≥ " : ""}${nf(r.population)} people` : "",
      meta: meta({ countries: r.countries ?? [], conditionMatch: matchKind("ema", r.match).strong ? "strong" : "weak", size: r.population !== null ? `${r.populationIsMin ? "≥ " : ""}${nf(r.population)} people` : "", dataModel: r.cdm ? [r.cdm, r.cdmVersion, r.cdmStatus ? `(${r.cdmStatus.toLowerCase()})` : ""].filter(Boolean).join(" ") : null, genomic: r.genetic === true || r.biomarker === true ? true : r.genetic === false && r.biomarker === false ? false : null, linkage: r.linkage, periodFrom: blank(r.firstCollection) }),
    })),
    links: rows
      .filter((r) => r.holder && r.holderId)
      .map((r) => ({ source: "ema" as const, recordId: r.id, strong: matchKind("ema", r.match).strong, holder: r.holder, holderKey: r.holderId, ror: r.holderRor ?? null, country: r.countries.length === 1 ? r.countries[0] : "" })),
  };
}

/** Studies: one record per study; one holder link per institution conducting it (its country is not given). */
export function fromStudyRows(rows: StudyRow[], ror: Record<string, RorMatch | null | undefined>): { records: OverviewRecord[]; links: HolderLink[] } {
  const links: HolderLink[] = [];
  for (const s of rows)
    for (const name of new Set(s.institutions)) {
      const key = nameKey(name);
      if (!key) continue;
      links.push({ source: "emaStudies", recordId: s.id, strong: matchKind("emaStudies", s.match).strong, holder: name, holderKey: key, ror: ror[key] ?? null, country: "" });
    }
  return {
    records: rows.map((s) => ({
      source: "emaStudies" as const,
      id: s.id,
      title: s.title,
      holder: s.institutions.slice(0, 2).join("; ") + (s.institutions.length > 2 ? ` and ${s.institutions.length - 2} more` : ""),
      kind: matchKind("emaStudies", s.match),
      url: emaStudyUrl(s.id),
      size: s.subjects !== null ? `${nf(s.subjects)} subjects (estimated)` : "",
      meta: meta({ countries: s.countries ?? [], conditionMatch: matchKind("emaStudies", s.match).strong ? "strong" : "weak", size: s.subjects !== null ? `${nf(s.subjects)} subjects (estimated)` : "", dataModel: blank(s.cdm) }),
    })),
    links,
  };
}

export function fromHdrRows(rows: HdrRow[]): { records: OverviewRecord[]; links: HolderLink[] } {
  return {
    records: rows.map((r) => ({
      source: "hdruk" as const,
      id: r.id,
      title: r.title,
      holder: r.publisher,
      kind: matchKind("hdruk", r.match),
      url: hdrDatasetUrl(r.id),
      size: r.population !== null && r.population > 0 ? `${nf(r.population)} people` : "",
      meta: meta({ countries: r.countries ?? [], conditionMatch: matchKind("hdruk", r.match).strong ? "strong" : "weak", size: r.population !== null && r.population > 0 ? `${nf(r.population)} people` : "", dataModel: r.standards?.length ? r.standards.join(", ") : null, periodFrom: blank(r.start), periodTo: blank(r.end) }),
    })),
    links: rows
      .filter((r) => r.publisher && r.holderId)
      .map((r) => ({ source: "hdruk" as const, recordId: r.id, strong: matchKind("hdruk", r.match).strong, holder: r.publisher, holderKey: r.holderId, ror: r.holderRor ?? null, country: "United Kingdom" })),
  };
}

export function fromHdhRows(rows: HdhRow[]): { records: OverviewRecord[]; links: HolderLink[] } {
  const named = (r: HdhRow) => r.holder && r.holder !== "Not given";
  return {
    records: rows.map((r) => ({
      source: "hdhfr" as const,
      id: r.id,
      title: r.title,
      holder: named(r) ? r.holder : "",
      kind: matchKind("hdhfr", r.match),
      url: r.url,
      size: r.individuals !== null ? `${nf(r.individuals)} individuals` : "",
      meta: meta({ countries: ["France"], conditionMatch: matchKind("hdhfr", r.match).strong ? "strong" : "weak", size: r.individuals !== null ? `${nf(r.individuals)} individuals` : "", periodFrom: blank(r.start), periodTo: blank(r.end), ageMin: r.minAge ?? null, ageMax: r.maxAge ?? null }),
    })),
    links: rows
      .filter((r) => named(r) && r.holderId)
      .map((r) => ({ source: "hdhfr" as const, recordId: r.id, strong: matchKind("hdhfr", r.match).strong, holder: r.holder, holderKey: r.holderId, ror: r.holderRor ?? null, country: "France" })),
  };
}

export function fromHriRows(rows: HriRow[]): { records: OverviewRecord[]; links: HolderLink[] } {
  return {
    records: rows.map((r) => ({
      source: "hri" as const,
      id: r.id,
      title: r.title,
      holder: hriHolderName(r),
      kind: matchKind("hri", r.match),
      url: hriDatasetUrl(r.id),
      size: r.individuals !== null ? `${nf(r.individuals)} individuals` : "",
      meta: meta({ countries: ["Netherlands"], conditionMatch: matchKind("hri", r.match).strong ? "strong" : "weak", size: r.individuals !== null ? `${nf(r.individuals)} individuals` : "", periodFrom: blank(r.start), periodTo: blank(r.end) }),
    })),
    // A website alone (no organisation name or ROR) is not a holder to rank.
    links: rows
      .filter((r) => r.holderId && (r.holder || r.holderRor))
      .map((r) => ({ source: "hri" as const, recordId: r.id, strong: matchKind("hri", r.match).strong, holder: hriHolderName(r), holderKey: r.holderId, ror: r.holderRor ?? null, country: "Netherlands" })),
  };
}

export function fromBbmriRows(rows: BbmriRow[]): { records: OverviewRecord[]; links: HolderLink[] } {
  return {
    records: rows.map((r) => ({
      source: "bbmri" as const,
      id: r.id,
      title: r.name,
      holder: r.biobank,
      kind: matchKind("bbmri", r.match),
      url: bbmriCollectionUrl(r.id),
      size: r.samples !== null ? `${nf(r.samples)} samples` : r.donors !== null ? `${nf(r.donors)} donors` : "",
      meta: meta({ countries: r.country ? [r.country] : [], conditionMatch: matchKind("bbmri", r.match).strong ? "strong" : "weak", size: r.samples !== null ? `${nf(r.samples)} samples` : r.donors !== null ? `${nf(r.donors)} donors` : "", genomic: /\b(DNA|RNA)\b|genom|genetic/i.test([...(r.materials ?? []), ...(r.dataCategories ?? [])].join(" ")) ? true : null, ageMin: (r.ageUnit ?? "").toUpperCase().startsWith("YEAR") ? r.ageLow : null, ageMax: (r.ageUnit ?? "").toUpperCase().startsWith("YEAR") ? r.ageHigh : null }),
    })),
    links: rows
      .filter((r) => r.biobank && r.biobankId)
      .map((r) => ({ source: "bbmri" as const, recordId: r.id, strong: matchKind("bbmri", r.match).strong, holder: r.biobank, holderKey: r.biobankId, ror: r.ror ?? null, country: r.country })),
  };
}

export function fromErdriRows(rows: ErdriRow[]): { records: OverviewRecord[]; links: HolderLink[] } {
  return {
    records: rows.map((r) => ({
      source: "erdri" as const,
      id: r.id,
      title: r.acronym && r.acronym !== r.name ? `${r.name} (${r.acronym})` : r.name,
      holder: r.institution || r.facility,
      kind: matchKind("erdri", r.match),
      url: erdriRegistryUrl(r.acronym, r.id),
      size: r.cases !== null ? `${nf(r.cases)} cases (registry total)` : "",
      meta: meta({ countries: r.country ? [r.country] : [], conditionMatch: matchKind("erdri", r.match).strong ? "strong" : "weak", size: r.cases !== null ? `${nf(r.cases)} cases (registry total)` : "", periodFrom: blank(r.recruitStart), periodTo: blank(r.recruitEnd) }),
    })),
    links: rows
      .filter((r) => r.holderId && (r.institution || r.facility))
      .map((r) => ({ source: "erdri" as const, recordId: r.id, strong: matchKind("erdri", r.match).strong, holder: r.institution || r.facility, holderKey: r.holderId, ror: r.holderRor ?? null, country: r.country })),
  };
}

// ---------- the source cards ----------

export type SourceStatus = "ok" | "no-upload" | "loading" | "error" | "out-of-scope";

export interface SourceCard {
  def: OverviewSourceDef;
  status: SourceStatus;
  /** Why it is not searched, or the loading / error message. */
  note: string;
  /** "read on" / "uploaded on" date (ISO), when known. */
  asOf?: string;
  asOfWord: "read" | "uploaded";
  /** Records per match kind, in the source's order (evidence sources). */
  kinds: { kind: MatchKind; n: number }[];
  strong: number;
  weak: number;
  /** For ERN and EHDEN: hospitals or partners in the chosen countries. */
  total: number;
  /** The first strong records (else the first records), as the tab orders them. */
  top: OverviewRecord[];
  /** For a reference list (claims): its first entries, as its tab orders them. */
  refs: { key: string; title: string; url: string; holder: string; note: string }[];
  href: string;
}

export function sourceCard(
  def: OverviewSourceDef,
  q: OverviewQuery,
  r: { status: SourceStatus; note?: string; asOf?: string; records?: OverviewRecord[]; total?: number; refs?: SourceCard["refs"] },
): SourceCard {
  const records = r.records ?? [];
  const order = def.attribute ? [] : [...Object.values(KINDS[def.id as EvidenceSource]), ANY];
  const kinds = order.map((kind) => ({ kind, n: records.filter((x) => x.kind.key === kind.key).length })).filter((k) => k.n > 0);
  const strong = records.filter((x) => x.kind.strong).length;
  const top = (strong ? records.filter((x) => x.kind.strong) : records).slice(0, 3);
  return {
    def,
    status: r.status,
    note: r.note ?? "",
    ...(r.asOf ? { asOf: r.asOf } : {}),
    asOfWord: def.id === "ema" || def.id === "emaStudies" ? "uploaded" : "read",
    kinds,
    strong,
    weak: records.length - strong,
    total: def.attribute ? (r.total ?? 0) : records.length,
    top,
    refs: r.refs ?? [],
    href: `/sites?${tabParams(def.id, q)}`,
  };
}

// ---------- institutions across sources ----------

export interface InstitutionSource {
  source: EvidenceSource;
  strong: number;
  weak: number;
  /** The holder spellings in that source, each with its record count and a link to the tab filtered to it. */
  holders: { name: string; n: number; href: string }[];
  /** The records' IDs in the source (strong and weaker apart), for shortlist snapshots. */
  ids: { strong: string[]; weak: string[] };
}

export interface OverviewInstitution {
  /** "ror:<id>" or "<source>|<holder key>" for holders not matched to ROR. */
  key: string;
  name: string;
  ror: RorMatch | null;
  /** The names the sources use, when they differ from `name`. */
  listedAs: string[];
  countries: string[];
  sources: InstitutionSource[];
  /** Sources with counted evidence (strong, or weak too when the query counts it). */
  sourceCount: number;
  /** Its only counted evidence is conducting studies (no data source, dataset, collection or registry). */
  studiesOnly: boolean;
  strong: number;
  weak: number;
  ern?: ErnBadgeInfo;
  ehden?: string[];
}

/**
 * Holders grouped into institutions: by ROR organisation where matched, else one row per holder and
 * source (not combined across sources, which would be a guess). Each record counts once per institution
 * and source. Rows need strong evidence (or weaker evidence when `q.weak`); with `q.holdersOnly`, rows
 * whose only evidence is conducting studies are left out. Ranked by the number of sources with counted
 * evidence, then counted records, then name.
 */
export function overviewInstitutions(
  links: HolderLink[],
  q: OverviewQuery,
  badges: { ern?: Map<string, ErnBadgeInfo>; ehden?: Map<string, string[]> } = {},
): OverviewInstitution[] {
  type Acc = { ror: RorMatch | null; names: Map<string, number>; countries: Map<string, number>; per: Map<EvidenceSource, { strong: Set<string>; weak: Set<string>; holders: Map<string, { name: string; recs: Set<string> }> }> };
  const groups = new Map<string, Acc>();
  for (const l of links) {
    const key = l.ror ? `ror:${l.ror.id}` : `${l.source}|${l.holderKey}`;
    const g = groups.get(key) ?? { ror: l.ror, names: new Map(), countries: new Map(), per: new Map() };
    groups.set(key, g);
    g.names.set(l.holder, (g.names.get(l.holder) ?? 0) + 1);
    if (l.country) g.countries.set(l.country, (g.countries.get(l.country) ?? 0) + 1);
    const p = g.per.get(l.source) ?? { strong: new Set<string>(), weak: new Set<string>(), holders: new Map() };
    g.per.set(l.source, p);
    (l.strong ? p.strong : p.weak).add(l.recordId);
    const h = p.holders.get(l.holderKey) ?? { name: l.holder, recs: new Set<string>() };
    h.recs.add(l.recordId);
    p.holders.set(l.holderKey, h);
  }
  const out: OverviewInstitution[] = [];
  for (const [key, g] of groups) {
    const sources: InstitutionSource[] = [];
    for (const source of EVIDENCE_SOURCES) {
      const p = g.per.get(source);
      if (!p) continue;
      for (const id of p.strong) p.weak.delete(id);
      sources.push({
        source,
        strong: p.strong.size,
        weak: p.weak.size,
        ids: { strong: [...p.strong].sort(), weak: [...p.weak].sort() },
        holders: [...p.holders.entries()]
          .map(([hk, h]) => ({ name: h.name, n: h.recs.size, href: `/sites?${tabParams(source, q, { [HOLDER_PARAM[source]]: hk })}` }))
          .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
      });
    }
    const counted = sources.filter((s) => s.strong > 0 || (q.weak && s.weak > 0));
    if (!counted.length) continue;
    const studiesOnly = counted.every((s) => s.source === "emaStudies");
    if (studiesOnly && q.holdersOnly) continue;
    const byUse = [...g.names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n);
    const name = g.ror?.name || byUse[0] || "";
    out.push({
      key,
      name,
      ror: g.ror,
      listedAs: byUse.filter((n) => n.toLowerCase() !== name.toLowerCase()).slice(0, 4),
      countries: [...g.countries.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c),
      sources,
      sourceCount: counted.length,
      studiesOnly,
      strong: sources.reduce((a, s) => a + s.strong, 0),
      weak: sources.reduce((a, s) => a + s.weak, 0),
      ...(g.ror && badges.ern?.get(g.ror.id) ? { ern: badges.ern.get(g.ror.id) } : {}),
      ...(g.ror && badges.ehden?.get(g.ror.id) ? { ehden: badges.ehden.get(g.ror.id) } : {}),
    });
  }
  const counted = (i: OverviewInstitution) => i.strong + (q.weak ? i.weak : 0);
  return out.sort((a, b) => b.sourceCount - a.sourceCount || counted(b) - counted(a) || Number(!!b.ror) - Number(!!a.ror) || a.name.localeCompare(b.name));
}

// ---------- the summary ----------

/** A country name as it reads in a sentence ("the United Kingdom", "the Netherlands"). */
export const inText = (c: string) => (/^(United Kingdom|United States|Netherlands)$/.test(c) ? `the ${c}` : c);

const plural = (n: number, unit: [string, string]) => `${nf(n)} ${n === 1 ? unit[0] : unit[1]}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * "What this means", from the numbers by a fixed template: strong matches per kind of record, the
 * institutions behind them, weaker matches counted apart, and the sources not searched or not available.
 */
/**
 * The overview's summary in words. With `withCards` (the All sources page, where each source's card is shown beside it) the
 * per-source figures and the points the cards already say (badges, claims, sources not searched or not available) are left
 * out; without it (the feasibility public search, which shows no cards) everything is said here.
 */
export function overviewSummary(
  q: OverviewQuery,
  cards: SourceCard[],
  institutions: OverviewInstitution[],
  opts: { withCards?: boolean } = {},
): { headline: string; points: string[] } {
  const ok = cards.filter((c) => c.status === "ok" && !c.def.attribute);
  const pick = (ids: OverviewSourceId[]) => ok.filter((c) => ids.includes(c.def.id));
  const datasets = pick(["ema", "hdruk", "hdhfr", "hri"]);
  const parts: string[] = [];
  if (datasets.length) {
    const total = datasets.reduce((a, c) => a + c.strong, 0);
    const by = datasets.length > 1 && !opts.withCards ? ` (${datasets.map((c) => `${c.def.short} ${nf(c.strong)}`).join(", ")})` : "";
    parts.push(`${plural(total, ["data source or dataset", "data sources and datasets"])}${by}`);
  }
  const units: Partial<Record<OverviewSourceId, [string, string]>> = { emaStudies: ["real-world study", "real-world studies"], bbmri: ["sample collection", "sample collections"], erdri: ["rare disease registry", "rare disease registries"] };
  for (const id of ["emaStudies", "bbmri", "erdri"] as OverviewSourceId[]) {
    const c = pick([id])[0];
    if (c) parts.push(plural(c.strong, units[id]!));
  }
  const where = q.countries.length ? list(q.countries.map(inText)) : "";
  const headline = !parts.length
    ? "No source could be searched for this question (see the source cards)."
    : q.condition
      ? `For ${q.condition}${where ? ` in ${where}` : ""}: ${list(parts)} name or list it.`
      : `${where ? `In ${where}` : "Across all countries"}, the hub's copies hold ${list(parts)}.`;
  const points: string[] = [];
  if (parts.length) {
    const multi = institutions.filter((i) => i.sourceCount > 1).length;
    points.push(
      `${plural(institutions.length, ["institution holds or conducted", "institutions hold or conducted"])} at least one of them${q.weak ? " (weaker matches counted)" : ""}${q.holdersOnly ? ", institutions that only conducted studies left out" : ""}; ${nf(multi)} ${multi === 1 ? "appears" : "appear"} in two or more sources.`,
    );
  }
  const weak = ok.reduce((a, c) => a + c.weak, 0);
  if (q.condition && weak)
    points.push(`${plural(weak, ["weaker match", "weaker matches"])} (general sources, description only, broad or a related ICD-10 block) ${weak === 1 ? "is" : "are"} not counted above${q.weak ? ", but counted in the institution table" : ""}.`);
  if (opts.withCards) return { headline, points };
  const attr = cards.filter((c) => c.status === "ok" && c.def.attribute && !c.def.reference);
  if (attr.length) points.push(`${list(attr.map((c) => `${plural(c.total, c.def.unit)} (${c.def.short})`))}${where ? ` in ${where}` : ""}: shown as badges on institutions, as they say nothing about ${q.condition || "a condition"}.`);
  for (const c of cards.filter((x) => x.status === "ok" && x.def.reference))
    points.push(
      `${plural(c.total, c.def.unit)} ${where ? `${c.total === 1 ? "covers" : "cover"} ${where}` : c.total === 1 ? "is listed" : "are listed"} (the EMA catalogue's claims-type sources and the team's curated list): not described by condition${q.condition ? `, so not checked for ${q.condition}` : ""}.`,
    );
  const off = cards.filter((c) => c.status === "out-of-scope").map((c) => c.def.short);
  if (off.length) points.push(`Not searched because their country is not chosen: ${list(off)}.`);
  const missing = cards.filter((c) => c.status === "no-upload" || c.status === "loading" || c.status === "error").map((c) => c.def.short);
  if (missing.length) points.push(`Not available right now: ${list(missing)} (see the source cards).`);
  return { headline, points };
}

// ---------- CSV ----------

export function overviewCsv(q: OverviewQuery, cards: SourceCard[], institutions: OverviewInstitution[], meta: { sourceLines: string[] }): string {
  const ev = OVERVIEW_SOURCES.filter((s) => !s.attribute);
  const lines: (string | number)[][] = [
    ["Real public catalogue and directory metadata, not patient data and not the BC Platforms partner network. Internal use only."],
    [`Search: ${q.condition ? `condition: ${q.condition}` : "any condition"}; ${q.countries.length ? `countries: ${q.countries.join(", ")}` : "all countries"}; ${q.weak ? "weaker matches counted" : "strong matches counted"}${q.holdersOnly ? "; data holders only (study-only institutions left out)" : ""}`],
    ...meta.sourceLines.map((l) => [`Source: ${l}`]),
    ["Sources by status: " + cards.map((c) => `${c.def.short}: ${c.status === "ok" ? (c.def.attribute ? `${c.total} in the chosen countries` : `${c.strong} strong, ${c.weak} weaker`) : c.status}`).join("; ")],
    ["Institutions are combined across sources only where their holders were matched to the same ROR organisation."],
    [],
    [
      "Institution",
      "ROR ID",
      "ROR city",
      "Countries (as the sources give them)",
      "Listed as",
      "Sources with evidence",
      "Only conducted studies",
      "Strong matches",
      "Weaker matches",
      ...ev.flatMap((s) => [`${s.short}: strong`, `${s.short}: weaker`]),
      "ERN networks",
      "EHDEN data partner",
    ],
    ...institutions.map((i) => [
      i.name,
      i.ror?.id ?? "",
      i.ror?.city ?? "",
      i.countries.join("; "),
      i.listedAs.join("; "),
      i.sourceCount,
      i.studiesOnly ? "yes" : "",
      i.strong,
      i.weak,
      ...ev.flatMap((s) => {
        const x = i.sources.find((y) => y.source === s.id);
        return [x?.strong ?? "", x?.weak ?? ""];
      }),
      i.ern ? i.ern.members.map((m) => `${m.network} (${m.type})`).join("; ") : "",
      i.ehden ? i.ehden.join("; ") : "",
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}

// ---------- filtering the institution table ----------

export type TableSort = "sources" | "records" | "name";
export interface TableFilter {
  /** Only institutions with counted evidence in every one of these sources. */
  sources: EvidenceSource[];
  /** Words in the institution's name, the names the sources use, or its countries. */
  find: string;
  sort: TableSort;
  /** One institution (its key), from a registry row's "All sources" link. */
  focus: string;
}

export function parseTableFilter(q: Record<string, string | string[] | undefined>): TableFilter {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const sources = [...new Set(many("src"))].filter((s): s is EvidenceSource => (EVIDENCE_SOURCES as string[]).includes(s));
  const find = one("find").trim().slice(0, 80);
  if (find && !TEXT_RE.test(find)) throw new OverviewQueryError("Name filter can use letters, digits, spaces and . , ' ( ) - / + only.");
  const sort = (["sources", "records", "name"] as const).find((s) => s === one("sort")) ?? "sources";
  const focus = one("focus").trim();
  if (focus && (focus.length > 160 || !/^(ror:https:\/\/ror\.org\/0[a-z0-9]{6,12}|[a-zA-Z]+\|[^\s<>"]{1,140})$/.test(focus))) throw new OverviewQueryError("Unknown institution.");
  return { sources, find, sort, focus };
}

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** The institution table after the table's own filters and sort (the search itself is unchanged). */
export function filterInstitutions(rows: OverviewInstitution[], f: TableFilter, q: Pick<OverviewQuery, "weak">): OverviewInstitution[] {
  const words = fold(f.find).split(/[^a-z0-9]+/).filter(Boolean);
  const counted = (i: OverviewInstitution, s: EvidenceSource) => i.sources.some((x) => x.source === s && (x.strong > 0 || (q.weak && x.weak > 0)));
  const out = rows.filter((i) => {
    if (f.focus && i.key !== f.focus) return false;
    if (f.sources.length && !f.sources.every((s) => counted(i, s))) return false;
    if (words.length) {
      const hay = fold([i.name, ...i.listedAs, i.ror?.name ?? "", ...i.countries].join(" "));
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  const records = (i: OverviewInstitution) => i.strong + (q.weak ? i.weak : 0);
  if (f.sort === "records") return [...out].sort((a, b) => records(b) - records(a) || b.sourceCount - a.sourceCount || a.name.localeCompare(b.name));
  if (f.sort === "name") return [...out].sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

// ---------- real-world data on registry rows ----------

/** One source's records about the condition at one institution, for a registry row's chip. */
export interface RwdChip {
  source: EvidenceSource;
  /** Records that name the condition (strong matches only). */
  n: number;
  /** The source's tab with the same search, filtered to the holder spelling with most records. */
  href: string;
  /** Their titles, for the tooltip. */
  titles: string[];
}

/**
 * The real-world data of each ROR organisation that is about the search's condition: per source, the
 * records that name it (strong matches, as the source's tab and the All sources overview count them),
 * never everything the institution holds. Keyed by ROR id.
 */
export function rwdChipsByRor(institutions: OverviewInstitution[], records: OverviewRecord[]): Map<string, RwdChip[]> {
  const title = new Map(records.map((r) => [`${r.source}:${r.id}`, r.title]));
  const out = new Map<string, RwdChip[]>();
  for (const i of institutions) {
    if (!i.ror) continue;
    const chips = i.sources
      .filter((s) => s.strong > 0)
      .map((s) => ({ source: s.source, n: s.strong, href: s.holders[0]?.href ?? `/sites?${tabParams(s.source, { condition: "", countries: [] })}`, titles: s.ids.strong.map((id) => title.get(`${s.source}:${id}`) ?? "").filter(Boolean) }));
    if (chips.length) out.set(i.ror.id, chips);
  }
  return out;
}

const CHIP_WORDS: Record<EvidenceSource, { one: string; many: string; full: [string, string] }> = {
  ema: { one: "EMA data source", many: "EMA data sources", full: ["data source in the EMA catalogue", "data sources in the EMA catalogue"] },
  emaStudies: { one: "EMA study", many: "EMA studies", full: ["real-world study it conducted, in the EMA catalogue,", "real-world studies it conducted, in the EMA catalogue,"] },
  hdruk: { one: "HDR UK dataset", many: "HDR UK datasets", full: ["dataset it publishes on the HDR UK Gateway", "datasets it publishes on the HDR UK Gateway"] },
  hdhfr: { one: "French catalogue dataset", many: "French catalogue datasets", full: ["dataset in the French national catalogue", "datasets in the French national catalogue"] },
  hri: { one: "Health-RI dataset", many: "Health-RI datasets", full: ["dataset in the Health-RI catalogue", "datasets in the Health-RI catalogue"] },
  bbmri: { one: "biobank collection", many: "biobank collections", full: ["sample collection in the BBMRI-ERIC Directory", "sample collections in the BBMRI-ERIC Directory"] },
  erdri: { one: "rare disease registry", many: "rare disease registries", full: ["rare disease registry in ERDRI", "rare disease registries in ERDRI"] },
};

/** The chip's short text ("2 Health-RI datasets") and its full sentence for the tooltip. */
export function rwdChipText(c: RwdChip, condition: string): { text: string; full: string } {
  const w = CHIP_WORDS[c.source];
  const about = condition ? ` naming ${condition}` : "";
  const names = c.titles.length ? `: ${c.titles.slice(0, 3).join("; ")}${c.titles.length > 3 ? ` and ${c.titles.length - 3} more` : ""}` : "";
  return { text: `${c.n} ${c.n === 1 ? w.one : w.many}`, full: `${c.n} ${w.full[c.n === 1 ? 0 : 1]}${about}${names}` };
}
