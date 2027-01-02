/**
 * The records a real-world data search found, one row each, for a feasibility study (pure, unit-tested): the coverage of the
 * criteria is read from a record's own catalogue entry, so a study keeps records, not only the institutions that hold them.
 */
import type { SnapRecord } from "./feasibility-public-model";
import { sourceDef, type EvidenceSource } from "./rwd-overview-model";

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const fold = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const RECORD_KINDS = { data: "Data: sources, datasets, collections, registries", studies: "Earlier real-world studies", all: "Data and earlier studies" } as const;
export type RecordKind = keyof typeof RECORD_KINDS;
export interface RecordFilter {
  find: string;
  country: string;
  source: string;
  kind: RecordKind;
  /** Only records whose entry declares OMOP, or genetic or biomarker data. */
  omop: boolean;
  genomic: boolean;
  weaker: boolean;
  partners: boolean;
}
export function parseRecordFilter(sp: Params): RecordFilter {
  const kind = one(sp.kind);
  return {
    find: one(sp.find).trim().slice(0, 80),
    country: one(sp.country),
    source: one(sp.rsrc),
    kind: Object.hasOwn(RECORD_KINDS, kind) ? (kind as RecordKind) : "data",
    omop: one(sp.omop) === "1",
    genomic: one(sp.genomic) === "1",
    weaker: one(sp.weaker) === "1",
    partners: one(sp.partners) === "1",
  };
}
export const RECORD_KEYS = ["find", "country", "rsrc", "kind", "omop", "genomic", "weaker", "partners"];

const isStudy = (r: SnapRecord) => r.source === "emaStudies";
export const isOmop = (r: SnapRecord) => /omop/i.test(r.meta.dataModel ?? "");
const ofKind = (r: SnapRecord, k: RecordKind) => k === "all" || (k === "studies") === isStudy(r);

/** The rows of a filter: records that name the disease first, each source's own order kept. A record with no country is kept whatever country is asked (it says so). */
export function recordRows(all: SnapRecord[], f: RecordFilter, marked?: (r: SnapRecord) => boolean): SnapRecord[] {
  const words = fold(f.find).split(/\s+/).filter(Boolean);
  const rows = all.filter(
    (r) =>
      ofKind(r, f.kind) &&
      (f.weaker || r.strong) &&
      (!f.source || r.source === f.source) &&
      (!f.country || !r.meta.countries.length || r.meta.countries.includes(f.country)) &&
      (!f.omop || isOmop(r)) &&
      (!f.genomic || r.meta.genomic === true) &&
      (!f.partners || !marked || marked(r)) &&
      words.every((w) => fold(`${r.title} ${r.holder}`).includes(w)),
  );
  return [...rows.filter((r) => r.strong), ...rows.filter((r) => !r.strong)];
}
export interface RecordCounts {
  strong: number;
  weaker: number;
  bySource: { source: string; label: string; n: number }[];
  byCountry: { country: string; n: number }[];
}
/** What the filter offers, over the records of its kind (weaker ones only when they are shown). */
export function recordCounts(all: SnapRecord[], f: Pick<RecordFilter, "kind" | "weaker">): RecordCounts {
  const kind = all.filter((r) => ofKind(r, f.kind));
  const shown = kind.filter((r) => f.weaker || r.strong);
  const tally = (keys: string[]) => [...keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    strong: kind.filter((r) => r.strong).length,
    weaker: kind.filter((r) => !r.strong).length,
    bySource: tally(shown.map((r) => r.source)).map(([source, n]) => ({ source, label: sourceDef(source as EvidenceSource).short, n })),
    byCountry: tally(shown.flatMap((r) => r.meta.countries)).map(([country, n]) => ({ country, n })),
  };
}

const year = (d: string | null) => d?.slice(0, 4);
/** "2010 to 2023", "from 2010", "until 2023" or "not stated". */
export const periodWords = (m: Pick<SnapRecord["meta"], "periodFrom" | "periodTo">): string =>
  m.periodFrom && m.periodTo ? `${year(m.periodFrom)} to ${year(m.periodTo)}` : m.periodFrom ? `from ${year(m.periodFrom)}` : m.periodTo ? `until ${year(m.periodTo)}` : "not stated";
export const statedWords = (v: boolean | null, yes: string, no: string) => (v === null ? "not stated" : v ? yes : no);
