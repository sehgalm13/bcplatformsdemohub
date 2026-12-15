import "server-only";
import { runOverview } from "./rwd-overview";
import { parseOverviewQuery } from "./rwd-overview-model";
import { recordIndex, rwdShortlistChanges } from "./rwd-shortlist-model";

/** Re-runs a stored "All sources" overview search (the sources' copies are in memory, so this is quick). */
export async function rwdResultFor(rwdSearch: string) {
  const p = new URLSearchParams(rwdSearch);
  const q = parseOverviewQuery(Object.fromEntries([...new Set(p.keys())].map((k) => [k, p.getAll(k)])));
  const o = await runOverview(q);
  return { q, o, records: recordIndex(o.records) };
}

/** Changes of a shortlist's real-world data entries (none when it has no overview search or such entries). */
export async function rwdChangesFor(list: { rwdSearch: string; entries: { kind: string; siteKey: string; name: string; studyKeys: string[]; evidence: unknown }[] }) {
  const entries = list.entries.filter((e) => e.kind === "rwd");
  if (!list.rwdSearch || !entries.length) return [];
  const { q, o, records } = await rwdResultFor(list.rwdSearch);
  return rwdShortlistChanges(entries, o.institutions, q, records);
}
