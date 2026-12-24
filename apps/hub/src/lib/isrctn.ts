import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { db } from "./db";
import { fromIsrctn, isrctnMatches, isrctnQuery, parseIsrctnXml, type RegStudy, type SiteQuery } from "./site-intel-model";
import { KEEP_WEIGHT, shared, trimCache } from "./shared";
import { readJsonGz, writeJsonGz } from "./snapshot-io";

/**
 * ISRCTN registry reader for Site Intelligence (www.isrctn.com/api, XML, no key). ISRCTN's terms make
 * study metadata reusable without restriction (CC0, records since 2019) and narrative fields CC BY;
 * the tool reads metadata only (ids, titles, design, dates, sponsor, centres) and credits ISRCTN with
 * the retrieval date. Contact people are never read (`parseIsrctnXml`). The API does not page, so one
 * request reads at most ISRCTN_CAP trials. Cached 12 hours. The last good answer to each search is also
 * kept in the database and used, with its date, while ISRCTN is down (its whole site answered 503 on
 * 24 December 2026). With CTGOV_FIXTURE set, the fixture's
 * `isrctnXml` is used instead.
 */

const API = "https://www.isrctn.com/api/query/format/default";
export const ISRCTN_CAP = 1000;
const TTL_MS = 12 * 60 * 60 * 1000;
const TIMEOUT_MS = 45_000;
/** After a failure ISRCTN is not asked again for this long, so a page and its counts do not each wait for it. */
const RETRY_AFTER_MS = 5 * 60 * 1000;
/** Stored answers: how many searches are kept, and how old one may be to stand in. */
const STORED_MAX = 100;
const STORED_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const STORED_PREFIX = "isrctn:";

export interface IsrctnFetch {
  studies: RegStudy[];
  /** Trials the query matched (before status, type and start-year checks). */
  total: number;
  read: number;
  capped: boolean;
  retrievedAt: string;
  fixture: boolean;
  /** Why ISRCTN could not be asked now: these are the last good results for this search, read on `retrievedAt`. */
  down?: string;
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

const down = shared("isrctn.down", () => ({ until: 0, message: "" }));
const storedAs = (key: string) => STORED_PREFIX + createHash("sha256").update(key).digest("hex").slice(0, 32);

/** Keeps the answer to a search for when ISRCTN is down. */
async function store(key: string, value: IsrctnFetch) {
  try {
    const row = { fetchedAt: new Date(value.retrievedAt), records: value.studies.length, data: await writeJsonGz(value) };
    await db.registrySnapshot.upsert({ where: { source: storedAs(key) }, create: { source: storedAs(key), ...row }, update: row });
    const old = await db.registrySnapshot.findMany({ where: { source: { startsWith: STORED_PREFIX } }, orderBy: { fetchedAt: "desc" }, skip: STORED_MAX, select: { source: true } });
    if (old.length) await db.registrySnapshot.deleteMany({ where: { source: { in: old.map((o) => o.source) } } });
  } catch (e) {
    console.error("ISRCTN: an answer could not be stored:", e instanceof Error ? e.message : e);
  }
}

/** The last good answer to this search, or the failure when there is none. */
async function standIn(key: string, message: string): Promise<IsrctnFetch> {
  const row = await db.registrySnapshot.findUnique({ where: { source: storedAs(key) } }).catch(() => null);
  if (row && Date.now() - row.fetchedAt.getTime() < STORED_AGE_MS) return { ...(await readJsonGz<IsrctnFetch>(row.data)), down: message };
  throw new IsrctnError(message);
}

/** Asks ISRCTN once; its answer as XML. */
async function ask(query: string): Promise<string> {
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
  if (res.status >= 500) throw new IsrctnError(`ISRCTN's own website is not working at the moment (error ${res.status}).`);
  if (!res.ok) throw new IsrctnError(`ISRCTN answered ${res.status}.`);
  const xml = await res.text();
  // A page instead of data must never read as "no trials".
  if (!xml.includes("<allTrials")) throw new IsrctnError("ISRCTN answered with a page instead of data.");
  return xml;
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
  if (!opts.refresh && Date.now() < down.until) return standIn(key, down.message);
  let value: IsrctnFetch;
  try {
    // A server error can be a short hiccup: asked once more before giving up.
    const xml = await ask(query).catch(async (e: unknown) => {
      if (!(e instanceof IsrctnError) || !/error 5/.test(e.message)) throw e;
      await new Promise((r) => setTimeout(r, 2_000));
      return ask(query);
    });
    value = finish(xml, q, false);
  } catch (e) {
    if (!(e instanceof IsrctnError)) throw e;
    down.until = Date.now() + RETRY_AFTER_MS;
    down.message = e.message;
    return standIn(key, e.message);
  }
  down.until = 0;
  void store(key, value);
  cache.set(key, { at: Date.now(), value });
  trimCache(cache, (c) => c.value.studies.reduce((n, s) => n + 10 + s.sites.length, 0), KEEP_WEIGHT);
  return value;
}
