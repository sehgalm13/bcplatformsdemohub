import "server-only";
import { db } from "./db";

/**
 * Which shortlists the rows of a search are on, by their shortlist key. The shortlists' own entries are read and compared here: a
 * large search has more rows (18,000) than a database question should name, a team's shortlists have a few hundred entries.
 */
export async function shortlistsOf(kind: "registry" | "rwd", keys: Iterable<string>): Promise<Map<string, { id: string; name: string }[]>> {
  const wanted = new Set(keys);
  const out = new Map<string, { id: string; name: string }[]>();
  if (!wanted.size) return out;
  for (const e of await db.siteShortlistEntry.findMany({ where: { kind }, select: { siteKey: true, shortlist: { select: { id: true, name: true } } }, orderBy: { addedAt: "asc" } })) if (wanted.has(e.siteKey)) out.set(e.siteKey, [...(out.get(e.siteKey) ?? []), e.shortlist]);
  return out;
}
