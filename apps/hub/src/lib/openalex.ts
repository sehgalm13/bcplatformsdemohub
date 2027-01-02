import "server-only";
import { createHash } from "node:crypto";
import { keepAnswers, knownAnswers } from "./search-store";
import { readFile } from "node:fs/promises";
import { openalexFilter, type SiteResult } from "./site-intel-model";
import { shared } from "./shared";

/**
 * OpenAlex (openalex.org; data CC0) counts of real-world papers per institution, for the rows matched
 * to ROR with the most studies (PAPERS_TOP). A few requests per search: the OpenAlex ids of the ROR
 * organisations, then grouped counts for 50 institutions each. A grouped answer holds at most 200 institutions (co-authors' included), so when it
 * is full, institutions missing from it are asked for again in smaller groups. An API key
 * (OPENALEX_API_KEY, a Render secret, never in the repo) gives the hub its own daily budget; without
 * one, OpenAlex shares a small budget per network. Results are cached for 12 hours. With CTGOV_FIXTURE
 * set, counts come from the fixture's `openalex` part (keyed by ROR id).
 */

const API = "https://api.openalex.org";
const TIMEOUT_MS = 20_000;
const TTL_MS = 12 * 60 * 60 * 1000;
/** Requests for one search's counts at most; institutions beyond them are "not counted". */
const REQUESTS_MAX = 60;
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

/**
 * OpenAlex gives the hub's key $1 a day (it returns a day after its first use). The hospitals behind a search's papers cost about $0.003, the
 * counts of real-world papers ten times that: below the reserve the counts wait for its return, the hospitals do not.
 */
const RESERVE_USD = 0.3;
const budget = shared("openalex.budget", () => ({ left: null as number | null, until: 0 }));
const leftToday = () => (Date.now() < budget.until ? budget.left : null);
/** When the allowance returns, by OpenAlex's own clock (a day after its first use, not at midnight). */
const returns = () => `it returns at ${new Date(budget.until).toISOString().slice(11, 16)} UTC (in about ${Math.max(1, Math.round((budget.until - Date.now()) / 3_600_000))} h)`;
const spent = () => new OpenAlexError(`OpenAlex's daily allowance for the hub is used up; ${returns()}.`);

const idCache = shared("openalex.idCache", () => new Map<string, { at: number; id: string | null }>());
const countCache = shared("openalex.countCache", () => new Map<string, { at: number; counts: Map<string, number | null> }>());

/**
 * One request to OpenAlex (also used for the authors' organisations of papers, `publications.ts`). `patient`: when OpenAlex is
 * busy, wait as long as it asks (at most a minute); only for what the page does not wait for.
 */
export async function openalexGet<T>(path: string, opts: { patient?: boolean } = {}): Promise<T> {
  const key = process.env.OPENALEX_API_KEY;
  // A passing fault (a server error, a dropped connection, a slow answer) is asked again: one of the thirty requests of a
  // large search must not cost the organisations of every paper.
  if (leftToday() === 0) throw spent();
  for (let turn = 0; ; turn++) {
    const last = turn === PAUSES_MS.length;
    let fault: string;
    let wait = 0;
    try {
      const res = await fetch(`${API}${path}`, {
        headers: { accept: "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      const left = res.headers.get("x-ratelimit-remaining-usd");
      if (left !== null) Object.assign(budget, { left: Number(left), until: Date.now() + (Number(res.headers.get("x-ratelimit-reset")) || Number(res.headers.get("retry-after")) || 60) * 1000 });
      if (res.ok) return (await res.json()) as T;
      if (res.status === 429) {
        // "Used up" only when OpenAlex says so; it also answers 429 when it is busy, with the seconds to wait.
        const said = (await res.text().catch(() => "")).slice(0, 300);
        const needed = Number(res.headers.get("x-ratelimit-cost-required-usd")) || 0;
        console.warn(`[openalex] 429, ${left ?? "?"} USD left: ${said}`);
        if (left !== null && Number(left) <= needed) throw spent();
        wait = Number(res.headers.get("retry-after")) * 1000 || 0;
      }
      fault = res.status === 429 ? "OpenAlex is busy at the moment; try again in a few minutes." : `OpenAlex answered ${res.status}.`;
      if (res.status !== 429 && res.status < 500) throw new OpenAlexError(fault);
    } catch (e) {
      if (e instanceof OpenAlexError) throw e;
      fault = "OpenAlex did not answer.";
    }
    if (last || (wait > PAUSES_MS[turn] && !opts.patient)) throw new OpenAlexError(fault);
    await new Promise((r) => setTimeout(r, Math.max(PAUSES_MS[turn], Math.min(wait, 60_000))));
  }
}

/** OpenAlex institution ids for ROR ids (null when OpenAlex has none). */
async function institutionIds(rors: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (const [r, x] of await knownAnswers<string>("openalex-id", rors.filter((r) => Date.now() - (idCache.get(r)?.at ?? 0) >= TTL_MS * 14), TTL_MS * 14)) idCache.set(r, { at: x.at, id: x.v });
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
    void keepAnswers("openalex-id", batch.map((r) => [r, found.get(r) ?? null]));
  }
  return out;
}

type Group = { key: string; count: number };

/**
 * OpenAlex lets a search with more than five boolean operators (a disease with several names) through only once a second, twice
 * with a key; four at a time were refused and lost their counts (December 2026). They start one after the other instead.
 */
const heavy = shared("openalex.heavy", () => ({ next: 0 }));
async function itsTurn(filter: string) {
  if ((filter.match(/\b(OR|AND|NOT)\b/g) ?? []).length <= 5) return;
  const at = Math.max(Date.now(), heavy.next);
  heavy.next = at + (process.env.OPENALEX_API_KEY ? 550 : 1_100);
  await new Promise((r) => setTimeout(r, at - Date.now()));
}

/** Paper counts per OpenAlex institution id (with sub-units); null where not counted. */
async function countByInstitution(ids: string[], condition: string[], from: number, to: number): Promise<Map<string, number | null>> {
  const cacheKey = JSON.stringify([condition, from, to, [...ids].sort()]);
  const hit = countCache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.counts;
  const keptKey = createHash("sha256").update(cacheKey).digest("hex");
  const before = (await knownAnswers<[string, number | null][]>("openalex-counts", [keptKey], TTL_MS)).get(keptKey);
  if (before?.v) {
    const counts = new Map(before.v);
    countCache.set(cacheKey, { at: before.at, counts });
    return counts;
  }
  if ((leftToday() ?? RESERVE_USD) < RESERVE_USD) throw new OpenAlexError(`not counted for now. What is left of OpenAlex's daily allowance is kept for the hospitals behind the papers; ${returns()}.`);
  const counts = new Map<string, number | null>();
  let asked = 0;
  // A grouped answer holds the 200 institutions with the most papers, co-authors' included: those it leaves out are asked for
  // again in smaller groups (50, 10, 2, 1), which costs a fraction of asking one by one and gives the same numbers.
  const countBatch = async (batch: string[], again: boolean): Promise<void> => {
    if (++asked > REQUESTS_MAX) return batch.forEach((id) => counts.set(id, null));
    const wanted = openalexFilter(condition, from, to, batch);
    const filter = encodeURIComponent(wanted);
    await itsTurn(wanted);
    let groups: Group[];
    try {
      groups = (await openalexGet<{ group_by?: Group[] }>(`/works?filter=${filter}&group_by=authorships.institutions.lineage&per_page=200`)).group_by ?? [];
    } catch (e) {
      if (!again || !(e instanceof OpenAlexError)) throw e;
      return batch.forEach((id) => counts.set(id, null));
    }
    const got = new Map(groups.map((g) => [g.key.replace("https://openalex.org/", ""), g.count]));
    const missing: string[] = [];
    for (const id of batch) {
      if (got.has(id)) counts.set(id, got.get(id)!);
      else if (groups.length < 200 || batch.length === 1) counts.set(id, 0);
      else missing.push(id);
    }
    const size = Math.max(1, Math.floor(batch.length / 5));
    for (let i = 0; i < missing.length; i += size) await countBatch(missing.slice(i, i + size), true);
  };
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += COUNT_BATCH) batches.push(ids.slice(i, i + COUNT_BATCH));
  await Promise.all(batches.map((b) => countBatch(b, false)));
  countCache.set(cacheKey, { at: Date.now(), counts });
  // One left out for its number of requests is asked for again next time.
  if (![...counts.values()].includes(null)) void keepAnswers("openalex-counts", [[keptKey, [...counts]]]);
  if (countCache.size > 200) countCache.delete(countCache.keys().next().value!);
  return counts;
}

/** Adds `papers` (and `openalexId`) to the rows matched to ROR. */
export async function withPapers(r: SiteResult, condition: string[], from: number, to: number): Promise<{ result: SiteResult; papers: PapersInfo }> {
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
