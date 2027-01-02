/**
 * Site Intelligence, real-world data mode: the Health-RI national health data catalogue of the
 * Netherlands (catalogus.healthdata.nl; its public discovery API at api.healthdata.nl). Pure functions,
 * unit-tested. Public catalogue metadata declared by data holders (no patient data), not the BC Platforms
 * partner network. The catalogue lists many datasets under a named person as "publisher" (projects
 * registered by their researchers), so `hriHolder` keeps a publisher only when it is an organisation and
 * never shows a person's name; contacts and emails are never read; descriptions are reduced to their
 * distinct words for matching and never shown. Health-RI's terms restrict reuse of its website
 * information without permission; BC Platforms decided to proceed (see CLAUDE.md).
 */
import { orgOnly } from "./ema-studies-model";
import { acceptRorForPartner } from "./ehden-model";
import { sameKind } from "./ern-model";
import { textWords } from "./hdruk-model";
import { allWordsIn, naming, queryNames, gathered, withForeign } from "./disease-names";
import { csvCell, normaliseName, type RorCandidate, type RorMatch } from "./site-intel-model";

export const HRI_CATALOGUE = "https://catalogus.healthdata.nl/";
export const hriDatasetUrl = (id: string) => `${HRI_CATALOGUE}datasets/${encodeURIComponent(id)}`;

/** A row of the discovery API's search (`POST /discovery/api/v1/datasets/search`), the parts read. */
export interface HriRaw {
  id?: string;
  title?: string | null;
  description?: string | null;
  keywords?: string[] | null;
  publishers?: { name?: string | null; url?: string | null; identifier?: string[] | string | null; email?: string | null }[] | null;
  accessRights?: { label?: string | null } | null;
  numberOfUniqueIndividuals?: number | null;
  temporalCoverageStart?: string | null;
  temporalCoverageEnd?: string | null;
  modifiedAt?: string | null;
  isSeries?: boolean | null;
  inSeriesCount?: number | null;
}

export interface HriDataset {
  id: string;
  title: string;
  keywords: string[];
  /** Distinct words of the description: for matching only, never shown. */
  descWords: string;
  /** The holding organisation, or "" when the catalogue names a person (see `hriHolder`). */
  holder: string;
  holderId: string;
  /** The organisation's website (a homepage only), shown when no organisation name can be kept. */
  holderSite: string;
  /** A ROR ID the catalogue gives for the holder. */
  holderRorId: string;
  access: string;
  individuals: number | null;
  start: string;
  end: string;
  modified: string;
  series: boolean;
}

const str = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const day = (s: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(str(s)) ? str(s).slice(0, 10) : "");

/** Organisation words orgOnly does not know (Dutch and others seen in the catalogue). */
const MORE_ORG = /(allian|bank\b|registrat|vereniging|federat|consorti|cohort|stichting|genootschap|biobank|ministerie|gemeente|rivm|\bcbs\b|ggd|zorg|gezondheid|kennis)/i;
/** A profile page of a person ("/personen/<name>", "/people/", "/staff/"): never a holder's website. */
const PROFILE = /\/(person|personen|people|staff|medewerkers?|team|profiel|profile|researchers?|employees?)\b/i;

/** The website as a homepage host ("erasmusmc.nl"), or "" for a profile page or anything else. */
export function homepage(u: string): string {
  if (!u || /\s|@/.test(u)) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    if (PROFILE.test(url.pathname)) return "";
    return url.hostname.includes(".") ? url.hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}

/**
 * The holder of a dataset: the publisher, kept only as an organisation. A name is an organisation when
 * the catalogue gives it a ROR ID, when it has an organisation word (`orgOnly` or `MORE_ORG`), or when it
 * has an acronym ("Erasmus MC", "(DCVA)") and is not written all in capitals. It is a person, never kept,
 * when the catalogue gives an ORCID, when its website is a profile page, when it has a title, and in every
 * other case (plain first and last names). Without an organisation name, the website's homepage host
 * stands in, else nothing.
 */
export function hriHolder(publishers: HriRaw["publishers"]): { name: string; site: string; ror: string } {
  for (const p of publishers ?? []) {
    const name = str(p.name);
    const ids = (Array.isArray(p.identifier) ? p.identifier : p.identifier ? [p.identifier] : []).map(str);
    const ror = ids.find((i) => /^https?:\/\/ror\.org\/0[a-z0-9]{8}$/i.test(i)) ?? "";
    const orcid = ids.some((i) => /orcid\.org/i.test(i));
    const url = str(p.url);
    const site = homepage(url);
    if (orcid || (url && PROFILE.test(url)) || /@/.test(name)) continue;
    // A name that is a web address: a ROR link names the organisation (by its ID), any other the website.
    if (/^(https?:\/\/|www\.)/i.test(name)) {
      const r = name.match(/^https?:\/\/ror\.org\/(0[a-z0-9]{8})$/i);
      if (r || ror) return { name: "", site: site || (r ? "" : homepage(name)), ror: ror || `https://ror.org/${r![1]}` };
      continue;
    }
    if (!name) continue;
    const words = name.split(/\s+/);
    const acronym = /\b[A-Z]{2,6}\b/.test(name) && !words.every((w) => w === w.toUpperCase());
    if (ror || orgOnly(name) || MORE_ORG.test(name) || acronym) return { name, site, ror };
  }
  const site =
    (publishers ?? [])
      .flatMap((p) => [str(p.url), /^(https?:\/\/|www\.)/i.test(str(p.name)) ? str(p.name) : ""])
      .map((u) => (u && !PROFILE.test(u) && !/orcid\.org/i.test(u) ? homepage(u) : ""))
      .find(Boolean) ?? "";
  return { name: "", site, ror: "" };
}

export const hriHolderKey = (name: string, site: string, ror = "") =>
  name || site || ror ? `n:${normaliseName(name || site || ror.replace(/^https?:\/\/ror\.org\//, "ror ")).replace(/ /g, "-").slice(0, 80)}` : "";

/** One search row as a dataset: only the fields above; publisher names that are people are dropped. */
export function compactHri(r: HriRaw): HriDataset | null {
  const id = str(r.id);
  const title = str(r.title);
  if (!/^[0-9a-f-]{8,64}$/i.test(id) || !title) return null;
  const h = hriHolder(r.publishers);
  const n = r.numberOfUniqueIndividuals;
  return {
    id,
    title,
    keywords: [...new Set((r.keywords ?? []).map(str).filter((k) => k && k.length <= 80 && !/@/.test(k)))],
    descWords: textWords(str(r.description)),
    holder: h.name,
    holderId: hriHolderKey(h.name, h.site, h.ror),
    holderSite: h.site,
    holderRorId: h.ror,
    access: str(r.accessRights?.label),
    individuals: typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null,
    start: day(r.temporalCoverageStart),
    end: day(r.temporalCoverageEnd),
    modified: day(r.modifiedAt),
    series: r.isSeries === true,
  };
}

// ---------- the search ----------

/**
 * Dutch spellings searched for common conditions, as word sets (all words must appear; accents and
 * plurals ignored). Shown on the page, so a search never matches by a hidden translation.
 */
const DUTCH: [RegExp, string[][]][] = [
  [/\b(lung cancer|nsclc|sclc|lung carcinoma)\b/i, [["longkanker"], ["longcarcinoom"], ["longtumor"]]],
  [/\bbreast (cancer|carcinoma)\b/i, [["borstkanker"], ["mammacarcinoom"]]],
  [/\b(colorectal|colon|rectal) (cancer|carcinoma)\b|\bcrc\b/i, [["darmkanker"], ["colorectaal", "carcinoom"], ["dikkedarmkanker"]]],
  [/\bprostate (cancer|carcinoma)\b/i, [["prostaatkanker"], ["prostaatcarcinoom"]]],
  [/\bmelanoma\b/i, [["melanoom"]]],
  [/\bovarian (cancer|carcinoma)\b/i, [["eierstokkanker"], ["ovariumcarcinoom"]]],
  [/\b(gastric|stomach) (cancer|carcinoma)\b/i, [["maagkanker"], ["maagcarcinoom"]]],
  [/\bpancreatic (cancer|carcinoma)\b/i, [["alvleesklierkanker"], ["pancreascarcinoom"]]],
  [/\btype 2 diabetes\b|\bt2dm?\b/i, [["diabetes", "type", "2"]]],
  [/\brheumatoid arthritis\b/i, [["reumatoide", "artritis"]]],
  [/\bstroke\b/i, [["beroerte"], ["cva"]]],
  [/\b(myocardial infarction|heart attack)\b/i, [["hartinfarct"]]],
  [/\bheart failure\b/i, [["hartfalen"]]],
  [/\b(alzheimer|dementia)\b/i, [["alzheimer"], ["dementie"]]],
  [/\basthma\b/i, [["astma"]]],
  [/^cancer$/i, [["kanker"]]],
];
export function dutchTerms(condition: string | string[]): string[][] {
  const names = [condition].flat();
  return withForeign(DUTCH.filter(([re]) => names.some((n) => re.test(n.trim()))).flatMap(([, t]) => t), gathered.of(names).dutch);
}

export interface HriQuery {
  condition: string;
  /** All names of the disease (`withAllNames`). */
  names?: string[];
  /** Keep datasets that mention the condition only in their description. */
  description: boolean;
  minIndividuals: number | null;
  /** Access rights as the catalogue labels them ("Public", "Restricted", "Non-Public", "Not stated"). */
  access: string[];
  holder: string;
}

export class HriQueryError extends Error {}
const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+&]*$/u;

export function parseHriQuery(q: Record<string, string | string[] | undefined>): HriQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const condition = one("condition").trim();
  if (condition.length > 120 || !TEXT_RE.test(condition)) throw new HriQueryError("Condition can use letters, digits, spaces and . , ' ( ) - / + & only (120 characters at most).");
  const minRaw = one("minpop").trim();
  if (minRaw && !/^\d{1,9}$/.test(minRaw)) throw new HriQueryError("Minimum number of individuals must be a whole number.");
  const access = [...new Set(many("access"))];
  for (const a of access) if (a.length > 40 || !TEXT_RE.test(a)) throw new HriQueryError("Unknown access right.");
  const holder = one("holder").trim();
  if (holder && !/^n:[a-z0-9.-]{1,80}$/.test(holder)) throw new HriQueryError("Unknown data holder.");
  return { condition, description: one("desc") !== "0", minIndividuals: minRaw ? Number(minRaw) : null, access, holder };
}

export type HriMatchKind = "named" | "description" | "any";

const anyDutch = (sets: string[][], text: string) => sets.some((w) => allWordsIn(w.join(" "), text));
export const accessLabel = (d: Pick<HriDataset, "access">) => d.access || "Not stated";

export function hriMatch(d: HriDataset, q: HriQuery): HriMatchKind | null {
  if (q.holder && d.holderId !== q.holder) return null;
  if (q.access.length && !q.access.includes(accessLabel(d))) return null;
  if (q.minIndividuals !== null && !(d.individuals !== null && d.individuals >= q.minIndividuals)) return null;
  if (!q.condition) return "any";
  const nl = dutchTerms(queryNames(q));
  const named = [d.title, ...d.keywords].join(" ; ");
  const own = naming(queryNames(q), named);
  if (own === "named" || anyDutch(nl, named)) return "named";
  // Only the opposite, or another type of it, is another disease.
  if (own === "other") return null;
  if (q.description && (allWordsIn(queryNames(q), d.descWords) || anyDutch(nl, d.descWords))) return "description";
  return null;
}

export interface HriRow extends HriDataset {
  match: HriMatchKind;
  holderRor: RorMatch | null;
}

const RANK: Record<HriMatchKind, number> = { named: 0, description: 1, any: 0 };

export function hriRows(datasets: HriDataset[], ror: Record<string, RorMatch | null | undefined>, q: HriQuery): HriRow[] {
  const rows: HriRow[] = [];
  for (const d of datasets) {
    const match = hriMatch(d, q);
    if (match) rows.push({ ...d, match, holderRor: d.holderId ? (ror[d.holderId] ?? null) : null });
  }
  return rows.sort((a, b) => RANK[a.match] - RANK[b.match] || (b.individuals ?? -1) - (a.individuals ?? -1) || a.title.localeCompare(b.title));
}

/** The form's access choices from the data, with counts. */
export function hriAccessChoices(datasets: HriDataset[]): { v: string; n: number }[] {
  const c = new Map<string, number>();
  for (const d of datasets) c.set(accessLabel(d), (c.get(accessLabel(d)) ?? 0) + 1);
  return [...c.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n || a.v.localeCompare(b.v));
}

/** Distinct holders with an organisation name or a ROR ID (for ROR; a website alone is never matched). */
export function hriHolders(datasets: HriDataset[]): { id: string; name: string; site: string; ror: string }[] {
  const out = new Map<string, { id: string; name: string; site: string; ror: string }>();
  for (const d of datasets) {
    if (!d.holderId || (!d.holder && !d.holderRorId)) continue;
    const ex = out.get(d.holderId);
    if (!ex) out.set(d.holderId, { id: d.holderId, name: d.holder, site: d.holderSite, ror: d.holderRorId });
    else {
      ex.ror ||= d.holderRorId;
      ex.site ||= d.holderSite;
    }
  }
  return [...out.values()];
}

/** ROR for a holder without a ROR ID: the catalogue rule with its website, in the Netherlands, then `sameKind`. */
export function acceptRorForHriHolder(h: { name: string; site: string }, items: RorCandidate[]): RorMatch | null {
  const m = acceptRorForPartner({ name: h.name, country: "Netherlands", website: h.site ? `https://${h.site}` : "" }, items);
  const o = m && items.find((c) => c.organization.id === m.id)?.organization;
  return m && o && sameKind(h.name, o.names.map((n) => n.value), m.name) ? m : null;
}

/** Datasets per ROR organisation of their holder, for registry mode's cross-reference. */
export function hriByRor(datasets: HriDataset[], ror: Record<string, RorMatch | null | undefined>): Map<string, { holderId: string; names: string[] }> {
  const out = new Map<string, { holderId: string; names: string[] }>();
  for (const d of datasets) {
    const id = d.holderId ? ror[d.holderId]?.id : undefined;
    if (!id) continue;
    const e = out.get(id) ?? { holderId: d.holderId, names: [] };
    e.names.push(d.title);
    out.set(id, e);
  }
  return out;
}

/** The holder as shown: its name, else its ROR name, else its website, else "Not named". */
export const hriHolderName = (r: Pick<HriRow, "holder" | "holderRor" | "holderSite">) => r.holder || r.holderRor?.name || r.holderSite || "";

export const hriPeriod = (d: Pick<HriDataset, "start" | "end">) => (d.start || d.end ? `${d.start.slice(0, 4) || "?"}–${d.end.slice(0, 4) || "ongoing"}` : "");

export function hriCsv(rows: HriRow[], meta: { query: string; source: string }): string {
  const lines: (string | number)[][] = [
    [`Source: ${meta.source}`],
    ["Real public catalogue metadata (declared by data holders), not patient data and not the BC Platforms partner network. People named as publishers are not shown. Internal use only."],
    [`Search: ${meta.query}`],
    [],
    ["Dataset", "Catalogue address", "Matches the condition", "Data holder", "Holder website", "Holder ROR ID", "Holder ROR name", "Individuals", "Start", "End", "Access rights", "Series", "Last modified", "Keywords"],
    ...rows.map((r) => [
      r.title,
      hriDatasetUrl(r.id),
      r.match === "named" ? "Names it (title or keywords)" : r.match === "description" ? "Mentioned in its description only" : "",
      hriHolderName(r) || "Not named (a person is listed)",
      r.holderSite,
      r.holderRor?.id ?? "",
      r.holderRor?.name ?? "",
      r.individuals ?? "",
      r.start,
      r.end,
      accessLabel(r),
      r.series ? "Yes" : "",
      r.modified,
      r.keywords.join("; "),
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
