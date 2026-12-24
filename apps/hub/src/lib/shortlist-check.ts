import "server-only";
import { runSiteSearch } from "./site-intel";
import { entriesBySearch, parseSiteQuery, shortlistChanges, SiteQueryError, type EntryChange, type Site, type SiteSnapshot } from "./site-intel-model";

/** Re-runs a stored registry search (the registries' 12-hour caches make this quick after a page has loaded it). */
export async function registrySites(search: string): Promise<Site[]> {
  const p = new URLSearchParams(search);
  const q = parseSiteQuery(Object.fromEntries([...new Set(p.keys())].map((k) => [k, p.getAll(k)])));
  if (!q) throw new SiteQueryError("The search behind this shortlist has no condition.");
  return (await runSiteSearch(q)).result.sites;
}

type Entry = SiteSnapshot & { kind: string; search?: string | null };

/** Changes of a shortlist's registry entries, each against the search it was added from (one run per distinct search). */
export async function registryChangesFor(list: { search: string; rwdSearch: string; entries: Entry[] }): Promise<EntryChange[]> {
  const out: EntryChange[] = [];
  for (const [search, group] of entriesBySearch(list.entries, list, "registry")) out.push(...shortlistChanges(group, await registrySites(search)));
  return out;
}
