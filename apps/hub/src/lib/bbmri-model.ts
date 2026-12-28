/**
 * Site Intelligence, real-world data mode: sample collections from the BBMRI-ERIC Directory
 * (directory.bbmri-eric.eu, the European biobank research infrastructure). Pure functions, unit-tested.
 * Public catalogue metadata declared by biobanks (no patient data), not the BC Platforms partner network.
 * `compactBbmri` never reads the `head` or `contact` people; descriptions are reduced to their distinct
 * words for matching and never shown. ICD-10 labels (© WHO, non-commercial research licence, as the
 * Directory states) are used only for matching; the page shows the codes.
 */
import { acceptRorForPartner } from "./ehden-model";
import { textWords } from "./hdruk-model";
import { emaCountry } from "./rwd-model";
import { allWordsIn, collectionIcd, namedInWords, naming, queryNames } from "./disease-names";
import { csvCell, type RorCandidate, type RorMatch } from "./site-intel-model";

const DIRECTORY = "https://directory.bbmri-eric.eu/ERIC/directory/#";
export const bbmriCollectionUrl = (id: string) => `${DIRECTORY}/collection/${encodeURIComponent(id)}`;
export const bbmriBiobankUrl = (id: string) => `${DIRECTORY}/biobank/${encodeURIComponent(id)}`;

/** A collection with more diagnoses than this is broad: an ICD-10 match there is shown as such. */
export const BROAD_DIAGNOSES = 50;

interface Label {
  label?: string | null;
}
/** A collection as the Directory's GraphQL API returns it, the parts `compactBbmri` reads. */
export interface BbmriRaw {
  id?: string;
  name?: string | null;
  acronym?: string | null;
  description?: string | null;
  withdrawn?: boolean | null;
  parent_collection?: { id?: string; name?: string | null } | null;
  country?: Label | null;
  size?: number | null;
  number_of_donors?: number | null;
  type?: Label[] | null;
  data_categories?: Label[] | null;
  materials?: Label[] | null;
  diagnosis_available?: { code?: string | null; label?: string | null }[] | null;
  age_low?: number | null;
  age_high?: number | null;
  age_unit?: Label | Label[] | null;
  collaboration_commercial?: boolean | null;
  combined_quality?: Label[] | null;
  keywords?: string[] | string | null;
  timestamp?: string | null;
  modified?: string | null;
  biobank?: { id?: string; name?: string | null; acronym?: string | null; location?: string | null; url?: string | null; juridical_person?: string | null; collaboration_commercial?: boolean | null; withdrawn?: boolean | null } | null;
}

/** One collection, the fields the tool keeps. */
export interface BbmriCollection {
  id: string;
  name: string;
  acronym: string;
  /** The parent collection's name when this is a sub-collection. */
  partOf: string;
  biobankId: string;
  biobank: string;
  /** The legal entity behind the biobank (for ROR), "" when the field names a person (`cleanLegalEntity`). */
  juridical: string;
  city: string;
  country: string;
  biobankUrl: string;
  types: string[];
  dataCategories: string[];
  materials: string[];
  /** ICD-10 codes (shown) of the diagnoses available. */
  icd: string[];
  /** Words of the diagnosis labels, keywords and description: for matching only, never shown. */
  matchWords: string;
  descWords: string;
  samples: number | null;
  donors: number | null;
  ageLow: number | null;
  ageHigh: number | null;
  ageUnit: string;
  /** Open to collaboration with commercial partners (the collection's answer, else its biobank's). */
  commercial: boolean | null;
  quality: string[];
  updated: string;
}

const labels = (l: Label[] | Label | null | undefined) =>
  [...new Set((Array.isArray(l) ? l : l ? [l] : []).map((x) => (x.label ?? "").trim()).filter((x) => x && !/^(other|not available|unknown)$/i.test(x)))];
const ORG_WORDS = /\b(univ|universit|hospital|hôpital|hopital|ospedal|klinik|clinic|ziekenhuis|krankenhaus|institut|istituto|centre|center|centro|centrum|fakult|faculty|faculté|facoltà|foundation|fondazione|fundación|fundació|stichting|stiftung|irccs|azienda|asst|chu|umc|nhs|trust|agency|agenzia|research|ricerca|biobank|registry|register|registro|council|ministry|society|network|gmbh|e\. ?v\.|s\.p\.a|srl|ltd|a\.s\.|sciensano|health|salud|sanità|santé|gesundheit|medical|medicine|medizin|oncolog|cancer|krebs|tumori)/i;
/**
 * The biobank's legal entity as an organisation, or "" when the field names a person: role prefixes are
 * dropped ("General Director IRCCS ..." to "IRCCS ..."), "X - Rector of University of Y" keeps "University
 * of Y", a personal title (Dr., Prof.) or a name without any organisation word gives "".
 */
export function cleanLegalEntity(raw: string | null | undefined): string {
  let s = (raw ?? "").replace(/\s+/g, " ").trim();
  if (s.includes("@")) return "";
  const role = s.match(/\b(rector|director|dean|president|head|chair(?:man|person)?|legal representative)\s+(?:of|der|des|del|della|di)\s+(.+)$/i);
  if (role) s = role[2].trim();
  s = s.replace(/^(general director|director general|director|direttore generale|dekan(?: der)?|dean(?: of)?|rector(?: of)?)\s*[-–:]?\s*/i, "").trim();
  if (/(^|[\s(])(dr|prof|mudr|dott|ing|mr|mrs|ms|doc)\.?\s/i.test(`${s} `)) return "";
  return ORG_WORDS.test(s) ? s : "";
}

/** A web address only when it is one (http or https, a host with a dot, no "@" or spaces); "www.x" gets https://. */
export function webSite(u: string | null | undefined): string {
  const t = (u ?? "").trim();
  if (!t || /[@\s]/.test(t)) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return url.hostname.includes(".") ? url.href : "";
  } catch {
    return "";
  }
}

/** Text with anything that looks like an email address removed. */
const noEmail = (t: string | null | undefined) => (t ?? "").replace(/\S+@\S+/g, "").replace(/\s+/g, " ").trim();

const pos = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);
const COUNTRY: Record<string, string> = { "Czech Republic": "Czechia", Turkey: "Turkey (Türkiye)", "United States of America": "United States" };

/**
 * The fields the tool keeps: ID, name, acronym, parent collection's name, biobank (name, legal entity,
 * city, country, website), types, data categories, materials, ICD-10 codes, samples, donors, ages,
 * commercial collaboration, quality marks and the last update. Diagnosis labels, keywords and the
 * description become word sets for matching. Never read: head, contact (people). Null for a withdrawn
 * collection or biobank, or one without an ID or name.
 */
export function compactBbmri(r: BbmriRaw): BbmriCollection | null {
  const id = (r.id ?? "").trim();
  const name = noEmail(r.name);
  if (!id || !name || r.withdrawn || r.biobank?.withdrawn) return null;
  const b = r.biobank ?? {};
  const country = (r.country && !Array.isArray(r.country) ? r.country.label : "")?.trim() ?? "";
  const diag = (r.diagnosis_available ?? []).filter((d) => d.code);
  const keywords = Array.isArray(r.keywords) ? r.keywords : r.keywords ? [r.keywords] : [];
  const day = (r.modified || r.timestamp || "").slice(0, 10);
  return {
    id,
    name,
    acronym: noEmail(r.acronym),
    partOf: r.parent_collection?.id ? noEmail(r.parent_collection.name) || "another collection" : "",
    biobankId: (b.id ?? "").trim(),
    biobank: noEmail(b.name),
    juridical: cleanLegalEntity(b.juridical_person),
    city: noEmail(b.location),
    country: COUNTRY[country] ?? emaCountry(country),
    biobankUrl: webSite(b.url),
    types: labels(r.type),
    dataCategories: labels(r.data_categories),
    materials: labels(r.materials),
    icd: [...new Set(diag.map((d) => d.code!.trim()))],
    matchWords: textWords([...diag.map((d) => d.label ?? ""), ...keywords].join(" ; ")),
    descWords: textWords(r.description),
    samples: pos(r.size),
    donors: pos(r.number_of_donors),
    ageLow: typeof r.age_low === "number" ? r.age_low : null,
    ageHigh: typeof r.age_high === "number" ? r.age_high : null,
    ageUnit: labels(r.age_unit)[0] ?? "",
    commercial: r.collaboration_commercial ?? b.collaboration_commercial ?? null,
    quality: labels(r.combined_quality),
    updated: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "",
  };
}

// ---------- ICD-10 ----------

/** "C34" in "C34", "C34.1" or a block such as "C30-C39" (letters and numbers compared). */
const icdKey = (c: string) => {
  const m = c.trim().toUpperCase().match(/^([A-Z])(\d{2})/);
  return m ? m[1].charCodeAt(0) * 100 + Number(m[2]) : null;
};
/** How a collection's codes relate to the condition's ICD-10 categories: the category itself, a block that contains it, or neither. */
export function icdRelation(codes: string[], categories: string[]): "category" | "block" | null {
  if (!categories.length) return null;
  let block = false;
  for (const raw of codes) {
    const c = raw.trim().toUpperCase();
    if (categories.some((cat) => c === cat || c.startsWith(`${cat}.`))) return "category";
    const range = c.match(/^([A-Z]\d{2})(?:\.\d+)?-([A-Z]\d{2})(?:\.\d+)?$/);
    if (range) {
      const lo = icdKey(range[1])!;
      const hi = icdKey(range[2])!;
      if (categories.some((cat) => {
        const k = icdKey(cat);
        return k !== null && k >= lo && k <= hi && hi - lo <= 20;
      }))
        block = true;
    }
  }
  return block ? "block" : null;
}

// ---------- the search ----------

export interface BbmriQuery {
  condition: string;
  /** All names of the disease (`withAllNames`). */
  names?: string[];
  countries: string[];
  materials: string[];
  dataCategories: string[];
  minSamples: number | null;
  minDonors: number | null;
  /** Only collections whose biobank answers yes to collaboration with commercial partners. */
  commercial: boolean;
  /** Keep broad collections (many diagnoses) and those that mention it only in their description. */
  broad: boolean;
  biobank: string;
}

export class BbmriQueryError extends Error {}
const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+&]*$/u;

export function parseBbmriQuery(q: Record<string, string | string[] | undefined>): BbmriQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const condition = one("condition").trim();
  if (condition.length > 120 || !TEXT_RE.test(condition)) throw new BbmriQueryError("Condition can use letters, digits, spaces and . , ' ( ) - / + & only (120 characters at most).");
  const list = (k: string, what: string) => {
    const v = [...new Set(many(k))];
    for (const x of v) if (x.length > 80 || !TEXT_RE.test(x)) throw new BbmriQueryError(`Unknown ${what}.`);
    return v;
  };
  const num = (k: string, what: string) => {
    const raw = one(k);
    const n = raw ? Number(raw) : null;
    if (n !== null && (!Number.isInteger(n) || n < 0)) throw new BbmriQueryError(`${what} must be a whole number.`);
    return n;
  };
  const biobank = one("biobank").trim();
  if (biobank && (biobank.length > 120 || !/^bbmri-eric:ID:[A-Za-z0-9_:.-]+$/.test(biobank))) throw new BbmriQueryError("Unknown biobank.");
  return {
    condition,
    countries: list("countries", "country"),
    materials: list("materials", "material"),
    dataCategories: list("datacats", "data category"),
    minSamples: num("minsamples", "Minimum samples"),
    minDonors: num("mindonors", "Minimum donors"),
    commercial: one("commercial") === "1",
    broad: one("broad") !== "0",
    biobank,
  };
}

/**
 * How a collection answers the condition: its ICD-10 category or its words in the name, acronym,
 * diagnoses or keywords ("named"); an ICD-10 block that contains the category ("block"); a broad
 * collection listing more than BROAD_DIAGNOSES diagnoses ("broad"); only its description ("description");
 * "any" when no condition was given.
 */
export type BbmriMatchKind = "named" | "block" | "broad" | "description" | "any";

export function bbmriMatch(c: BbmriCollection, q: BbmriQuery): BbmriMatchKind | null {
  if (q.biobank && c.biobankId !== q.biobank) return null;
  if (q.countries.length && !q.countries.includes(c.country)) return null;
  if (q.materials.length && !c.materials.some((m) => q.materials.includes(m))) return null;
  if (q.dataCategories.length && !c.dataCategories.some((m) => q.dataCategories.includes(m))) return null;
  if (q.minSamples !== null && !(c.samples !== null && c.samples >= q.minSamples)) return null;
  if (q.minDonors !== null && !(c.donors !== null && c.donors >= q.minDonors)) return null;
  if (q.commercial && c.commercial !== true) return null;
  if (!q.condition) return "any";
  const broad = c.icd.length > BROAD_DIAGNOSES;
  const names = queryNames(q);
  const own = naming(names, `${c.name} ; ${c.acronym}`);
  const nameHit = own === "named";
  const rel = icdRelation(c.icd, collectionIcd(names));
  // Its diagnoses and keywords are kept as words in their order: side by side they are the name; apart only with few diagnoses.
  const wordsHit = namedInWords(names, c.matchWords) || (c.icd.length <= 3 && allWordsIn(names, c.matchWords));
  let kind: BbmriMatchKind | null = null;
  if (nameHit) kind = "named";
  else if (rel === "category" || (wordsHit && own !== "other")) kind = broad ? "broad" : "named";
  else if (rel === "block") kind = broad ? "broad" : "block";
  else if (own !== "other" && (allWordsIn(names, c.matchWords) || allWordsIn(names, c.descWords))) kind = "description";
  if (!kind) return null;
  if (!q.broad && (kind === "broad" || kind === "description")) return null;
  return kind;
}

export interface BbmriRow extends BbmriCollection {
  match: BbmriMatchKind;
  /** The condition is in the collection's own name or acronym (a disease-specific collection). */
  inName: boolean;
  ror: RorMatch | null;
}

const RANK: Record<BbmriMatchKind, number> = { named: 0, any: 0, block: 1, broad: 2, description: 3 };

/** Matching collections: named first (the condition in the collection's own name first), then ICD-10 blocks, broad collections and description only; then by samples. */
export function bbmriRows(collections: BbmriCollection[], ror: Record<string, RorMatch | null | undefined>, q: BbmriQuery): BbmriRow[] {
  const rows: BbmriRow[] = [];
  for (const c of collections) {
    const match = bbmriMatch(c, q);
    if (match) rows.push({ ...c, match, inName: !!q.condition && naming(queryNames(q), `${c.name} ; ${c.acronym}`) === "named", ror: ror[c.biobankId] ?? null });
  }
  return rows.sort(
    (a, b) => RANK[a.match] - RANK[b.match] || Number(b.inName) - Number(a.inName) || (b.samples ?? b.donors ?? -1) - (a.samples ?? a.donors ?? -1) || a.name.localeCompare(b.name),
  );
}

/** Values present in the copy, most frequent first (the form's choices). */
export function bbmriChoices(cs: BbmriCollection[]) {
  const count = (f: (c: BbmriCollection) => string[]) => {
    const m = new Map<string, number>();
    for (const c of cs) for (const v of new Set(f(c))) if (v) m.set(v, (m.get(v) ?? 0) + 1);
    return [...m.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n || a.v.localeCompare(b.v));
  };
  return { countries: count((c) => [c.country]), materials: count((c) => c.materials), dataCategories: count((c) => c.dataCategories) };
}

/** One entry per biobank (for ROR matching). */
export function bbmriBiobanks(cs: BbmriCollection[]): { id: string; name: string; juridical: string; city: string; country: string; website: string }[] {
  const out = new Map<string, { id: string; name: string; juridical: string; city: string; country: string; website: string }>();
  for (const c of cs) if (c.biobankId && !out.has(c.biobankId)) out.set(c.biobankId, { id: c.biobankId, name: c.biobank, juridical: c.juridical, city: c.city, country: c.country, website: c.biobankUrl });
  return [...out.values()];
}

/** ROR for a biobank: its legal entity (else its name) by the EHDEN partner rule (website, or every word of the name). */
export const acceptRorForBiobank = (b: { name: string; juridical: string; country: string; website: string }, items: RorCandidate[]) =>
  acceptRorForPartner({ name: b.juridical || b.name, country: b.country, website: b.website }, items);

/** Collections per ROR organisation of their biobank, for the cross-reference in registry mode. */
export function bbmriByRor(cs: BbmriCollection[], ror: Record<string, RorMatch | null | undefined>): Map<string, { biobankId: string; names: string[] }> {
  const out = new Map<string, { biobankId: string; names: string[] }>();
  for (const c of cs) {
    const id = ror[c.biobankId]?.id;
    if (!id) continue;
    const e = out.get(id) ?? { biobankId: c.biobankId, names: [] };
    e.names.push(c.acronym || c.name);
    out.set(id, e);
  }
  return out;
}

export const bbmriAges = (c: Pick<BbmriCollection, "ageLow" | "ageHigh" | "ageUnit">) => {
  if (c.ageLow === null && c.ageHigh === null) return "";
  const unit = c.ageUnit && !/^years?$/i.test(c.ageUnit) ? ` ${c.ageUnit.toLowerCase()}` : " years";
  return c.ageHigh === null ? `${c.ageLow}+${unit}` : `${c.ageLow ?? 0}–${c.ageHigh}${unit}`;
};

const MATCH_TEXT: Record<BbmriMatchKind, string> = {
  named: "Names it (name, ICD-10 category or diagnosis)",
  block: "ICD-10 block that contains the condition",
  broad: `Broad collection (more than ${BROAD_DIAGNOSES} diagnoses)`,
  description: "Mentioned in its description, or its words apart among its diagnoses",
  any: "",
};

/** The chip for a row: what the match rests on. */
export function bbmriMatchLabel(r: Pick<BbmriRow, "match" | "inName" | "icd">): string {
  if (r.match === "named") return r.inName || r.icd.length <= 1 ? "Names it" : `Lists it (1 of ${r.icd.length} diagnoses)`;
  if (r.match === "block") return "ICD-10 block";
  if (r.match === "broad") return `Broad (${r.icd.length} diagnoses)`;
  if (r.match === "description") return "In description";
  return "";
}

export function bbmriCsv(rows: BbmriRow[], meta: { query: string; source: string }): string {
  const lines: (string | number)[][] = [
    [`Source: ${meta.source}`],
    ["Real public catalogue metadata (declared by biobanks), not patient data and not the BC Platforms partner network. Internal use only."],
    [`Search: ${meta.query}`],
    [],
    ["Collection", "Acronym", "Part of", "Directory link", "Matches the condition", "Biobank", "Legal entity", "Biobank ROR ID", "City", "Country", "Samples", "Donors", "Ages", "ICD-10 codes", "Materials", "Data categories", "Collection types", "Open to commercial collaboration", "Quality marks", "Last updated"],
    ...rows.map((r) => [
      r.name,
      r.acronym,
      r.partOf,
      bbmriCollectionUrl(r.id),
      r.match === "any" ? "" : `${bbmriMatchLabel(r)}: ${MATCH_TEXT[r.match]}`,
      r.biobank,
      r.juridical,
      r.ror?.id ?? "",
      r.city,
      r.country,
      r.samples ?? "",
      r.donors ?? "",
      bbmriAges(r),
      r.icd.length > BROAD_DIAGNOSES ? `${r.icd.length} codes` : r.icd.join("; "),
      r.materials.join("; "),
      r.dataCategories.join("; "),
      r.types.join("; "),
      r.commercial === null ? "Not given" : r.commercial ? "Yes" : "No",
      r.quality.join("; "),
      r.updated,
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
