import "server-only";
import { readFile } from "node:fs/promises";
import { ctisRowMatches, fromCtis, type CtisSearchRow, type CtisTrial, type RegStudy, type SiteQuery } from "./site-intel-model";

/**
 * EU Clinical Trials Information System (CTIS) reader for Site Intelligence. It uses the calls the
 * public CTIS search page itself makes (euclinicaltrials.eu): not a documented API, so they can change
 * without notice; the page then shows an error for CTIS and keeps the other registry's results.
 * Content © EMA, reproduced with EMA acknowledged as the source (EMA legal notice). Investigator names
 * and contact details in trial records are never read, kept or shown (see `fromCtis`).
 */

const API = "https://euclinicaltrials.eu/ctis-public-api";
const PAGE_SIZE = 1000;
const MAX_ROWS = 3000;
/** At most this many trials are read in full for one search; the page says when a search is cut. */
export const CTIS_CAP = 400;
const CONCURRENCY = 6;
const TTL_MS = 12 * 60 * 60 * 1000;
const TIMEOUT_MS = 30_000;

export interface CtisFetch {
  studies: RegStudy[];
  /** Trials matching the condition, countries and status. */
  matched: number;
  /** Trials read in full. */
  read: number;
  capped: boolean;
  /** Trials whose record could not be read. */
  failed: number;
  retrievedAt: string;
  fixture: boolean;
}

export class CtisError extends Error {}

const cache = new Map<string, { at: number; value: CtisFetch }>();

async function call(path: string, body?: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: body ? "POST" : "GET",
      headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    throw new CtisError(e instanceof Error && e.name === "TimeoutError" ? "CTIS did not answer within 30 seconds." : "CTIS could not be reached.");
  }
  if (!res.ok) throw new CtisError(`CTIS answered ${res.status}.`);
  return res.json();
}

function finish(rows: CtisSearchRow[], q: SiteQuery, getTrial: (id: string) => Promise<CtisTrial | null>, fixture: boolean): Promise<CtisFetch> {
  const matching = rows.filter((r) => ctisRowMatches(r, q));
  const take = matching.slice(0, CTIS_CAP);
  return (async () => {
    const studies: RegStudy[] = [];
    let failed = 0;
    let i = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (i < take.length) {
          const row = take[i++];
          const t = await getTrial(row.ctNumber).catch(() => null);
          if (!t) {
            failed++;
            continue;
          }
          const s = fromCtis(row, t);
          if (q.since && !(s.start && Number(s.start.slice(0, 4)) >= q.since)) continue;
          studies.push(s);
        }
      }),
    );
    studies.sort((a, b) => b.start.localeCompare(a.start) || a.key.localeCompare(b.key));
    return { studies, matched: matching.length, read: take.length - failed, capped: matching.length > take.length, failed, retrievedAt: new Date().toISOString(), fixture };
  })();
}

export async function searchCtis(q: SiteQuery, opts: { refresh?: boolean } = {}): Promise<CtisFetch> {
  if (process.env.CTGOV_FIXTURE) {
    const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { ctis?: { rows: CtisSearchRow[]; trials: CtisTrial[] } };
    const trials = new Map((data.ctis?.trials ?? []).map((t) => [t.ctNumber, t]));
    return finish(data.ctis?.rows ?? [], q, async (id) => trials.get(id) ?? null, true);
  }
  const key = JSON.stringify([q.condition, q.terms, q.countries, q.status, q.since]);
  const hit = cache.get(key);
  if (hit && !opts.refresh && Date.now() - hit.at < TTL_MS) return hit.value;

  const rows: CtisSearchRow[] = [];
  for (let page = 1; rows.length < MAX_ROWS; page++) {
    const r = (await call("/search", {
      pagination: { page, size: PAGE_SIZE },
      sort: { property: "decisionDate", direction: "DESC" },
      searchCriteria: { medicalCondition: q.condition, containAll: q.terms || null },
    })) as { data?: CtisSearchRow[]; pagination?: { nextPage?: boolean } };
    rows.push(...(r.data ?? []));
    if (!r.pagination?.nextPage) break;
  }
  const value = await finish(rows, q, async (id) => (await call(`/retrieve/${encodeURIComponent(id)}`)) as CtisTrial, false);
  if (value.failed > 0 && value.read === 0) throw new CtisError("CTIS trial records could not be read.");
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 50) cache.delete(cache.keys().next().value!);
  return value;
}
