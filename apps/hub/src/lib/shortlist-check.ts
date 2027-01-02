import "server-only";
import { learnNames } from "./learned-names";
import { incompleteReads, runSiteSearch, unreadRegistries } from "./site-intel";
import { entriesBySearch, parseSiteQuery, registryOfKey, shortlistChanges, SiteQueryError, type EntryChange, type Registry, type Site, type SiteSnapshot } from "./site-intel-model";

/** Re-runs a stored registry search (the registries' 12-hour caches make this quick after a page has loaded it). */
export async function registrySites(search: string): Promise<{ sites: Site[]; incomplete: string[]; unread: Registry[] }> {
  const p = new URLSearchParams(search);
  const q = parseSiteQuery(Object.fromEntries([...new Set(p.keys())].map((k) => [k, p.getAll(k)])));
  if (!q) throw new SiteQueryError("The search behind this shortlist has no condition.");
  await learnNames(q.condition);
  const r = await runSiteSearch(q);
  return { sites: r.result.sites, incomplete: incompleteReads(r.fetched), unread: unreadRegistries(r.fetched) };
}

/**
 * Why a check says less than all: a registry that was not read, as far as one of these entries has a study known from it alone.
 * One registry that is down for weeks (ISRCTN, December 2026) must not keep every shortlist from being checked and recorded.
 */
export const leavesOpen = (group: { studyKeys: string[] }[], r: { incomplete: string[]; unread: Registry[] }): string[] => (group.some((e) => e.studyKeys.some((k) => r.unread.includes(registryOfKey(k)))) ? r.incomplete : []);

type Entry = SiteSnapshot & { kind: string; search?: string | null };

/** Changes of a shortlist's registry entries, each against the search it was added from (one run per distinct search). */
export async function registryChangesFor(list: { search: string; rwdSearch: string; entries: Entry[] }): Promise<{ changes: EntryChange[]; incomplete: string[] }> {
  const changes: EntryChange[] = [];
  const incomplete = new Set<string>();
  for (const [search, group] of entriesBySearch(list.entries, list, "registry")) {
    const r = await registrySites(search);
    changes.push(...shortlistChanges(group, r.sites, r.unread));
    for (const m of leavesOpen(group, r)) incomplete.add(m);
  }
  return { changes, incomplete: [...incomplete] };
}
