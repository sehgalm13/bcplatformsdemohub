/**
 * Site Intelligence shortlists, real-world data entries: institutions from the "All sources" overview
 * kept on a shortlist with a snapshot of their records per source, so "Check for changes" can say which
 * records are new or no longer listed. Pure functions, unit-tested. The entry's `siteKey` is "rwd:" and
 * the overview's institution key, so the same institution can also be on the list from the registries.
 */
import { csvCell, searchesLine, SHORTLIST_STATUS, type ShortlistStatus } from "./site-intel-model";
import { sourceDef, type EvidenceSource, type OverviewInstitution, type OverviewQuery, type OverviewRecord } from "./rwd-overview-model";

/** What an entry recorded about each source: counted records, with their titles (for "no longer listed"). */
export interface RwdEvidence {
  sources: { source: EvidenceSource; n: number }[];
  /** Record key ("<source>:<id>") to title, for the records counted. */
  titles: Record<string, string>;
  ern?: string[];
  ehden?: boolean;
}

export interface RwdSnapshot {
  kind: "rwd";
  siteKey: string;
  name: string;
  city: string;
  country: string;
  rorId: string | null;
  /** Keys of the records counted ("<source>:<id>"). */
  studyKeys: string[];
  /** Number of records counted. */
  studies: number;
  recruiting: number;
  papers: null;
  evidence: RwdEvidence;
}

export const rwdSiteKey = (institutionKey: string) => `rwd:${institutionKey}`;
const recordKey = (source: EvidenceSource, id: string) => `${source}:${id}`;

/** The records counted for an institution: strong ones, and weaker ones too when the search counts them. */
function counted(i: OverviewInstitution, q: Pick<OverviewQuery, "weak">): { source: EvidenceSource; ids: string[] }[] {
  return i.sources.map((s) => ({ source: s.source, ids: q.weak ? [...s.ids.strong, ...s.ids.weak] : s.ids.strong })).filter((s) => s.ids.length > 0);
}

export function rwdSnapshot(i: OverviewInstitution, q: Pick<OverviewQuery, "weak">, records: Map<string, OverviewRecord>): RwdSnapshot {
  const per = counted(i, q);
  const keys = per.flatMap((s) => s.ids.map((id) => recordKey(s.source, id))).sort();
  return {
    kind: "rwd",
    siteKey: rwdSiteKey(i.key),
    name: i.name,
    city: i.ror?.city ?? "",
    country: i.countries[0] ?? "",
    rorId: i.ror?.id ?? null,
    studyKeys: keys,
    studies: keys.length,
    recruiting: 0,
    papers: null,
    evidence: {
      sources: per.map((s) => ({ source: s.source, n: s.ids.length })),
      titles: Object.fromEntries(keys.map((k) => [k, records.get(k)?.title ?? ""])),
      ...(i.ern ? { ern: i.ern.members.map((m) => m.network) } : {}),
      ...(i.ehden?.length ? { ehden: true } : {}),
    },
  };
}

/** Records indexed by "<source>:<id>". */
export const recordIndex = (records: OverviewRecord[]) => new Map(records.map((r) => [recordKey(r.source, r.id), r]));

export interface RwdChange {
  siteKey: string;
  name: string;
  /** Still in the overview's result. */
  found: boolean;
  added: { key: string; source: string; title: string; url: string }[];
  removed: { key: string; source: string; title: string }[];
}

/**
 * Per real-world data entry: records new since the snapshot, and records no longer listed. Only entries with a change.
 * Records of a source that could not be read (`unread`) are never reported as no longer listed.
 */
export function rwdShortlistChanges(
  entries: { siteKey: string; name: string; studyKeys: string[]; evidence: unknown }[],
  institutions: OverviewInstitution[],
  q: Pick<OverviewQuery, "weak">,
  records: Map<string, OverviewRecord>,
  unread: ReadonlySet<string> = new Set(),
): RwdChange[] {
  const isUnread = (k: string) => unread.has(k.split(":")[0]);
  const byKey = new Map(institutions.map((i) => [rwdSiteKey(i.key), i]));
  const out: RwdChange[] = [];
  for (const e of entries) {
    const i = byKey.get(e.siteKey);
    const titles = ((e.evidence as RwdEvidence | null)?.titles ?? {}) as Record<string, string>;
    const short = (k: string) => sourceDef(k.split(":")[0] as EvidenceSource)?.short ?? k.split(":")[0];
    if (!i) {
      if (!e.studyKeys.some(isUnread)) out.push({ siteKey: e.siteKey, name: e.name, found: false, added: [], removed: [] });
      continue;
    }
    const now = new Set(counted(i, q).flatMap((s) => s.ids.map((id) => recordKey(s.source, id))));
    const before = new Set(e.studyKeys);
    const added = [...now].filter((k) => !before.has(k)).sort().map((k) => ({ key: k, source: short(k), title: records.get(k)?.title ?? k, url: records.get(k)?.url ?? "" }));
    const removed = [...before].filter((k) => !now.has(k) && !isUnread(k)).sort().map((k) => ({ key: k, source: short(k), title: titles[k] || k }));
    if (added.length || removed.length) out.push({ siteKey: e.siteKey, name: e.name, found: true, added, removed });
  }
  return out;
}

/** "EMA studies 2 · BBMRI-ERIC 3" from an entry's evidence. */
export function evidenceLine(evidence: unknown): string {
  const ev = evidence as RwdEvidence | null;
  return (ev?.sources ?? []).map((s) => `${sourceDef(s.source)?.short ?? s.source} ${s.n}`).join(" · ");
}

export function rwdShortlistCsv(entries: (RwdSnapshot & { status: string; notes: string; addedBy: string; addedAt: string })[], rwdSearch: string): string {
  const lines: (string | number)[][] = [
    ["# Real-world data institutions (from the All sources overview). Counts are records as recorded when added or last checked."],
    [`# ${searchesLine(rwdSearch)}`],
    ["Institution", "City", "Country", "ROR ID", "Status", "Notes", "Records", "Records by source", "ERN networks", "EHDEN data partner", "Added by", "Added on"],
    ...entries.map((e) => [
      e.name,
      e.city,
      e.country,
      e.rorId ?? "",
      SHORTLIST_STATUS[e.status as ShortlistStatus] ?? e.status,
      e.notes,
      e.studies,
      evidenceLine(e.evidence),
      (e.evidence?.ern ?? []).join("; "),
      e.evidence?.ehden ? "yes" : "",
      e.addedBy,
      e.addedAt.slice(0, 10),
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
