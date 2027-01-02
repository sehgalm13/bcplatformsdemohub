import "server-only";
import { learnNames } from "./learned-names";
import { incompleteReads, runSiteSearch } from "./site-intel";
import { entriesBySearch, parseSiteQuery, shortlistChanges, SiteQueryError, type EntryChange, type Site, type SiteSnapshot } from "./site-intel-model";

/** Re-runs a stored registry search (the registries' 12-hour caches make this quick after a page has loaded it). */
export async function registrySites(search: string): Promise<{ sites: Site[]; incomplete: string[] }> {
  const p = new URLSearchParams(search);
  const q = parseSiteQuery(Object.fromEntries([...new Set(p.keys())].map((k) => [k, p.getAll(k)])));
  if (!q) throw new SiteQueryError("The search behind this shortlist has no condition.");
  await learnNames(q.condition);
  const r = await runSiteSearch(q);
  return { sites: r.result.sites, incomplete: incompleteReads(r.fetched) };
}

type Entry = SiteSnapshot & { kind: string; search?: string | null };

/** Changes of a shortlist's registry entries, each against the search it was added from (one run per distinct search). */
export async function registryChangesFor(list: { search: string; rwdSearch: string; entries: Entry[] }): Promise<{ changes: EntryChange[]; incomplete: string[] }> {
  const changes: EntryChange[] = [];
  const incomplete = new Set<string>();
  for (const [search, group] of entriesBySearch(list.entries, list, "registry")) {
    const r = await registrySites(search);
    changes.push(...shortlistChanges(group, r.sites, !r.incomplete.length));
    for (const m of r.incomplete) incomplete.add(m);
  }
  return { changes, incomplete: [...incomplete] };
}
