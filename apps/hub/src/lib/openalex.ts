import "server-only";
import { readFile } from "node:fs/promises";
import { openalexFilter, type SiteResult } from "./site-intel-model";
import { shared } from "./shared";

/**
 * OpenAlex (openalex.org; data CC0) counts of real-world papers per institution, for the rows matched
 * to ROR with the most studies (PAPERS_TOP). A few requests per search: the OpenAlex ids of the ROR
 * organisations, then grouped counts for 50 institutions each. A grouped answer holds at most 200 institutions (co-authors' included), so when it
 * is full, institutions missing from it are counted one by one (at most FALLBACK_MAX). An API key
 * (OPENALEX_API_KEY, a Render secret, never in the repo) gives the hub its own daily budget; without
 * one, OpenAlex shares a small budget per network. Results are cached for 12 hours. With CTGOV_FIXTURE
 * set, counts come from the fixture's `openalex` part (keyed by ROR id).
 */

const API = "https://api.openalex.org";
const TIMEOUT_MS = 20_000;
const TTL_MS = 12 * 60 * 60 * 1000;
const FALLBACK_MAX = 60;
const FALLBACK_CONCURRENCY = 4;
/** Matched institutions counted per search, those with the most studies first; the others are "not counted", never 0. */
export const PAPERS_TOP = 200;
const COUNT_BATCH = 50;

export interface PapersInfo {
  from: number;
  to: number;
  /** Rows with a ROR match and the most studies (the ones asked about). */
  eligible: number;
  counted: number;
  error?: string;
  keyed: boolean;
  fixture: boolean;
}

export class OpenAlexError extends Error {}

/** How long to wait before asking again after a passing fault. */
const PAUSES_MS = [1_000, 3_000, 8_000];

const idCache = shared("openalex.idCache", () => new Map<string, { at: number; id: string | null }>());
const countCache = shared("openalex.countCache", () => new Map<string, { at: number; counts: Map<string, number | null> }>());

/** One request to OpenAlex (also used for the authors' organisations of papers, `publications.ts`). */
export async function openalexGet<T>(path: string): Promise<T> {
  const key = process.env.OPENALEX_API_KEY;
  // A passing fault (a server error, a dropped connection, a slow answer) is asked again: one of the thirty requests of a
  // large search must not cost the organisations of every paper.
  for (let turn = 0; ; turn++) {
    const last = turn === PAUSES_MS.length;
    let fault: string;
    try {
      const res = await fetch(`${API}${path}`, {
        headers: { accept: "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      if (res.ok) return (await res.json()) as T;
      // 429 means too fast while budget is left, else the day's budget is used up.
      const spent = res.status === 429 && !(Number(res.headers.get("x-ratelimit-remaining-usd")) > 0);
      if (spent) throw new OpenAlexError("OpenAlex's daily budget for the hub is used up; counts return tomorrow.");
      fault = `OpenAlex answered ${res.status}.`;
      if (res.status !== 429 && res.status < 500) throw new OpenAlexError(fault);
    } catch (e) {
      if (e instanceof OpenAlexError) throw e;
      fault = "OpenAlex did not answer.";
    }
    if (last) throw new OpenAlexError(fault);
    await new Promise((r) => setTimeout(r, PAUSES_MS[turn]));
  }
}

/** OpenAlex institution ids for ROR ids (null when OpenAlex has none). */
async function institutionIds(rors: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const todo: string[] = [];
  for (const r of rors) {
    const hit = idCache.get(r);
    if (hit && Date.now() - hit.at < TTL_MS * 14) out.set(r, hit.id);
    else todo.push(r);
  }
  for (let i = 0; i < todo.length; i += 100) {
    const batch = todo.slice(i, i + 100);
    const j = await openalexGet<{ results: { id: string; ror: string }[] }>(`/institutions?filter=ror:${batch.join("|")}&per_page=100&select=id,ror`);
    const found = new Map(j.results.map((x) => [x.ror, x.id.replace("https://openalex.org/", "")]));
    for (const r of batch) {
      const id = found.get(r) ?? null;
      idCache.set(r, { at: Date.now(), id });
      out.set(r, id);
    }
  }
  return out;
}

type Group = { key: string; count: number };

/** Paper counts per OpenAlex institution id (with sub-units); null where not counted. */
async function countByInstitution(ids: string[], condition: string, from: number, to: number): Promise<Map<string, number | null>> {
  const cacheKey = JSON.stringify([condition, from, to, [...ids].sort()]);
  const hit = countCache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.counts;
  const counts = new Map<string, number | null>();
  const missing: string[] = [];
  const countBatch = async (batch: string[]) => {
    const filter = encodeURIComponent(openalexFilter(condition, from, to, batch));
    const j = await openalexGet<{ group_by?: Group[] }>(`/works?filter=${filter}&group_by=authorships.institutions.lineage&per_page=200`);
    const groups = j.group_by ?? [];
    const got = new Map(groups.map((g) => [g.key.replace("https://openalex.org/", ""), g.count]));
    const complete = groups.length < 200;
    for (const id of batch) {
      if (got.has(id)) counts.set(id, got.get(id)!);
      else if (complete) counts.set(id, 0);
      else missing.push(id);
    }
  };
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += COUNT_BATCH) batches.push(ids.slice(i, i + COUNT_BATCH));
  await Promise.all(batches.map(countBatch));
  // A full grouped answer may have cut off smaller institutions: count those one by one.
  const queue = missing.slice(0, FALLBACK_MAX);
  for (const id of missing.slice(FALLBACK_MAX)) counts.set(id, null);
  let i = 0;
  await Promise.all(
    Array.from({ length: FALLBACK_CONCURRENCY }, async () => {
      while (i < queue.length) {
        const id = queue[i++];
        try {
          const filter = encodeURIComponent(openalexFilter(condition, from, to, [id]));
          const j = await openalexGet<{ meta: { count: number } }>(`/works?filter=${filter}&per_page=1&select=id`);
          counts.set(id, j.meta.count);
        } catch {
          counts.set(id, null);
        }
      }
    }),
  );
  countCache.set(cacheKey, { at: Date.now(), counts });
  if (countCache.size > 200) countCache.delete(countCache.keys().next().value!);
  return counts;
}

/** Adds `papers` (and `openalexId`) to the rows matched to ROR. */
export async function withPapers(r: SiteResult, condition: string, from: number, to: number): Promise<{ result: SiteResult; papers: PapersInfo }> {
  const rows = r.sites
    .filter((s) => s.ror)
    .sort((a, b) => b.studies.length - a.studies.length || a.key.localeCompare(b.key))
    .slice(0, PAPERS_TOP);
  const info: PapersInfo = { from, to, eligible: rows.length, counted: 0, keyed: !!process.env.OPENALEX_API_KEY, fixture: false };
  if (!rows.length) return { result: r, papers: info };
  let byRor = new Map<string, number | null>();
  let oaByRor = new Map<string, string | null>();
  try {
    if (process.env.CTGOV_FIXTURE) {
      info.fixture = true;
      const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { openalex?: Record<string, number> };
      for (const s of rows) {
        const n = data.openalex?.[s.ror!.id];
        byRor.set(s.ror!.id, n ?? null);
        oaByRor.set(s.ror!.id, n === undefined ? null : `I${s.ror!.id.split("/").pop()}`);
      }
    } else {
      oaByRor = await institutionIds([...new Set(rows.map((s) => s.ror!.id))]);
      const ids = [...new Set([...oaByRor.values()].filter((x): x is string => !!x))];
      const counts = ids.length ? await countByInstitution(ids, condition, from, to) : new Map<string, number | null>();
      byRor = new Map([...oaByRor.entries()].map(([ror, id]) => [ror, id ? (counts.get(id) ?? null) : null]));
    }
  } catch (e) {
    if (e instanceof OpenAlexError) return { result: r, papers: { ...info, error: e.message } };
    throw e;
  }
  const sites = r.sites.map((s) => {
    if (!s.ror) return s;
    const n = byRor.get(s.ror.id) ?? null;
    if (n !== null) info.counted++;
    const oa = oaByRor.get(s.ror.id);
    return { ...s, papers: n, ...(oa ? { openalexId: oa } : {}) };
  });
  return { result: { ...r, sites }, papers: info };
}
