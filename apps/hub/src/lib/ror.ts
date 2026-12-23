import "server-only";
import { readFile } from "node:fs/promises";
import { acceptRorMatch, matchByRorNames, mergeByRor, normaliseName, rorOrganisation, type RorCandidate, type RorMatch, type SiteResult } from "./site-intel-model";

/**
 * Matches Site Intelligence institutions to ROR (Research Organization Registry, ror.org; data CC0)
 * with its affiliation matching, then combines rows that are the same organisation. Only the
 * institutions with the most studies are matched; answers (including "no match") are cached for a
 * week. ROR allows 2,000 requests in 5 minutes per IP address; this stops well below that. With
 * CTGOV_FIXTURE set, answers come from the fixture's `ror` part and nothing leaves the server.
 */

const API = "https://api.ror.org/v2/organizations";
/** Institutions matched per search (by number of studies). */
export const ROR_TOP = 120;
const CONCURRENCY = 8;
const TIMEOUT_MS = 15_000;
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WINDOW_MS = 5 * 60 * 1000;
const MAX_IN_WINDOW = 1500;

export interface RorInfo {
  /** Institutions looked up (the top ones by studies). */
  checked: number;
  matched: number;
  /** Rows combined into others because they are the same ROR organisation. */
  combined: number;
  /** Lookups not made or failed (rate guard, timeouts); those rows keep spelling-only grouping. */
  missing: number;
  error?: string;
  fixture: boolean;
}

/**
 * Version of the ROR matching rules. Raise it when a rule change can turn an earlier "no match" into a
 * match: stored "no match" answers made under an older version are then asked again (`retryNoMatches`).
 * 2 (December 2026): countries compared by ISO code; ROR's "The Netherlands" had never equalled
 * "Netherlands", so no Dutch institution was matched.
 */
export const ROR_RULES = 2;

/**
 * For a stored copy: when its "no match" answers were made under older rules, drops them so they are
 * asked again, and marks the copy with the current rules. True when anything was dropped.
 */
export function retryNoMatches(s: { rorRules?: number }, ror: Record<string, RorMatch | null | undefined> | { ror?: RorMatch | null }[]): boolean {
  if ((s.rorRules ?? 1) >= ROR_RULES) return false;
  s.rorRules = ROR_RULES;
  let n = 0;
  if (Array.isArray(ror)) {
    for (const x of ror)
      if (x.ror === null) {
        delete x.ror;
        n++;
      }
  } else
    for (const k of Object.keys(ror))
      if (ror[k] === null) {
        delete ror[k];
        n++;
      }
  return n > 0;
}

const cache = new Map<string, { at: number; match: RorMatch | null }>();
const recent: number[] = [];

function allowRequest(): boolean {
  const now = Date.now();
  while (recent.length && now - recent[0] > WINDOW_MS) recent.shift();
  if (recent.length >= MAX_IN_WINDOW) return false;
  recent.push(now);
  return true;
}

/** ROR's affiliation matching for one name, within the same rate guard (null when the guard says wait). */
export async function rorCandidates(affiliation: string): Promise<RorCandidate[] | null> {
  if (!allowRequest()) return null;
  return lookup(affiliation);
}

async function lookup(affiliation: string): Promise<RorCandidate[]> {
  const res = await fetch(`${API}?affiliation=${encodeURIComponent(affiliation)}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`ROR answered ${res.status}`);
  return ((await res.json()) as { items?: RorCandidate[] }).items ?? [];
}

/** One ROR organisation by id (for rows the alias list names), in the shape of a match. */
async function byId(id: string): Promise<RorMatch | null> {
  const hit = idCache.get(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.match;
  if (!allowRequest()) return null;
  const res = await fetch(`${API}/${encodeURIComponent(id)}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (!res.ok) throw new Error(`ROR answered ${res.status}`);
  const match = rorOrganisation((await res.json()) as RorCandidate["organization"]);
  idCache.set(id, { at: Date.now(), match });
  return match;
}
const idCache = new Map<string, { at: number; match: RorMatch }>();

/** One ROR organisation by its ID ("https://ror.org/0abc12345" or "0abc12345"), within the rate guard; null when the guard says wait. */
export async function rorById(id: string): Promise<RorMatch | null> {
  const bare = id.replace(/^https?:\/\/ror\.org\//, "");
  if (!/^0[a-z0-9]{8}$/i.test(bare)) return null;
  return byId(bare);
}

export async function withRor(r: SiteResult, recentFrom: number): Promise<{ result: SiteResult; ror: RorInfo }> {
  // Rows from the alias list are never matched by name: they take the list's ROR id, or none.
  const listed = r.sites.filter((s) => s.alias?.ror);
  const top = r.sites
    .filter((s) => !s.alias)
    .sort((a, b) => b.studies.length - a.studies.length || a.key.localeCompare(b.key))
    .slice(0, ROR_TOP);
  const matches = new Map<string, RorMatch>();
  let missing = 0;
  let failures = 0;
  let fixture = false;

  if (process.env.CTGOV_FIXTURE) {
    fixture = true;
    const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { ror?: Record<string, RorCandidate[]>; rorById?: Record<string, RorCandidate["organization"]> };
    for (const s of top) {
      const m = acceptRorMatch(s, data.ror?.[normaliseName(s.name)] ?? []);
      if (m) matches.set(s.key, m);
    }
    for (const s of listed) {
      const o = data.rorById?.[s.alias!.ror!];
      if (o) matches.set(s.key, rorOrganisation(o));
    }
  } else {
    await Promise.all(
      listed.map(async (s) => {
        try {
          const m = await byId(s.alias!.ror!);
          if (m) matches.set(s.key, m);
          else missing++;
        } catch {
          missing++;
        }
      }),
    );
    let i = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (i < top.length) {
          const s = top[i++];
          const key = `${normaliseName(s.name)}|${normaliseName(s.city)}|${s.country}`;
          const hit = cache.get(key);
          if (hit && Date.now() - hit.at < TTL_MS) {
            if (hit.match) matches.set(s.key, hit.match);
            continue;
          }
          if (!allowRequest()) {
            missing++;
            continue;
          }
          try {
            const m = acceptRorMatch(s, await lookup(`${s.name}, ${s.city}, ${s.country}`));
            cache.set(key, { at: Date.now(), match: m });
            if (m) matches.set(s.key, m);
          } catch {
            missing++;
            failures++;
          }
        }
      }),
    );
    if (cache.size > 20_000) for (const k of [...cache.keys()].slice(0, 5_000)) cache.delete(k);
  }
  // Rows beyond the top ones, or that ROR did not match, by the names of organisations matched above (no requests).
  const all = matchByRorNames(r.sites, matches);
  const result = mergeByRor(r, all, recentFrom);
  return {
    result,
    ror: {
      checked: top.length + listed.length,
      matched: all.size,
      combined: r.sites.length - result.sites.length,
      missing,
      ...(failures > 0 && failures === top.length ? { error: "ROR could not be reached; rows are grouped by spelling only." } : {}),
      fixture,
    },
  };
}
