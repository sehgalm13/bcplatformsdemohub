import "server-only";
import { readFile } from "node:fs/promises";
import { shortestNames, spellings } from "./disease-names";
import { nf, say } from "./progress";
import { compactCtis, ctisNamed, ctisNames, ctisRowMatches, fromCtis, namesOf, type CtisSearchRow, type CtisTrial, type RegStudy, type SiteQuery } from "./site-intel-model";
import { droppable, KEEP_WEIGHT, onLargeSearch, shared, trimCache } from "./shared";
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
/** When CTIS refuses (403 or 429: it limits how fast one address may read), nothing more is asked for this long. */
const REFUSED_MS = 5 * 60 * 1000;
/** After that the missing records are read in the background, one every few seconds. */
const SLOW_MS = 4_000;
const SLOW_TRIES = 4;
/** Trial records (sites, sponsor, start) are kept a week; titles and statuses always come from the search itself. */
const TRIAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** "Read again now" reads a record anew when it is older than this. */
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;
const TRIALS_KEPT = 2_000;
const SOURCE = "ctis-trials";

export interface CtisFetch {
  studies: RegStudy[];
  /** Trials CTIS found that do not name the disease (left out). */
  setAside: number;
  /** Trials matching the condition, countries and status. */
  matched: number;
  /** Trials read in full. */
  read: number;
  capped: boolean;
  /** Trials whose record could not be read. */
  failed: number;
  /** Minutes until the missing records should be there (they are read slowly in the background); 0 when nothing is on its way. */
  readyIn: number;
  retrievedAt: string;
  fixture: boolean;
}

export class CtisError extends Error {}

const cache = shared("ctis.cache", () => new Map<string, { at: number; value: CtisFetch }>());
onLargeSearch("ctis", () => cache.forEach((c, k) => c.value.studies.reduce((n, s) => n + 10 + s.sites.length, 0) > KEEP_WEIGHT / 3 && cache.delete(k)));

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
      if (row) for (const x of await readJsonArrayGz<KeptTrial>(row.data)) if ((trials.byId.get(x.t.ctNumber)?.at ?? 0) < x.at) trials.byId.set(x.t.ctNumber, x);
    })
    .catch((e) => console.error("CTIS: stored trials could not be read:", e instanceof Error ? e.message : e)));
}
droppable("ctis", () => {
  if (trials.saving) return;
  trials.byId.clear();
  trials.loading = null;
});
async function saveTrials() {
  if (trials.saving) return;
  trials.saving = true;
  try {
    // Let go of meanwhile: what is stored is completed, never replaced by the few read since.
    await loadTrials();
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

/** Until when no trial record is asked for, because CTIS refused one. */
const refused = shared("ctis.refused", () => ({ until: 0 }));
export class CtisRefused extends CtisError {}

/** Records still missing, read slowly in the background once CTIS answers again. */
const later = shared("ctis.later", () => ({ ids: new Set<string>(), running: false }));
async function readLater() {
  if (later.running) return;
  later.running = true;
  try {
    let refusals = 0;
    for (const id of later.ids) {
      // A search in between may have read it.
      if (Date.now() - (trials.byId.get(id)?.at ?? 0) < TRIAL_TTL_MS) {
        later.ids.delete(id);
        continue;
      }
      const wait = refused.until - Date.now();
      await new Promise((r) => setTimeout(r, wait > 0 ? wait + 1_000 : SLOW_MS).unref?.());
      try {
        await readTrial(id);
        refusals = 0;
        later.ids.delete(id);
      } catch (e) {
        if (e instanceof CtisRefused) {
          if (++refusals >= SLOW_TRIES) break;
          // Asked again after the pause: at the end of the list.
          later.ids.delete(id);
          later.ids.add(id);
        } else later.ids.delete(id);
      }
    }
    await saveTrials();
  } finally {
    later.ids.clear();
    later.running = false;
  }
}

/** One trial record from CTIS, cut to the parts read and kept. */
async function readTrial(id: string): Promise<CtisTrial | null> {
  if (Date.now() < refused.until) throw new CtisRefused("CTIS is not asked for a few minutes.");
  const t = compactCtis((await call(`/retrieve/${encodeURIComponent(id)}`)) as CtisTrial);
  if (t.ctNumber !== id) return null;
  trials.byId.delete(id);
  trials.byId.set(id, { at: Date.now(), t });
  await pause();
  return t;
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
  if (res.status === 403 || res.status === 429) {
    refused.until = Date.now() + REFUSED_MS;
    throw new CtisRefused(`CTIS answered ${res.status}.`);
  }
  if (!res.ok) throw new CtisError(`CTIS answered ${res.status}.`);
  return res.json();
}

function finish(rows: CtisSearchRow[], q: SiteQuery, getTrial: (id: string) => Promise<CtisTrial | null>, fixture: boolean): Promise<CtisFetch & { missing: string[] }> {
  const inScope = rows.filter((r) => ctisRowMatches(r, q));
  const matching = inScope.filter((r) => ctisNames(r, namesOf(q)));
  const take = matching.slice(0, CTIS_CAP);
  return (async () => {
    const studies: RegStudy[] = [];
    const missing: CtisSearchRow[] = [];
    const why = new Map<string, number>();
    let i = 0;
    let seen = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (i < take.length) {
          const row = take[i++];
          const t = await getTrial(row.ctNumber).catch((e: unknown) => {
            const m = e instanceof Error ? e.message : String(e);
            why.set(m, (why.get(m) ?? 0) + 1);
            return null;
          });
          say("ctis", `trial records: ${nf(++seen)} of ${nf(take.length)}`, seen, take.length);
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
    const failed = missing.length;
    if (why.size) console.warn(`[ctis] ${take.length} records, ${failed} missing: ${[...why].map(([m, n]) => `${n}x ${m}`).join("; ")}`);
    studies.sort((a, b) => b.start.localeCompare(a.start) || a.key.localeCompare(b.key));
    return { studies, setAside: inScope.length - matching.length, matched: matching.length, read: take.length - failed, capped: matching.length > take.length, failed, missing: missing.map((r) => r.ctNumber), readyIn: 0, retrievedAt: new Date().toISOString(), fixture };
  })();
}

export async function searchCtis(q: SiteQuery, opts: { refresh?: boolean } = {}): Promise<CtisFetch> {
  if (process.env.CTGOV_FIXTURE) {
    const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { ctis?: { rows: CtisSearchRow[]; trials: CtisTrial[] } };
    const trials = new Map((data.ctis?.trials ?? []).map((t) => [t.ctNumber, t]));
    return finish(data.ctis?.rows ?? [], q, async (id) => trials.get(id) ?? null, true);
  }
  const key = JSON.stringify([namesOf(q), q.terms, q.countries, q.status, q.since]);
  const hit = cache.get(key);
  if (hit && !opts.refresh && Date.now() - hit.at < (hit.value.failed ? INCOMPLETE_TTL_MS : TTL_MS)) return hit.value;

  // CTIS compares letters: each spelling is its own search ("Parkinson’s" is not found by "Parkinson's"). Its condition field alone
  // is not enough: some sponsors write "Immune system diseases" there and name the disease in the title only, so each name is
  // also looked for in the whole record, and kept when the title or condition names the disease (`ctisNames`).
  const found = new Map<string, CtisSearchRow>();
  const ask = async (searchCriteria: Record<string, string | null>, keep: (r: CtisSearchRow) => boolean) => {
    for (let page = 1; page * PAGE_SIZE <= MAX_ROWS; page++) {
      const r = (await call("/search", { pagination: { page, size: PAGE_SIZE }, sort: { property: "decisionDate", direction: "DESC" }, searchCriteria })) as {
        data?: CtisSearchRow[];
        pagination?: { nextPage?: boolean };
      };
      for (const row of r.data ?? []) if (keep(row)) found.set(row.ctNumber, row);
      if (!r.pagination?.nextPage) break;
    }
  };
  const names = [...new Set(shortestNames(namesOf(q)).flatMap(spellings).flatMap((n) => (n.includes("'") ? [n, n.replace(/'/g, "’")] : [n])))];
  for (const [k, name] of names.entries()) {
    say("ctis", `looking for "${name}" (${k + 1} of ${names.length})`);
    await ask({ medicalCondition: name, containAll: q.terms || null }, () => true);
    // CTIS reads a comma as "and".
    await ask({ containAll: [name.replace(/,/g, " "), q.terms].filter(Boolean).join(", ") }, (r) => ctisNamed(r, namesOf(q)));
  }
  const day = (r: CtisSearchRow) => (r.decisionDateOverall ?? "").split("/").reverse().join("-");
  const rows = [...found.values()].sort((a, b) => day(b).localeCompare(day(a)));
  await loadTrials();
  let readNow = 0;
  const { missing, ...value } = await finish(
    rows,
    q,
    async (id) => {
      const kept = trials.byId.get(id);
      if (kept && Date.now() - kept.at < (opts.refresh ? REFRESH_AFTER_MS : TRIAL_TTL_MS)) return kept.t;
      try {
        const t = await readTrial(id);
        readNow++;
        return t;
      } catch (e) {
        // An older copy is better than leaving the trial out: its title and status come from the search anyway.
        if (kept) return kept.t;
        throw e;
      }
    },
    false,
  );
  if (readNow) void saveTrials();
  if (missing.length && Date.now() < refused.until) {
    for (const id of missing) later.ids.add(id);
    void readLater();
    value.readyIn = Math.ceil((refused.until - Date.now() + later.ids.size * (SLOW_MS + 1_000)) / 60_000);
  }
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
          if (Date.now() < refused.until) return;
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
