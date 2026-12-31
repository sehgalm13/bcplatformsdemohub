import "server-only";
import { getDefaultAutoSelectFamilyAttemptTimeout, setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { readFile } from "node:fs/promises";
import { loadSiteEpidemiology } from "@demo-hub/content";
import { diseaseNames } from "./disease-names";
import { foldText, type EpiSource, type GhoRow, type JsonStat, type OrphaRecord } from "./epi-model";
import { RETRY_SMALL_MS } from "./snapshot-io";
import { ncbiRequest } from "./pubmed-model";
import { readOnce, shared } from "./shared";

/**
 * Asking the public sources of the disease epidemiology and published studies modes: answers kept in memory for
 * a day per address, a failed source left alone for a while, and the offline test data (CTGOV_FIXTURE's `epi` part).
 */

const UA = "site-intelligence-tool/1.0 (internal research tool)";
const KEEP_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 25_000;

// Node gives each of a host's addresses 250 ms to connect before trying the next, and fails with ETIMEDOUT when
// none made it: on the free instance's small CPU share, Eurostat and Orphadata failed so (December 2026). Two
// seconds per address is still well inside the request's own timeout.
if (getDefaultAutoSelectFamilyAttemptTimeout() < 2000) setDefaultAutoSelectFamilyAttemptTimeout(2000);

export const epiFile = () => readOnce("epidemiology", () => loadSiteEpidemiology(undefined, process.env.SITE_EPI_FILE || undefined));
/** All names of a disease, the same whichever was typed (`diseaseNames`); none for an empty search. */
export const allNamesOf = (condition: string): string[] => (condition.trim() ? diseaseNames(condition, epiFile().title_names) : []);
/** A catalogue's search with all names of its disease. */
export const withAllNames = <T extends { condition: string; names?: string[] }>(q: T): T => ({ ...q, names: allNamesOf(q.condition) });

// ---------- fetching ----------

const cache = shared("epi-fetch.cache", () => new Map<string, { at: number; data: unknown }>());
/** Europe PMC answers its long questions slowly (up to 36 s for a hundred records, December 2026). */
const TIMEOUT_EPMC_MS = 70_000;
/** PubMed and PubMed Central (the published studies mode) share the cache and the failure rules; each fails apart, so the abstracts stay when the full articles cannot be read. */
export type Asked = EpiSource | "pubmed" | "pmc" | "epmc" | "fda" | "ctgov";
const failed = shared("epi-fetch.failed", () => new Map<Asked, { at: number; message: string; wait: number }>());
/** After a server error a source is asked again sooner than after a timeout (which would slow every page). */
const RETRY_SERVER_ERROR_MS = 5 * 60 * 1000;
/** PubMed counts requests per internet address, which other users of the host share: a refusal passes quickly. */
const BUSY_WAITS_MS = [1200, 2500, 5000];
const RETRY_BUSY_MS = 60 * 1000;

/** The connection broke, before or while the answer was read ("fetch failed", "terminated"). */
const isDropped = (e: unknown) => e instanceof TypeError && e.cause instanceof Error;

export class NotFound extends Error {}
/** The source refused this one request (too long, badly formed): other requests are still asked. */
class Refused extends Error {}

export async function getJson<T>(source: Asked, url: string, accept = "application/json", read: (res: Response) => Promise<unknown> = (res) => res.json(), keep = true): Promise<T> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.data as T;
  const f = failed.get(source);
  if (f && Date.now() - f.at < f.wait) throw new Error(`${f.message} (not asked again until ${new Date(f.at + f.wait).toISOString().slice(11, 16)} UTC)`);
  const ncbi = source === "pubmed" || source === "pmc";
  // Long questions go in the request's body.
  const { address, init } = ncbi || source === "epmc" ? ncbiRequest(url) : { address: url, init: {} };
  const ask = () => fetch(address, { ...init, headers: { "user-agent": UA, accept }, signal: AbortSignal.timeout(source === "epmc" ? TIMEOUT_EPMC_MS : TIMEOUT_MS) });
  const slow = (e: unknown) => ncbi && e instanceof Error && e.name === "TimeoutError";
  const once = async (): Promise<T> => {
    let res = await ask();
    // One more try after a short pause when the source has a passing server error.
    if (res.status >= 500) {
      await new Promise((r) => setTimeout(r, 2500));
      res = await ask();
    }
    // NCBI now and then refuses a good request with 400 (one batch of a worldwide search, December 2026): asked once more.
    if (ncbi && res.status === 400) {
      await new Promise((r) => setTimeout(r, 1500));
      res = await ask();
    }
    if (ncbi)
      for (const wait of BUSY_WAITS_MS) {
        if (res.status !== 429) break;
        await new Promise((r) => setTimeout(r, wait + Math.random() * 500));
        res = await ask();
      }
    if (res.status === 404) throw new NotFound("not found");
    if (res.status === 429) throw new Error("the source's request limit is reached for now");
    if (!res.ok) {
      const h = ["retry-after", "server", "cf-ray", "x-server-node", "content-type"].map((k) => `${k}=${res.headers.get(k) ?? ""}`).join(" ");
      console.warn(`[epi] ${source} answered ${res.status} for ${new URL(url).pathname.slice(0, 120)} (${h}): ${(await res.text().catch(() => "")).slice(0, 160).replace(/\s+/g, " ")}`);
      throw new (res.status === 400 || res.status === 414 ? Refused : Error)(`the source answered ${res.status}`);
    }
    return (await read(res)) as T;
  };
  try {
    // A dropped connection is tried once more: one of a search's many requests must not cost the whole of it. So is a slow answer
    // of PubMed or PubMed Central, which every search needs: the wait is often this server's own, busy with another search.
    const data = await once().catch(async (e: unknown) => {
      if (!isDropped(e) && !slow(e)) throw e;
      await new Promise((r) => setTimeout(r, 1500));
      return once();
    });
    if (keep) cache.set(url, { at: Date.now(), data });
    // Keep memory in check: old answers go first.
    if (cache.size > 400) for (const k of [...cache.keys()].slice(0, 100)) cache.delete(k);
    return data;
  } catch (e) {
    if (e instanceof NotFound || e instanceof Refused) throw e;
    // Node's fetch says only "fetch failed"; the reason (DNS, connection, TLS) is in its cause.
    const cause = e instanceof Error && e.cause instanceof Error ? ((e.cause as { code?: string }).code ?? e.cause.message) : "";
    const message = e instanceof Error ? (e.name === "TimeoutError" ? "the source did not answer in time" : e.message + (cause ? ` (${cause})` : "")) : String(e);
    if (!/answered/.test(message)) console.warn(`[epi] ${source}: ${message}`);
    failed.set(source, { at: Date.now(), message, wait: (ncbi && /request limit/.test(message)) || slow(e) || (isDropped(e) && (ncbi || source === "epmc")) ? RETRY_BUSY_MS : /answered 5\d\d/.test(message) ? RETRY_SERVER_ERROR_MS : RETRY_SMALL_MS });
    throw new Error(message);
  }
}

export interface EpiFixture {
  read?: string;
  gho?: Record<string, GhoRow[]>;
  eurostat?: Record<string, JsonStat>;
  orpha?: { names?: Record<string, { ORPHAcode: number; "Preferred term": string }>; epi?: Record<string, OrphaRecord> };
  /** PubMed's XML answer and count per search (the first name, folded). */
  pubmed?: Record<string, { count: number; xml: string }>;
  /** PubMed Central's XML answer per search, the same key. */
  pmc?: Record<string, string>;
  /** Sources that fail, per condition (folded), so the tests can show a failure. */
  failFor?: Record<string, Asked[]>;
  fail?: Asked[];
}
/** The fixture's `epi` part, with the sources that fail for this condition; null outside the tests. */
export async function epiFixture(condition: string): Promise<EpiFixture | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const { epi } = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { epi?: EpiFixture };
  return { ...epi, fail: epi?.failFor?.[foldText(condition)] ?? [] };
}
