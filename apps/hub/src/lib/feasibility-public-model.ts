/**
 * Version 1 of the feasibility workflow, public data only (pure, unit-tested): the dated snapshot of
 * one public search, what changed between two runs, the landscape by country and the limits. Declared
 * sizes are shown per source and never added up (sources overlap); nothing here is "eligible patients".
 */
import type { HospitalRank } from "./hospital-questions-model";
import { FACET_LABEL, coverageCell, itemFacet, type Cell, type Facet, type StudyItem } from "./feasibility-model";
import type { PublicMeta } from "./rwd-overview-model";

export interface SnapRecord {
  /** "<source>:<id>" */
  key: string;
  source: string;
  sourceLabel: string;
  id: string;
  title: string;
  holder: string;
  url: string;
  size: string;
  strong: boolean;
  matchLabel: string;
  meta: PublicMeta;
}

export interface SnapInstitution {
  key: string;
  name: string;
  city: string;
  country: string;
  ror: string | null;
  studies: number;
  observational: number;
  /** Not on runs before January 2027. */
  interventional?: number;
  recruiting: number;
  recent: number;
  latestStart: string;
  papers: number | null;
  registries: string[];
  /** Lead sponsors: internal only (they may be other prospects); never in the customer report. */
  sponsors: string[];
  /**
   * The studies behind the counts (latest first, at most `SNAP_STUDIES_PER_SITE`): keys into
   * `registries.studyIndex`, and whether the study recruits at this institution. Runs before December 2026 have none.
   */
  studyRefs?: { key: string; here: boolean }[];
  /** The institution's real-world papers in OpenAlex (the count's search). */
  papersUrl?: string;
}

/** An institution's ROR page. ROR ids are stored as full addresses ("https://ror.org/0abc12345"); a bare id also works. */
export const rorUrl = (id: string) => (/^https?:\/\//.test(id) ? id : `https://ror.org/${id}`);

/**
 * Repairs a link saved before December 2026, when institution links were written as
 * "https://ror.org/https://ror.org/<id>" (a page that does not exist). Other links are returned unchanged.
 */
export const fixLink = (url: string) => url.replace(/^(https:\/\/ror\.org\/)+(?=https:\/\/ror\.org\/)/, "");

/** One registry study as the snapshot keeps it, for the links behind the institution counts. */
export interface SnapStudy {
  /** The title as shown (a DRKS title that may not be shown says so). */
  title: string;
  observational: boolean;
  /** "observational", "observational, registry", "interventional, PHASE3"… */
  type: string;
  start: string;
  sponsor: string;
  links: { label: string; href?: string; note?: string }[];
}

/** How many weaker data-source matches of a kept search are listed. */
export const WEAK_LISTED = 200;

/** Studies listed per institution in a snapshot (the counts stay complete). */
export const SNAP_STUDIES_PER_SITE = 60;

export type StudyFilter = "all" | "observational" | "recruiting" | "recent";

/** The studies behind one of an institution's counts, as far as the snapshot lists them. */
export function studiesFor(i: SnapInstitution, index: Record<string, SnapStudy>, filter: StudyFilter, recentFrom: number): { key: string; study: SnapStudy }[] {
  return (i.studyRefs ?? [])
    .filter((r) => index[r.key])
    .map((r) => ({ key: r.key, here: r.here, study: index[r.key] }))
    .filter((r) =>
      filter === "observational" ? r.study.observational : filter === "recruiting" ? r.here : filter === "recent" ? !!r.study.start && Number(r.study.start.slice(0, 4)) >= recentFrom : true,
    )
    .map(({ key, study }) => ({ key, study }));
}

export interface SnapRwdInstitution {
  key: string;
  name: string;
  countries: string[];
  sources: string[];
  sourceCount: number;
  strong: number;
  ern: string;
  ehden: boolean;
}

export interface SnapCard {
  source: string;
  label: string;
  status: string;
  note: string;
  strong: number;
  weak: number;
  total: number;
  asOf: string;
}

/** One institution of a run, in short: every one of them is kept, so runs can be compared and counted. [key, name, country, studies, recruiting here] */
export type InstRef = [key: string, name: string, country: string, studies: number, recruiting: number];

export interface PublicSnapshot {
  ranAt: string;
  params: {
    condition: string;
    countries: string[];
    since: number | null;
    sinceFrom: string;
    /** Since January 2027: the search as its address has it (Site Intelligence's own parameters), and when the registries were read. */
    search?: string;
    readAt?: string;
    /** What narrowed the registered studies, in words ("Study type: observational"). */
    narrowed?: string[];
  };
  registries: {
    studies: number;
    institutions: SnapInstitution[];
    shown: number;
    notes: string[];
    /** Registries that failed or were not fully read (not on runs saved before 24 December 2026). */
    incomplete?: string[];
    sourceLines: string[];
    error?: string;
    /** Every institution found, in short (runs before January 2027 have only the first `SNAP_INSTITUTIONS`, in `institutions`). */
    all?: InstRef[];
    /** The studies the institutions' `studyRefs` point to. */
    studyIndex?: Record<string, SnapStudy>;
    /** "Recent starts" counts starts from this year on. */
    recentFrom?: number;
  };
  rwd: { cards: SnapCard[]; records: SnapRecord[]; institutions: SnapRwdInstitution[]; summary: { headline: string; points: string[] }; sourceLines: string[]; error?: string };
  /** Claims and administrative databases by country (a reference list: not described by condition). */
  claims: { title: string; country: string; holder: string; url: string }[];
}

/** Institutions kept with their studies in a snapshot; all of them are in `registries.all`. */
export const SNAP_INSTITUTIONS = 150;

/** Every institution of a run. `cut`: an older run that kept only the first ones, so counts are "at least" and nothing can be called gone. */
export function institutionsOf(s: PublicSnapshot): { list: InstRef[]; cut: boolean } {
  const r = s.registries;
  if (r.all) return { list: r.all, cut: false };
  return { list: r.institutions.map((i) => [i.key, i.name, i.country, i.studies, i.recruiting]), cut: r.institutions.length >= SNAP_INSTITUTIONS };
}

// ---------- what changed between two runs ----------

export interface RunChanges {
  newRecords: SnapRecord[];
  goneRecords: SnapRecord[];
  newInstitutions: { key: string; name: string; country: string }[];
  goneInstitutions: { key: string; name: string; country: string }[];
  /** Institutions whose study count or recruiting count changed. */
  changedInstitutions: { name: string; studies: [number, number]; recruiting: [number, number] }[];
  /** What could not be read in full in one of the two runs, so it is not compared. */
  notCompared: string[];
}

export function runChanges(prev: PublicSnapshot, cur: PublicSnapshot): RunChanges {
  const pr = new Map(prev.rwd.records.map((r) => [r.key, r]));
  const cr = new Map(cur.rwd.records.map((r) => [r.key, r]));
  const [was, is] = [institutionsOf(prev), institutionsOf(cur)];
  const pi = new Map(was.list.map((r) => [r[0], r]));
  const ci = new Map(is.list.map((r) => [r[0], r]));
  // A source that failed in one run would make its records look new or gone.
  const unread = new Map([...prev.rwd.cards, ...cur.rwd.cards].filter((c) => c.status === "error" || c.status === "loading").map((c) => [c.source, c.label]));
  const partial = [prev, cur].some((s) => s.registries.error || s.registries.incomplete?.length) || was.cut || is.cut;
  const records = {
    newRecords: [...cr.values()].filter((r) => r.strong && !pr.has(r.key) && !unread.has(r.source)),
    goneRecords: [...pr.values()].filter((r) => r.strong && !cr.has(r.key) && !unread.has(r.source)),
    notCompared: [...(partial ? ["trial institutions"] : []), ...unread.values()],
  };
  if (partial) return { ...records, newInstitutions: [], goneInstitutions: [], changedInstitutions: [] };
  return {
    ...records,
    newInstitutions: is.list.filter((r) => !pi.has(r[0])).map(([key, name, country]) => ({ key, name, country })),
    goneInstitutions: was.list.filter((r) => !ci.has(r[0])).map(([key, name, country]) => ({ key, name, country })),
    changedInstitutions: is.list.flatMap(([key, name, , studies, recruiting]) => {
      const old = pi.get(key);
      return old && (old[3] !== studies || old[4] !== recruiting) ? [{ name, studies: [old[3], studies] as [number, number], recruiting: [old[4], recruiting] as [number, number] }] : [];
    }),
  };
}
export const changeCount = (c: RunChanges) => c.newRecords.length + c.goneRecords.length + c.newInstitutions.length + c.goneInstitutions.length + c.changedInstitutions.length;

// ---------- the landscape by country ----------

export interface CountryLandscape {
  country: string;
  /** Records naming the condition, by source label (studies apart). */
  sources: { label: string; n: number }[];
  dataSources: number;
  omop: number;
  genomic: number;
  /** Declared sizes of the records naming the condition, largest first (never summed). */
  sizes: { title: string; size: string }[];
  studies: number;
  institutions: number;
  recruitingInstitutions: number;
  /** An older run that kept only the first institutions: the two numbers are the least there are. */
  atLeast?: true;
  claims: number;
}

const isStudy = (r: SnapRecord) => r.source === "emaStudies";

/**
 * Per chosen country (or per country found, when none is chosen): records that name the condition and
 * cover the country, how many declare OMOP or genetic/biomarker data, prior real-world studies, trial
 * institutions and claims databases. Records with no stated country count under "Country not stated".
 */
export function landscape(s: PublicSnapshot): CountryLandscape[] {
  const strong = s.rwd.records.filter((r) => r.strong);
  const { list, cut } = institutionsOf(s);
  const countries = s.params.countries.length
    ? s.params.countries
    : [...new Set([...strong.flatMap((r) => r.meta.countries), ...list.map((i) => i[2])])].sort();
  const rows = countries.map((country) => {
    const here = strong.filter((r) => r.meta.countries.includes(country));
    const data = here.filter((r) => !isStudy(r));
    const bySource = new Map<string, number>();
    for (const r of data) bySource.set(r.sourceLabel, (bySource.get(r.sourceLabel) ?? 0) + 1);
    const inst = list.filter((i) => i[2] === country);
    return {
      country,
      sources: [...bySource].map(([label, n]) => ({ label, n })),
      dataSources: data.length,
      omop: data.filter((r) => /omop/i.test(r.meta.dataModel ?? "")).length,
      genomic: data.filter((r) => r.meta.genomic === true).length,
      sizes: data.filter((r) => r.size).slice(0, 5).map((r) => ({ title: r.title, size: r.size })),
      studies: here.filter(isStudy).length,
      institutions: inst.length,
      recruitingInstitutions: inst.filter((i) => i[4] > 0).length,
      ...(cut ? { atLeast: true as const } : {}),
      claims: s.claims.filter((c) => c.country === country).length,
    };
  });
  const unstated = strong.filter((r) => !r.meta.countries.length && !isStudy(r)).length;
  if (unstated)
    rows.push({ country: "Country not stated", sources: [], dataSources: unstated, omop: 0, genomic: 0, sizes: [], studies: 0, institutions: 0, recruitingInstitutions: 0, claims: 0 });
  return rows;
}

// ---------- limits ----------

/** The limits of a public-data feasibility, in plain words (the consultant adds their own). */
export function publicLimits(s: PublicSnapshot, notCheckable: string[]): string[] {
  const out = [
    "Public catalogues describe data sources as their holders declare them; nothing here counts patients who meet the protocol's criteria, and declared sizes are never added up (sources overlap).",
    "Being listed says nothing about access, costs, timelines or a holder's willingness to take part.",
  ];
  if (notCheckable.length) out.push(`Public metadata cannot check: ${notCheckable.join("; ")}. Only partner counts (Version 2) can.`);
  const empty = landscape(s).filter((c) => c.country !== "Country not stated" && c.dataSources === 0).map((c) => c.country);
  if (empty.length) out.push(`No data source naming the condition was found for ${empty.join(", ")}.`);
  const down = s.rwd.cards.filter((c) => c.status !== "ok" && c.status !== "out-of-scope").map((c) => `${c.label} (${c.note || c.status})`);
  if (down.length) out.push(`Not searched or not available at the time of the search: ${down.join("; ")}.`);
  if (s.registries.error) out.push(`Trial registries: ${s.registries.error}`);
  if (s.params.narrowed?.length) out.push(`The registered studies behind the trial institutions are only those ${s.params.narrowed.join(", ")}.`);
  if (institutionsOf(s).cut) out.push(`Only the first ${SNAP_INSTITUTIONS} trial institutions of that search were kept, so the numbers by country are the least there are.`);
  if (s.registries.incomplete?.length) out.push("Not every trial registry could be read in full at the time of the search, so the numbers of studies and trial institutions may be too low.");
  out.push("Many databases are not registered in any public catalogue.");
  return out;
}

/** A candidate's record, as kept (the coverage matrix reads `meta`). */
export interface CandidateData {
  kind: "source" | "institution";
  title: string;
  holder: string;
  url: string;
  size: string;
  sourceLabel: string;
  matchLabel: string;
  meta: PublicMeta | null;
  /** Institutions: trial and RWD experience in words. */
  evidence: string[];
  sourceLine: string;
  /** An institution's rank for the study on the day it was kept (never in the customer report). */
  rank?: HospitalRank;
}

/** The words that identify each source's line among the search's source lines. */
const LINE_MARK: Record<string, RegExp> = {
  ema: /Catalogue of real-world data sources/,
  emaStudies: /Catalogue of real-world data studies/,
  hdruk: /HDR UK/,
  hdhfr: /Health Data Hub/,
  hri: /Health-RI/,
  bbmri: /BBMRI-ERIC Directory/,
  erdri: /ERDRI/,
  "CT.gov": /^ClinicalTrials\.gov/,
  CTIS: /\(CTIS\)/,
  ISRCTN: /^ISRCTN/,
  DRKS: /^DRKS/,
};
export const lineFor = (source: string, lines: string[]) => lines.filter((l) => LINE_MARK[source]?.test(l)).join(" ") || lines.join(" ");

export function candidateFromRecord(r: SnapRecord, sourceLines: string[]): CandidateData {
  return { kind: "source", title: r.title, holder: r.holder, url: r.url, size: r.size, sourceLabel: r.sourceLabel, matchLabel: r.matchLabel, meta: r.meta, evidence: [], sourceLine: lineFor(r.source, sourceLines) };
}

export function candidateFromInstitution(i: SnapInstitution, sourceLines: string[]): CandidateData {
  const ev = [
    `${i.studies} stud${i.studies === 1 ? "y" : "ies"} in the condition (${i.observational} observational${i.interventional !== undefined ? `, ${i.interventional} interventional` : ""})`,
    i.recruiting ? `${i.recruiting} recruiting now` : "",
    i.recent ? `${i.recent} started in the last five years` : "",
    i.papers !== null ? `${i.papers} real-world paper${i.papers === 1 ? "" : "s"} (OpenAlex)` : "",
  ].filter(Boolean);
  return { kind: "institution", title: i.name, holder: [i.city, i.country].filter(Boolean).join(", "), url: i.ror ? rorUrl(i.ror) : "", size: "", sourceLabel: i.registries.join(", "), matchLabel: "Trial experience", meta: null, evidence: ev, sourceLine: i.registries.map((r) => lineFor(r, sourceLines)).filter((x, n, a) => a.indexOf(x) === n).join(" ") };
}

// ---------- the coverage matrix ----------


export interface MatrixColumn {
  key: string;
  label: string;
  facet: Facet;
  item?: Pick<StudyItem, "values">;
}

/**
 * Criteria x candidate data sources: one column per item public metadata can check, plus the study's
 * countries, data model and declared size; the items it cannot check are listed apart. Every cell says
 * what the source's metadata states (declared, declared as not, not stated, not checkable).
 */
export function coverageMatrix(
  items: StudyItem[],
  candidates: { id: string; title: string; data: CandidateData }[],
  countries: string[],
  biomarkerWords: string[],
): { columns: MatrixColumn[]; rows: { id: string; title: string; cells: Cell[] }[]; notCheckable: string[] } {
  const columns: MatrixColumn[] = [{ key: "country", label: FACET_LABEL.country, facet: "country" }];
  const notCheckable: string[] = [];
  for (const it of items) {
    if (it.kind === "covariate") continue;
    const facet = itemFacet(it, biomarkerWords);
    if (facet) columns.push({ key: it.id, label: it.wording, facet, item: it });
    else notCheckable.push(it.wording);
  }
  columns.push({ key: "dataModel", label: FACET_LABEL.dataModel, facet: "dataModel" }, { key: "size", label: FACET_LABEL.size, facet: "size" });
  const rows = candidates
    .filter((c) => c.data.kind === "source" && c.data.meta)
    .map((c) => ({ id: c.id, title: c.title, cells: columns.map((col) => coverageCell(col.facet, c.data.meta!, { countries, item: col.item })) }));
  return { columns, rows, notCheckable };
}

// ---------- fit for purpose ----------

export const FIT_RATINGS = ["yes", "partly", "no", "unknown"] as const;
export type FitRating = (typeof FIT_RATINGS)[number];
export const FIT_ITEMS = [
  { id: "condition", group: "Relevance", label: "Holds the condition" },
  { id: "countries", group: "Relevance", label: "Covers the study's countries" },
  { id: "variables", group: "Relevance", label: "Key variables and criteria declared" },
  { id: "size", group: "Relevance", label: "Large enough for the question" },
  { id: "dataModel", group: "Reliability", label: "Common data model (e.g. OMOP)" },
  { id: "currency", group: "Reliability", label: "Data period and updates fit the study" },
  { id: "provenance", group: "Reliability", label: "Holder and provenance named" },
] as const;
export type FitItemId = (typeof FIT_ITEMS)[number]["id"];
/** The question each fit item asks, in plain words (shown next to the rating). */
export const FIT_HELP: Record<FitItemId, string> = {
  condition: "Does it hold patients with the study's condition?",
  countries: "Does it cover the countries the study needs?",
  variables: "Does it declare the data the criteria need (biomarkers, linkage, data model)?",
  size: "Is it large enough? A declared size is the whole source, not the eligible patients.",
  dataModel: "Is its data in a common data model such as OMOP, so a standard query can run?",
  currency: "Does its data cover the study period, and is it still updated?",
  provenance: "Are the holder and the origin of the data named?",
};
export const NO_META_HINT = "An institution, not a described data source: rate from what the team knows.";

/** A hint per fit item from the source's metadata: a suggested rating and why. Unknown when the metadata is silent. */
/** Data period and updates: from the study period's coverage cell when the criteria have a period. */
function currencyHint(m: PublicMeta, period: Cell | undefined): { rating: FitRating; why: string } {
  if (!m.periodFrom && !m.periodTo) return { rating: "unknown", why: "Period not stated." };
  const span = `${m.periodFrom?.slice(0, 4) ?? "?"}–${m.periodTo?.slice(0, 4) ?? "ongoing"}`;
  if (!period) return { rating: "unknown", why: `Data period ${span}; the criteria have no study period to compare.` };
  if (period.state === "declared-no") return { rating: "no", why: `Data period ${span}: outside the study period.` };
  if (/part of the period/.test(period.text)) return { rating: "partly", why: `Data period ${span}: covers part of the study period.` };
  return { rating: "yes", why: `Data period ${span} covers the study period; check that it is still updated.` };
}

export function fitHints(data: CandidateData, matrix: { columns: MatrixColumn[] }, countries: string[]): Record<FitItemId, { rating: FitRating; why: string }> {
  const m = data.meta;
  const unknown = (why: string) => ({ rating: "unknown" as const, why });
  if (!m) {
    const all = Object.fromEntries(FIT_ITEMS.map((f) => [f.id, unknown(NO_META_HINT)]));
    return all as Record<FitItemId, { rating: FitRating; why: string }>;
  }
  const cells = matrix.columns.map((c) => ({ col: c, cell: coverageCell(c.facet, m, { countries, item: c.item }) }));
  const itemCells = cells.filter((c) => c.col.item);
  const declared = itemCells.filter((c) => c.cell.state === "declared").length;
  const no = itemCells.filter((c) => c.cell.state === "declared-no").length;
  const country = coverageCell("country", m, { countries });
  return {
    condition: m.conditionMatch === "strong" ? { rating: "yes", why: `Names the condition (${data.matchLabel}).` } : { rating: "partly", why: `Weaker match only (${data.matchLabel}).` },
    countries: country.state === "declared" ? { rating: "yes", why: country.text } : country.state === "declared-no" ? { rating: "no", why: country.text } : unknown("Countries not stated."),
    variables: !itemCells.length
      ? unknown("No criterion that catalogue metadata can check.")
      : no
        ? { rating: "partly", why: `${no} of ${itemCells.length} checkable criteria declared as not met.` }
        : declared === itemCells.length
          ? { rating: "yes", why: `All ${itemCells.length} checkable criteria declared.` }
          : { rating: declared ? "partly" : "unknown", why: `${declared} of ${itemCells.length} checkable criteria declared; the rest not stated.` },
    size: m.size ? unknown(`Declared: ${m.size} (the whole source, not the eligible patients).`) : unknown("Size not stated."),
    dataModel: m.dataModel ? { rating: /omop/i.test(m.dataModel) ? "yes" : "partly", why: m.dataModel } : unknown("Data model not stated."),
    currency: currencyHint(m, cells.find((c) => c.col.facet === "period")?.cell),
    provenance: data.holder ? { rating: "yes", why: `Holder: ${data.holder}.` } : unknown("No holder named."),
  };
}
