import "server-only";
import { runOverview } from "./rwd-overview";
import { parseOverviewQuery } from "./rwd-overview-model";
import { recordIndex, rwdShortlistChanges, type RwdChange } from "./rwd-shortlist-model";
import { entriesBySearch } from "./site-intel-model";

/** Re-runs a stored "All sources" overview search (the sources' copies are in memory, so this is quick). */
export async function rwdResultFor(rwdSearch: string) {
  const p = new URLSearchParams(rwdSearch);
  const q = parseOverviewQuery(Object.fromEntries([...new Set(p.keys())].map((k) => [k, p.getAll(k)])));
  const o = await runOverview(q);
  return { q, o, records: recordIndex(o.records) };
}

/** Changes of a shortlist's real-world data entries, each against the overview search it was added from. */
export async function rwdChangesFor(list: {
  search: string;
  rwdSearch: string;
  entries: { kind: string; search?: string | null; siteKey: string; name: string; studyKeys: string[]; evidence: unknown }[];
}) {
  const out: RwdChange[] = [];
  for (const [search, entries] of entriesBySearch(list.entries, list, "rwd")) {
    const { q, o, records } = await rwdResultFor(search);
    out.push(...rwdShortlistChanges(entries, o.institutions, q, records));
  }
  return out;
}
