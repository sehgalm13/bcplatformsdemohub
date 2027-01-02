import "server-only";
import { keepAnswers, knownAnswers } from "./search-store";
import { readFile } from "node:fs/promises";
import { nf, say } from "./progress";
import { hospitalList } from "./hospital-index";
import { cityPlace, confirmRorMatch, hospitalAsRor, matchedOrganisations, matchHospital, prepareCountry, trimIndex } from "./hospital-match-model";
import { acceptRorMatch, countryCode, distanceKm, mergeByRor, normaliseName, rorOrganisation, rorShort, type RorCandidate, type RorMatch, SAME_PLACE_KM, type Site, type SiteResult } from "./site-intel-model";
import { pause } from "./snapshot-io";
import { breather, shared } from "./shared";

/**
 * Matches Site Intelligence institutions to ROR (Research Organization Registry, ror.org; data CC0), then
 * combines rows that are the same organisation. Every row is compared with ROR's list of hospitals
 * (`hospital-index.ts`, rules in `hospital-match-model.ts`, no request); of the rows not in it, those with
 * the most studies are looked up with ROR's affiliation matching (universities, institutes, companies), and
 * its answer must pass the same rules (`confirmRorMatch`); answers (including "no match") are cached for a
 * week. ROR allows 2,000 requests in 5 minutes per IP address; this stops well below that. With
 * CTGOV_FIXTURE set, answers come from the fixture's `ror` part and nothing leaves the server.
 */

const API = "https://api.ror.org/v2/organizations";
/** Institutions looked up at ROR per search (by number of studies). */
export const ROR_TOP = 120;
const CONCURRENCY = 8;
const TIMEOUT_MS = 15_000;
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WINDOW_MS = 5 * 60 * 1000;
const MAX_IN_WINDOW = 1500;

export interface RorInfo {
  /** Rows before combining. */
  rows: number;
  /** Rows recognised as a ROR organisation. */
  matched: number;
  /** Of them, from ROR's list of hospitals. */
  fromList: number;
  /** The list used; null while the first copy is being read. */
  list: { hospitals: number; readAt: string } | null;
  /** Rows looked up at ROR (those not in the list, by number of studies) or named by the alias list. */
  checked: number;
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
export const ROR_RULES = 3;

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

const cache = shared("ror.cache", () => new Map<string, { at: number; match: RorMatch | null }>());
const recent = shared("ror.recent", (): number[] => []);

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
  void keepAnswers("ror-id", [[id, match]]);
  return match;
}
const idCache = shared("ror.idCache", () => new Map<string, { at: number; match: RorMatch }>());

/** One ROR organisation by its ID ("https://ror.org/0abc12345" or "0abc12345"), within the rate guard; null when the guard says wait. */
export async function rorById(id: string): Promise<RorMatch | null> {
  const bare = id.replace(/^https?:\/\/ror\.org\//, "");
  if (!/^0[a-z0-9]{8}$/i.test(bare)) return null;
  return byId(bare);
}

/** ROR's own answer, when it also passes the rules used for the list. */
function accepted(s: Site, items: RorCandidate[]): RorMatch | null {
  const m = acceptRorMatch(s, items);
  return m && confirmRorMatch(s, m) ? m : null;
}

/** A row whose registry coordinates are far from its city takes the city's place instead; a row without any gets it too. */
function placed(s: Site, city: { lat: number; lon: number } | null): Site {
  if (!city || (s.geo && distanceKm(s.geo, city) <= SAME_PLACE_KM)) return s;
  return { ...s, geo: null, cityGeo: city };
}

export async function withRor(r: SiteResult, recentFrom: number): Promise<{ result: SiteResult; ror: RorInfo }> {
  // Rows from the alias list are never matched by name: they take the list's ROR id, or none.
  const listed = r.sites.filter((s) => s.alias?.ror);
  const matches = new Map<string, RorMatch>();
  const hospitals = await hospitalList();
  const breathe = breather();
  if (hospitals) {
    for (const cc of new Set(r.sites.map((s) => countryCode(s.country)))) {
      if (!cc) continue;
      for (const _ of prepareCountry(hospitals.index, cc)) await breathe();
    }
    let seen = 0;
    for (const s of r.sites) {
      await breathe();
      if (++seen % 250 === 0) say("ror", `comparing with ${nf(hospitals.hospitals)} hospitals: ${nf(seen)} of ${nf(r.sites.length)}`, seen, r.sites.length * 2);
      if (s.alias) continue;
      const h = matchHospital(s, hospitals.index);
      if (h) matches.set(s.key, hospitalAsRor(h));
    }
    r = { ...r, sites: r.sites.map((s) => placed(s, cityPlace(s, hospitals.index))) };
  }
  const fromList = matches.size;
  const top = r.sites
    .filter((s) => !s.alias && !matches.has(s.key))
    .sort((a, b) => b.studies.length - a.studies.length || a.key.localeCompare(b.key))
    .slice(0, ROR_TOP);
  let missing = 0;
  let failures = 0;
  let fixture = false;

  if (process.env.CTGOV_FIXTURE) {
    fixture = true;
    const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { ror?: Record<string, RorCandidate[]>; rorById?: Record<string, RorCandidate["organization"]> };
    for (const s of top) {
      const m = accepted(s, data.ror?.[normaliseName(s.name)] ?? []);
      if (m) matches.set(s.key, m);
    }
    for (const s of listed) {
      const o = data.rorById?.[s.alias!.ror!];
      if (o) matches.set(s.key, rorOrganisation(o));
    }
  } else {
    for (const [id, x] of await knownAnswers<RorMatch>("ror-id", listed.map((s) => s.alias!.ror!).filter((id) => Date.now() - (idCache.get(id)?.at ?? 0) >= TTL_MS), TTL_MS)) if (x.v) idCache.set(id, { at: x.at, match: x.v });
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
    const keyOf = (s: Site) => `${normaliseName(s.name)}|${normaliseName(s.city)}|${s.country}`;
    const kind = `ror.${ROR_RULES}`;
    for (const [k, x] of await knownAnswers<RorMatch>(kind, top.map(keyOf).filter((k) => Date.now() - (cache.get(k)?.at ?? 0) >= TTL_MS), TTL_MS)) cache.set(k, { at: x.at, match: x.v });
    const fresh = new Map<string, RorMatch | null>();
    let i = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (i < top.length) {
          const s = top[i++];
          say("ror", `asking ROR about the others: ${nf(i)} of ${nf(top.length)}`, top.length + i, top.length * 2);
          const key = keyOf(s);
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
            const m = accepted(s, await lookup(`${s.name}, ${s.city}, ${s.country}`));
            cache.set(key, { at: Date.now(), match: m });
            fresh.set(key, m);
            if (m) matches.set(s.key, m);
          } catch {
            missing++;
            failures++;
          }
        }
      }),
    );
    void keepAnswers(kind, fresh);
    if (cache.size > 20_000) for (const k of [...cache.keys()].slice(0, 5_000)) cache.delete(k);
  }
  // Rows beyond the top ones, or that ROR did not match, by the names of organisations matched above (no requests).
  const known = matchedOrganisations(r.sites, matches, hospitals ? (id) => hospitals.ids.has(rorShort(id)) : undefined);
  const all = new Map(matches);
  for (const s of r.sites) {
    await breathe();
    const m = all.has(s.key) ? null : known(s);
    if (m) all.set(s.key, m);
  }
  if (hospitals) trimIndex(hospitals.index);
  const result = mergeByRor(r, all, recentFrom);
  return {
    result,
    ror: {
      rows: r.sites.length,
      matched: all.size,
      fromList,
      list: hospitals ? { hospitals: hospitals.hospitals, readAt: hospitals.readAt } : null,
      checked: top.length + listed.length,
      combined: r.sites.length - result.sites.length,
      missing,
      ...(failures > 0 && failures === top.length ? { error: "ROR could not be reached; rows are grouped by spelling only." } : {}),
      fixture,
    },
  };
}
