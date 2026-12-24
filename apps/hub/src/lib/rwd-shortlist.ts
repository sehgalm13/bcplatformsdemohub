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
  const unread = o.cards.filter((c) => c.status === "error" || c.status === "loading");
  return { q, o, records: recordIndex(o.records), unread: new Set<string>(unread.map((c) => c.def.id)), incomplete: unread.map((c) => `${c.def.label}: ${c.note}`) };
}

/** Changes of a shortlist's real-world data entries, each against the overview search it was added from. */
export async function rwdChangesFor(list: {
  search: string;
  rwdSearch: string;
  entries: { kind: string; search?: string | null; siteKey: string; name: string; studyKeys: string[]; evidence: unknown }[];
}) {
  const changes: RwdChange[] = [];
  const incomplete = new Set<string>();
  for (const [search, entries] of entriesBySearch(list.entries, list, "rwd")) {
    const r = await rwdResultFor(search);
    changes.push(...rwdShortlistChanges(entries, r.o.institutions, r.q, r.records, r.unread));
    for (const m of r.incomplete) incomplete.add(m);
  }
  return { changes, incomplete: [...incomplete] };
}
