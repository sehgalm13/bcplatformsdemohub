/**
 * Site Intelligence, real-world data mode: the French national health data metadata catalogue
 * (Catalogue national de métadonnées, catalogue-metadonnees.health-data-hub.fr, Health Data Hub). Pure
 * functions, unit-tested. Public catalogue metadata declared by data controllers (no patient data), not
 * the BC Platforms partner network. `compactHdh` keeps only the fields listed in its comment: never the
 * contact points, emails or the "creator" when it names a person; descriptions are reduced to their
 * distinct words for matching and never shown.
 */
import { acceptRorForPartner } from "./ehden-model";
import { textWords } from "./hdruk-model";
import { allWordsIn, naming, queryNames, gathered, withForeign } from "./disease-names";
import { csvCell, normaliseName, type RorCandidate, type RorMatch } from "./site-intel-model";

export const HDH_CATALOGUE = "https://catalogue-metadonnees.health-data-hub.fr/";

interface Text {
  content?: string | null;
  language?: string | null;
}
interface Org {
  name?: string | null;
  website?: string | null;
}
/** A full public record (`/form/datasets/<id>/full/public`), the parts `compactHdh` reads. */
export interface HdhRaw {
  id?: string;
  titles?: Text[] | null;
  acronym?: Text[] | null;
  description?: Text[] | null;
  initial_purpose?: Text[] | null;
  keywords?: Text[] | null;
  population_coverage?: string | null;
  geographic_coverage?: string[] | null;
  temporal_coverage?: { period_of_time_start_date?: string | null; period_of_time_end_date?: string | null } | null;
  frequency_of_update?: string | null;
  number_of_records?: number | null;
  effectif?: number | null;
  minimum_age?: number | null;
  maximum_age?: number | null;
  access_rights?: string | null;
  primary_identifier?: string | null;
  creator?: Org | null;
  publisher?: Org | null;
  samples?: { tables?: { columns?: unknown[] | null }[] | null }[] | null;
  /** Read only to recognise a person named as creator or publisher; never kept. */
  contacts?: { contact_point_name?: string | null }[] | null;
}

/** One dataset, the fields the tool keeps. */
export interface HdhDataset {
  id: string;
  title: string;
  /** The French title when the English one is shown (else ""). */
  titleFr: string;
  acronym: string;
  /** The organisation that holds the data (see `holderOf`). */
  holder: string;
  holderId: string;
  holderWebsite: string;
  /** Made available through the Health Data Hub's platform (the "PDS"). */
  viaPds: boolean;
  keywords: string[];
  /** Distinct words of the description, purpose and population text: for matching only, never shown. */
  descWords: string;
  /** Who is in the dataset, as declared (shown, at most 240 characters). */
  population: string;
  individuals: number | null;
  records: number | null;
  minAge: number | null;
  maxAge: number | null;
  start: string;
  end: string;
  frequency: string;
  /** "national" when it covers France as a whole; else the regional NUTS codes as given. */
  coverage: string;
  /** Variables documented in the catalogue's sample tables. */
  variables: number;
  access: string;
  url: string;
}

const pick = (list: Text[] | null | undefined, lang: string) => (list ?? []).find((t) => t.language === lang && t.content?.trim())?.content?.trim() ?? "";
const first = (list: Text[] | null | undefined) => pick(list, "en") || pick(list, "fr") || (list ?? []).find((t) => t.content?.trim())?.content?.trim() || "";
const last = (uri: string | null | undefined) => (uri ?? "").split("/").filter(Boolean).pop() ?? "";
const day = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : "");
const count = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);

/**
 * A name that is a person rather than an organisation: it carries a title ("Pr Timsit", "Dr ...") or
 * contains the name of one of the record's contact points ("Samantha ..." when she is the contact).
 * Contact names are only compared here, never kept.
 */
export function looksLikePerson(name: string, contactNames: string[] = []): boolean {
  const n = name.trim();
  if (/(^|[\s(-])(pr|dr|prof|professeur|docteur|mme|mr)\.?\s+[A-ZÀ-Ý]/i.test(n)) return true;
  const key = normaliseName(n);
  return contactNames.some((c) => {
    const k = normaliseName(c);
    return k.length >= 5 && (key === k || key.includes(k));
  });
}

const HDH_NAMES = /^(health data hub|plateforme des donn[ée]es de sant[ée]|pds)$/i;

/**
 * The data holder: the publisher, unless the publisher is the Health Data Hub itself (datasets made
 * available "via la PDS"), then the creator (the data controller). A name that is a person is never
 * used: the other organisation, else the website's address, stands in.
 */
export function holderOf(r: Pick<HdhRaw, "creator" | "publisher" | "contacts">): { name: string; website: string; viaPds: boolean } {
  const contacts = (r.contacts ?? []).map((c) => c.contact_point_name ?? "").filter(Boolean);
  const person = (n: string) => looksLikePerson(n, contacts);
  const pub = (r.publisher?.name ?? "").trim();
  const cre = (r.creator?.name ?? "").trim();
  const viaPds = HDH_NAMES.test(pub);
  const order: Org[] = viaPds ? [r.creator ?? {}] : [r.publisher ?? {}, r.creator ?? {}];
  for (const o of order) {
    const n = (o.name ?? "").trim();
    if (n && !person(n) && !HDH_NAMES.test(n)) return { name: n, website: o.website?.trim() ?? "", viaPds };
  }
  const site = order.map((o) => o.website?.trim()).find(Boolean) ?? "";
  let host = "";
  try {
    host = site ? new URL(site).hostname.replace(/^www\./, "") : "";
  } catch {
    host = "";
  }
  return { name: host || (viaPds ? "Not given" : pub && !person(pub) ? pub : cre && !person(cre) ? cre : "Not given"), website: site, viaPds };
}

/**
 * The fields the tool keeps: ID, titles, acronym, the data holder (`holderOf`) and its website, whether it
 * is made available via the Health Data Hub, keywords, population text, numbers of individuals and
 * records, ages, period, update frequency, geographic coverage, the number of documented variables,
 * access rights and the catalogue address. The description, purpose and population text become word
 * sets for matching. Never read: contacts, emails, the creator's name when it is a person.
 */
export function compactHdh(r: HdhRaw): HdhDataset | null {
  const id = (r.id ?? last(r.primary_identifier)).trim();
  const en = pick(r.titles, "en");
  const fr = pick(r.titles, "fr");
  const title = en || fr || first(r.titles);
  if (!id || !title) return null;
  const h = holderOf(r);
  const geo = (r.geographic_coverage ?? []).map(last).filter(Boolean);
  const url = r.primary_identifier?.startsWith(HDH_CATALOGUE) ? r.primary_identifier : `${HDH_CATALOGUE}datasets/${encodeURIComponent(id)}`;
  return {
    id,
    title,
    titleFr: en && fr && en !== fr ? fr : "",
    acronym: first(r.acronym),
    holder: h.name,
    holderId: `h:${normaliseName(h.name).replace(/ /g, "-").slice(0, 80)}`,
    holderWebsite: h.website,
    viaPds: h.viaPds,
    keywords: [...new Set((r.keywords ?? []).map((k) => (k.content ?? "").trim()).filter((k) => k && k.length <= 80 && !/@/.test(k)))],
    descWords: textWords([...(r.description ?? []), ...(r.initial_purpose ?? [])].map((t) => t.content ?? "").join(" ") + " " + (r.population_coverage ?? "")),
    population: (r.population_coverage ?? "").replace(/\S+@\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 240),
    individuals: count(r.effectif),
    records: count(r.number_of_records),
    minAge: typeof r.minimum_age === "number" ? r.minimum_age : null,
    maxAge: typeof r.maximum_age === "number" ? r.maximum_age : null,
    start: day(r.temporal_coverage?.period_of_time_start_date),
    end: day(r.temporal_coverage?.period_of_time_end_date),
    frequency: last(r.frequency_of_update).toLowerCase().replace(/^cont$/, "continuous"),
    coverage: !geo.length ? "" : geo.every((g) => g === "FR") ? "national" : geo.join(", "),
    variables: (r.samples ?? []).reduce((a, s) => a + (s.tables ?? []).reduce((b, t) => b + (t.columns?.length ?? 0), 0), 0),
    access: last(r.access_rights).toLowerCase(),
    url,
  };
}

// ---------- the search ----------

/**
 * French spellings searched for common conditions, as word sets (all words must appear; accents and
 * plurals ignored). Shown on the page, so a search never matches by a hidden translation.
 */
const FRENCH: [RegExp, string[][]][] = [
  [/\b(lung cancer|nsclc|sclc|lung carcinoma)\b/i, [["cancer", "poumon"], ["cancer", "bronchique"], ["cbpc"], ["cbnpc"]]],
  [/\bbreast (cancer|carcinoma)\b/i, [["cancer", "sein"]]],
  [/\b(colorectal|colon|rectal) (cancer|carcinoma)\b|\bcrc\b/i, [["cancer", "colorectal"], ["cancer", "colon"], ["cancer", "rectum"]]],
  [/\bprostate (cancer|carcinoma)\b/i, [["cancer", "prostate"]]],
  [/\bmelanoma\b/i, [["melanome"]]],
  [/\bovarian (cancer|carcinoma)\b/i, [["cancer", "ovaire"]]],
  [/\b(gastric|stomach) (cancer|carcinoma)\b/i, [["cancer", "estomac"], ["cancer", "gastrique"]]],
  [/\bpancreatic (cancer|carcinoma)\b/i, [["cancer", "pancreas"]]],
  [/\b(kidney|renal) (cancer|carcinoma)\b/i, [["cancer", "rein"]]],
  [/\btype 2 diabetes\b|\bt2dm?\b/i, [["diabete", "type", "2"]]],
  [/^diabetes$/i, [["diabete"]]],
  [/\brheumatoid arthritis\b/i, [["polyarthrite", "rhumatoide"]]],
  [/\bstroke\b/i, [["avc"], ["accident", "vasculaire", "cerebral"]]],
  [/\b(myocardial infarction|heart attack)\b/i, [["infarctus", "myocarde"]]],
  [/\bheart failure\b/i, [["insuffisance", "cardiaque"]]],
  [/\b(alzheimer|dementia)\b/i, [["alzheimer"], ["demence"]]],
  [/\brare diseases?\b/i, [["maladies", "rares"]]],
  [/\basthma\b/i, [["asthme"]]],
  [/\bcopd\b|\bchronic obstructive pulmonary\b/i, [["bpco"]]],
];
export function frenchTerms(condition: string | string[]): string[][] {
  const names = [condition].flat();
  return withForeign(FRENCH.filter(([re]) => names.some((n) => re.test(n.trim()))).flatMap(([, t]) => t), gathered.of(names).french);
}

export interface HdhQuery {
  condition: string;
  /** All names of the disease (`withAllNames`). */
  names?: string[];
  /** Keep datasets that mention the condition only in their description, purpose or population. */
  description: boolean;
  minIndividuals: number | null;
  /** Only datasets made available via the Health Data Hub. */
  pds: boolean;
  holder: string;
}

export class HdhQueryError extends Error {}
const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+&]*$/u;

export function parseHdhQuery(q: Record<string, string | string[] | undefined>): HdhQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const condition = one("condition").trim();
  if (condition.length > 120 || !TEXT_RE.test(condition)) throw new HdhQueryError("Condition can use letters, digits, spaces and . , ' ( ) - / + & only (120 characters at most).");
  const minRaw = one("minpop");
  const minIndividuals = minRaw ? Number(minRaw) : null;
  if (minIndividuals !== null && (!Number.isInteger(minIndividuals) || minIndividuals < 0)) throw new HdhQueryError("Minimum number of individuals must be a whole number.");
  const holder = one("holder").trim();
  if (holder && !/^h:[a-z0-9-]{1,80}$/.test(holder)) throw new HdhQueryError("Unknown data holder.");
  return { condition, description: one("desc") !== "0", minIndividuals, pds: one("pds") === "1", holder };
}

export type HdhMatchKind = "named" | "description" | "any";

function anyFrench(sets: string[][], text: string): boolean {
  return sets.some((words) => allWordsIn(words.join(" "), text));
}

export function hdhMatch(d: HdhDataset, q: HdhQuery): HdhMatchKind | null {
  if (q.holder && d.holderId !== q.holder) return null;
  if (q.pds && !d.viaPds) return null;
  if (q.minIndividuals !== null && !(d.individuals !== null && d.individuals >= q.minIndividuals)) return null;
  if (!q.condition) return "any";
  const fr = frenchTerms(queryNames(q));
  const named = [d.title, d.titleFr, d.acronym, ...d.keywords].join(" ; ");
  const own = naming(queryNames(q), named);
  if (own === "named" || anyFrench(fr, named)) return "named";
  // Only the opposite, or another type of it, is another disease.
  if (own === "other") return null;
  if (q.description && (allWordsIn(queryNames(q), d.descWords) || anyFrench(fr, d.descWords))) return "description";
  return null;
}

export interface HdhRow extends HdhDataset {
  match: HdhMatchKind;
  holderRor: RorMatch | null;
}

const RANK: Record<HdhMatchKind, number> = { named: 0, description: 1, any: 0 };

export function hdhRows(datasets: HdhDataset[], ror: Record<string, RorMatch | null | undefined>, q: HdhQuery): HdhRow[] {
  const rows: HdhRow[] = [];
  for (const d of datasets) {
    const match = hdhMatch(d, q);
    if (match) rows.push({ ...d, match, holderRor: ror[d.holderId] ?? null });
  }
  return rows.sort((a, b) => RANK[a.match] - RANK[b.match] || (b.individuals ?? -1) - (a.individuals ?? -1) || a.title.localeCompare(b.title));
}

/** A holder for each key, with the website of one of its datasets (for ROR). */
export function hdhHolders(datasets: HdhDataset[]): { id: string; name: string; website: string }[] {
  const out = new Map<string, { id: string; name: string; website: string }>();
  for (const d of datasets) if (!out.has(d.holderId) && d.holder !== "Not given") out.set(d.holderId, { id: d.holderId, name: d.holder, website: d.holderWebsite });
  return [...out.values()];
}

/** ROR for a holder: the EHDEN partner rule (website, or every word of the name), in France. */
export const acceptRorForHdhHolder = (h: { name: string; website: string }, items: RorCandidate[]) => acceptRorForPartner({ name: h.name, country: "France", website: h.website }, items);

/** Datasets per ROR organisation of their holder, for the cross-reference in registry mode. */
export function hdhByRor(datasets: HdhDataset[], ror: Record<string, RorMatch | null | undefined>): Map<string, { holderId: string; names: string[] }> {
  const out = new Map<string, { holderId: string; names: string[] }>();
  for (const d of datasets) {
    const id = ror[d.holderId]?.id;
    if (!id) continue;
    const e = out.get(id) ?? { holderId: d.holderId, names: [] };
    e.names.push(d.acronym || d.title);
    out.set(id, e);
  }
  return out;
}

export const hdhPeriod = (d: Pick<HdhDataset, "start" | "end">) => (d.start || d.end ? `${d.start.slice(0, 4) || "?"}–${d.end.slice(0, 4) || "ongoing"}` : "");
export const hdhAges = (d: Pick<HdhDataset, "minAge" | "maxAge">) =>
  d.minAge === null && d.maxAge === null ? "" : d.maxAge === null || d.maxAge >= 120 ? `${d.minAge ?? 0}+ years` : `${d.minAge ?? 0}–${d.maxAge} years`;

export function hdhCsv(rows: HdhRow[], meta: { query: string; source: string }): string {
  const lines: (string | number)[][] = [
    [`Source: ${meta.source}`],
    ["Real public catalogue metadata (declared by data controllers), not patient data and not the BC Platforms partner network. Internal use only."],
    [`Search: ${meta.query}`],
    [],
    ["Dataset", "French title", "Acronym", "Catalogue address", "Matches the condition", "Data holder", "Holder ROR ID", "Via the Health Data Hub (PDS)", "Population (as declared)", "Individuals", "Records", "Ages", "Start", "End", "Update frequency", "Coverage", "Variables documented", "Access rights"],
    ...rows.map((r) => [
      r.title,
      r.titleFr,
      r.acronym,
      r.url,
      r.match === "named" ? "Names it (title, acronym or keywords)" : r.match === "description" ? "Mentioned in its description only" : "",
      r.holder,
      r.holderRor?.id ?? "",
      r.viaPds ? "Yes" : "No",
      r.population,
      r.individuals ?? "",
      r.records ?? "",
      hdhAges(r),
      r.start,
      r.end,
      r.frequency,
      r.coverage,
      r.variables,
      r.access,
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
