import "server-only";
import { readFile } from "node:fs/promises";
import { compactCtis, ctisRowMatches, fromCtis, type CtisSearchRow, type CtisTrial, type RegStudy, type SiteQuery } from "./site-intel-model";
import { KEEP_WEIGHT, shared, trimCache } from "./shared";
import { db } from "./db";
import { pause, readJsonArrayGz, writeJsonArrayGz } from "./snapshot-io";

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
/** A search with records still missing is asked again after this long; only the missing ones are read then. */
const INCOMPLETE_TTL_MS = 5 * 60 * 1000;
/** Rounds for records that did not come: how many at a time, after which pause. */
const ROUNDS = [
  { at: CONCURRENCY, wait: 0 },
  { at: 3, wait: 2_000 },
  { at: 1, wait: 6_000 },
];
/** Trial records (sites, sponsor, start) are kept a week; titles and statuses always come from the search itself. */
const TRIAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TRIALS_KEPT = 2_000;
const SOURCE = "ctis-trials";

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

const cache = shared("ctis.cache", () => new Map<string, { at: number; value: CtisFetch }>());

interface KeptTrial {
  at: number;
  t: CtisTrial;
}
const trials = shared("ctis.trials", () => ({ byId: new Map<string, KeptTrial>(), loading: null as Promise<void> | null, saving: false }));

/** The trial records earlier searches read, from the database: the free server restarts often, and 350 records are about 90 MB to read again. */
function loadTrials(): Promise<void> {
  return (trials.loading ??= db.registrySnapshot
    .findUnique({ where: { source: SOURCE } })
    .then(async (row) => {
      if (row) for (const x of await readJsonArrayGz<KeptTrial>(row.data)) trials.byId.set(x.t.ctNumber, x);
    })
    .catch((e) => console.error("CTIS: stored trials could not be read:", e instanceof Error ? e.message : e)));
}
async function saveTrials() {
  if (trials.saving) return;
  trials.saving = true;
  try {
    for (const k of [...trials.byId.keys()].slice(0, Math.max(0, trials.byId.size - TRIALS_KEPT))) trials.byId.delete(k);
    const items = [...trials.byId.values()];
    const data = await writeJsonArrayGz(items);
    await db.registrySnapshot.upsert({ where: { source: SOURCE }, create: { source: SOURCE, fetchedAt: new Date(), records: items.length, data }, update: { fetchedAt: new Date(), records: items.length, data } });
  } catch (e) {
    console.error("CTIS: trials could not be stored:", e instanceof Error ? e.message : e);
  } finally {
    trials.saving = false;
  }
}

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
    let todo = take;
    const why = new Map<string, number>();
    for (const { at, wait } of ROUNDS) {
      if (!todo.length) break;
      if (wait && !fixture) await new Promise((r) => setTimeout(r, wait));
      const missing: CtisSearchRow[] = [];
      let i = 0;
      await Promise.all(
        Array.from({ length: at }, async () => {
          while (i < todo.length) {
            const row = todo[i++];
            const t = await getTrial(row.ctNumber).catch((e: unknown) => {
              const m = e instanceof Error ? e.message : String(e);
              why.set(m, (why.get(m) ?? 0) + 1);
              return null;
            });
            if (!t) {
              missing.push(row);
              continue;
            }
            const s = fromCtis(row, t);
            if (q.since && !(s.start && Number(s.start.slice(0, 4)) >= q.since)) continue;
            studies.push(s);
          }
        }),
      );
      todo = missing;
    }
    const failed = todo.length;
    if (why.size) console.warn(`[ctis] ${take.length} records, ${failed} still missing after retries: ${[...why].map(([m, n]) => `${n}x ${m}`).join("; ")}`);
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
  if (hit && !opts.refresh && Date.now() - hit.at < (hit.value.failed ? INCOMPLETE_TTL_MS : TTL_MS)) return hit.value;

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
  await loadTrials();
  let readNow = 0;
  const value = await finish(
    rows,
    q,
    async (id) => {
      const kept = trials.byId.get(id);
      if (kept && !opts.refresh && Date.now() - kept.at < TRIAL_TTL_MS) return kept.t;
      const t = compactCtis((await call(`/retrieve/${encodeURIComponent(id)}`)) as CtisTrial);
      if (t.ctNumber !== id) return null;
      trials.byId.delete(id);
      trials.byId.set(id, { at: Date.now(), t });
      readNow++;
      await pause();
      return t;
    },
    false,
  );
  if (readNow) void saveTrials();
  if (value.failed > 0 && value.read === 0) throw new CtisError("CTIS trial records could not be read.");
  cache.set(key, { at: Date.now(), value });
  trimCache(cache, (c) => c.value.studies.reduce((n, s) => n + 10 + s.sites.length, 0), KEEP_WEIGHT);
  return value;
}

const publicCache = shared("ctis.publicCache", () => new Map<string, { at: number; public: boolean }>());
const PUBLIC_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Whether CTIS publishes a trial: its public record (the call CTIS's own trial page makes) is empty for EU CT numbers it
 * does not publish. Used for EU CT numbers that other registries name, so a link never opens an empty CTIS page.
 * Answers are kept a week; a number that could not be checked is left out of the answer (and stays unlinked).
 */
export async function ctisPublished(ids: string[], max = 25): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  const todo: string[] = [];
  for (const id of [...new Set(ids)]) {
    const c = publicCache.get(id);
    if (c && Date.now() - c.at < PUBLIC_TTL_MS) out.set(id, c.public);
    else todo.push(id);
  }
  if (process.env.CTGOV_FIXTURE) {
    const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { ctis?: { trials: CtisTrial[] }; ctisPublished?: string[] };
    const known = new Set([...(data.ctis?.trials ?? []).map((t) => t.ctNumber), ...(data.ctisPublished ?? [])]);
    for (const id of todo) out.set(id, known.has(id));
    return out;
  }
  const batch = todo.slice(0, max);
  for (let i = 0; i < batch.length; i += 4) {
    await Promise.all(
      batch.slice(i, i + 4).map(async (id) => {
        try {
          const t = (await call(`/retrieve/${encodeURIComponent(id)}`)) as Partial<CtisTrial> | null;
          const pub = !!t && t.ctNumber === id;
          publicCache.set(id, { at: Date.now(), public: pub });
          out.set(id, pub);
        } catch {
          // Not checked: stays unlinked this time.
        }
      }),
    );
  }
  return out;
}
