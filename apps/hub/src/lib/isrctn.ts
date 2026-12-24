import "server-only";
import { readFile } from "node:fs/promises";
import { fromIsrctn, isrctnMatches, isrctnQuery, parseIsrctnXml, type RegStudy, type SiteQuery } from "./site-intel-model";
import { KEEP_WEIGHT, shared, trimCache } from "./shared";

/**
 * ISRCTN registry reader for Site Intelligence (www.isrctn.com/api, XML, no key). ISRCTN's terms make
 * study metadata reusable without restriction (CC0, records since 2019) and narrative fields CC BY;
 * the tool reads metadata only (ids, titles, design, dates, sponsor, centres) and credits ISRCTN with
 * the retrieval date. Contact people are never read (`parseIsrctnXml`). The API does not page, so one
 * request reads at most ISRCTN_CAP trials. Cached 12 hours. With CTGOV_FIXTURE set, the fixture's
 * `isrctnXml` is used instead.
 */

const API = "https://www.isrctn.com/api/query/format/default";
export const ISRCTN_CAP = 1000;
const TTL_MS = 12 * 60 * 60 * 1000;
const TIMEOUT_MS = 45_000;

export interface IsrctnFetch {
  studies: RegStudy[];
  /** Trials the query matched (before status, type and start-year checks). */
  total: number;
  read: number;
  capped: boolean;
  retrievedAt: string;
  fixture: boolean;
}

export class IsrctnError extends Error {}

const cache = shared("isrctn.cache", () => new Map<string, { at: number; value: IsrctnFetch }>());

function finish(xml: string, q: SiteQuery, fixture: boolean): IsrctnFetch {
  const today = new Date().toISOString().slice(0, 10);
  const total = Number(xml.match(/totalCount="(\d+)"/)?.[1] ?? 0);
  const trials = parseIsrctnXml(xml);
  return {
    studies: trials.filter((t) => isrctnMatches(t, q, today)).map((t) => fromIsrctn(t, today)),
    total: Math.max(total, trials.length),
    read: trials.length,
    capped: total > trials.length,
    retrievedAt: new Date().toISOString(),
    fixture,
  };
}

export async function searchIsrctn(q: SiteQuery, opts: { refresh?: boolean } = {}): Promise<IsrctnFetch> {
  if (process.env.CTGOV_FIXTURE) {
    const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { isrctnXml?: string };
    return finish(data.isrctnXml ?? '<allTrials totalCount="0"></allTrials>', q, true);
  }
  const query = isrctnQuery(q);
  const key = JSON.stringify([query, q.status, q.types, q.since]);
  const hit = cache.get(key);
  if (hit && !opts.refresh && Date.now() - hit.at < TTL_MS) return hit.value;
  let res: Response;
  try {
    res = await fetch(`${API}?${new URLSearchParams({ q: query, limit: String(ISRCTN_CAP) })}`, {
      headers: { accept: "application/xml" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    throw new IsrctnError(e instanceof Error && e.name === "TimeoutError" ? "ISRCTN did not answer within 45 seconds." : "ISRCTN could not be reached.");
  }
  if (!res.ok) throw new IsrctnError(`ISRCTN answered ${res.status}.`);
  const value = finish(await res.text(), q, false);
  cache.set(key, { at: Date.now(), value });
  trimCache(cache, (c) => c.value.studies.reduce((n, s) => n + 10 + s.sites.length, 0), KEEP_WEIGHT);
  return value;
}
